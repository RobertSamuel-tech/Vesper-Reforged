/**
 * twak.ts
 *
 * Wrapper around the Trust Wallet Agent Kit (`@trustwallet/cli`, bin `twak`).
 *
 * Two distinct identities are involved here (see
 * docs/twak-command-matrix.md "Architecture note"):
 *  - The `mnemonic`-derived ethers wallet, used directly for balance checks
 *    and ERC-20 approvals (constructor/initialize/getBalance/approveToken).
 *  - The `twak` CLI's own internally-managed wallet (created via
 *    `twak wallet create`, unlocked via --password / TWAK_WALLET_PASSWORD),
 *    used by the CLI-wrapper methods (x402*, erc8004*, registerCompetition).
 * These are independent unless the operator deliberately configures both
 * with the same key material.
 *
 * CLI commands wrapped here were verified against the installed
 * @trustwallet/cli@0.18.0 binary via `--help` (see
 * docs/twak-command-matrix.md). Every command assumed in the original spec
 * (`x402 quote`, `x402 request`, `erc8004 register`) was confirmed to exist
 * with the flags used below.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ethers } from "ethers";
import { logger } from "../logger.js";

const execFileAsync = promisify(execFile);

const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
];

/**
 * Minimal shape of a transaction receipt that callers (PositionManager) rely
 * on. ethers.TransactionReceipt satisfies this structurally; shadow-mode
 * synthetic receipts also satisfy it.
 */
export interface TxReceiptLike {
  hash: string;
  logs: readonly { address: string; topics: readonly string[]; data: string }[];
}

/** JSON.stringify replacer that renders bigint values as strings. */
function bigintReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export interface X402QuoteOptions {
  method?: string;
  body?: string;
}

export interface X402RequestOptions extends X402QuoteOptions {
  maxPayment?: string;
  preferNetwork?: string;
  preferMethod?: "eip3009" | "permit2-exact";
  preferAsset?: string;
  yes?: boolean;
  autoApprove?: boolean;
  password?: string;
}

export interface Erc8004RegisterOptions {
  uri?: string;
  metadata?: string[];
  chain?: string;
  password?: string;
}

export interface Erc8004ShowOptions {
  chain?: string;
}

/**
 * Wraps `@trustwallet/cli` (TWAK) for ERC-8004 / x402 operations and ethers
 * for direct wallet operations (balance, approvals).
 */
export class TWAKExecutor {
  private readonly wallet: ethers.HDNodeWallet;
  private readonly provider: ethers.JsonRpcProvider;
  private readonly cliPath: string;
  private readonly shadowMode: boolean;

  constructor(mnemonic: string, rpcUrl: string, cliPath = "twak", shadowMode = false) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl);
    this.wallet = ethers.Wallet.fromPhrase(mnemonic, this.provider);
    this.cliPath = cliPath;
    this.shadowMode = shadowMode;
  }

  /** Verifies RPC connectivity. */
  async initialize(): Promise<void> {
    await this.provider.getNetwork();
  }

  /** Returns the agent wallet's address. */
  getAddress(): string {
    return this.wallet.address;
  }

  /** Returns the underlying JSON-RPC provider, for read-only contract calls. */
  getProvider(): ethers.JsonRpcProvider {
    return this.provider;
  }

  /**
   * True if this executor was constructed in shadow mode: the full pipeline
   * runs, but sendTransaction()/approveToken() never broadcast — they log
   * the intended call and return a synthetic `0xshadow_<timestamp>` receipt.
   */
  isShadowMode(): boolean {
    return this.shadowMode;
  }

  /** Returns a synthetic, never-broadcast transaction hash for shadow mode. */
  private syntheticTxHash(): string {
    return `0xshadow_${Date.now()}`;
  }

  /**
   * Signs and sends a raw transaction from the agent wallet, waiting for its
   * receipt. In shadow mode, logs the intended transaction and returns a
   * synthetic receipt without signing or broadcasting anything.
   */
  async sendTransaction(tx: ethers.TransactionRequest): Promise<TxReceiptLike | null> {
    if (this.shadowMode) {
      const hash = this.syntheticTxHash();
      logger.info(
        `TWAKExecutor [SHADOW]: would send transaction ${JSON.stringify(tx, bigintReplacer)} -> ${hash}`,
      );
      return { hash, logs: [] };
    }

    const response = await this.wallet.sendTransaction(tx);
    return response.wait();
  }

  /**
   * Returns the agent wallet's balance: native coin if `tokenAddress` is
   * omitted, otherwise the ERC-20 balance of `tokenAddress`.
   */
  async getBalance(tokenAddress?: string): Promise<bigint> {
    if (!tokenAddress) {
      return this.provider.getBalance(this.wallet.address);
    }
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, this.provider);
    return token.balanceOf(this.wallet.address) as Promise<bigint>;
  }

  /**
   * Approves `spender` to spend `amount` of `tokenAddress` on behalf of the
   * agent wallet. In shadow mode, logs the intended approval and returns a
   * synthetic receipt without signing or broadcasting anything.
   */
  async approveToken(tokenAddress: string, spender: string, amount: bigint): Promise<TxReceiptLike | null> {
    if (this.shadowMode) {
      const hash = this.syntheticTxHash();
      logger.info(
        `TWAKExecutor [SHADOW]: would approve ${spender} for ${amount.toString()} of ${tokenAddress} -> ${hash}`,
      );
      return { hash, logs: [] };
    }

    const token = new ethers.Contract(tokenAddress, ERC20_ABI, this.wallet);
    const tx = (await token.approve(spender, amount)) as ethers.TransactionResponse;
    return tx.wait();
  }

  /**
   * `twak x402 quote <url> --json [--method] [--body]`
   * Read-only preview of an x402 endpoint's payment options. No wallet needed.
   */
  async x402Quote(url: string, options: X402QuoteOptions = {}): Promise<unknown> {
    const args = ["x402", "quote", url, "--json"];
    if (options.method) args.push("--method", options.method);
    if (options.body) args.push("--body", options.body);
    return this.runTwak(args);
  }

  /**
   * `twak x402 request <url> --json [...]`
   * Signs an x402 payment authorization (using the CLI's own configured
   * wallet) if required, then makes the HTTP request.
   */
  async x402Request(url: string, options: X402RequestOptions = {}): Promise<unknown> {
    const args = ["x402", "request", url, "--json"];
    if (options.method) args.push("--method", options.method);
    if (options.body) args.push("--body", options.body);
    if (options.maxPayment) args.push("--max-payment", options.maxPayment);
    if (options.preferNetwork) args.push("--prefer-network", options.preferNetwork);
    if (options.preferMethod) args.push("--prefer-method", options.preferMethod);
    if (options.preferAsset) args.push("--prefer-asset", options.preferAsset);
    if (options.yes) args.push("--yes");
    if (options.autoApprove) args.push("--auto-approve");
    if (options.password) args.push("--password", options.password);
    return this.runTwak(args);
  }

  /**
   * `twak erc8004 register --json [--uri] [--metadata k=v ...] [--chain]`
   * Mints an ERC-8004 agent identity NFT for the CLI's own configured wallet.
   */
  async erc8004Register(options: Erc8004RegisterOptions = {}): Promise<unknown> {
    const args = ["erc8004", "register", "--json"];
    if (options.uri) args.push("--uri", options.uri);
    for (const entry of options.metadata ?? []) {
      args.push("--metadata", entry);
    }
    if (options.chain) args.push("--chain", options.chain);
    if (options.password) args.push("--password", options.password);
    return this.runTwak(args);
  }

  /**
   * `twak erc8004 show <agentId> --json [--chain]`
   * Read-only on-chain lookup of an ERC-8004 agent identity.
   */
  async erc8004Show(agentId: string, options: Erc8004ShowOptions = {}): Promise<unknown> {
    const args = ["erc8004", "show", agentId, "--json"];
    if (options.chain) args.push("--chain", options.chain);
    return this.runTwak(args);
  }

  /**
   * `twak compete register --json [--password]`
   * Registers the CLI's own configured wallet for the BNB HACK competition.
   * Syntax verified, but this is a hackathon-specific command group that may
   * be removed in a future @trustwallet/cli release (see
   * docs/twak-command-matrix.md).
   */
  async registerCompetition(password?: string): Promise<unknown> {
    const args = ["compete", "register", "--json"];
    if (password) args.push("--password", password);
    return this.runTwak(args);
  }

  /** Spawns the `twak` CLI and parses its stdout as JSON. */
  private async runTwak(args: string[]): Promise<unknown> {
    const { stdout } = await execFileAsync(this.cliPath, args);
    return JSON.parse(stdout) as unknown;
  }
}

/** Factory function for creating a configured TWAKExecutor instance. */
export function createTWAKExecutor(
  mnemonic: string,
  rpcUrl: string,
  cliPath?: string,
  shadowMode?: boolean,
): TWAKExecutor {
  return new TWAKExecutor(mnemonic, rpcUrl, cliPath, shadowMode);
}
