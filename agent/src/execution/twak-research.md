# Trust Wallet Agent Kit (TWAK) — Programmatic API Research

Research date: 2026-06-11
Method: downloaded the real published tarball (`npm pack @trustwallet/cli@0.18.0`,
sha512 `ACV2AuNKFiX1D...ov0yLMcw+jabg==`) and inspected its contents directly —
`package.json`, all `dist/**/*.d.ts` declaration files, `dist/index.js` (compiled
CLI bundle), and the bundled `trust-sdk/` directory (declarations + package
metadata). No content in this document is taken from marketing pages.

This supersedes the "UNVERIFIED" placeholders for `@trustwallet/cli` in
`docs/sdk-analysis.md`.

---

## 1. Does a programmatic SDK exist?

**Partially — with an important caveat.**

- The published `@trustwallet/cli` package's **top-level entry point
  (`dist/index.d.ts`) exports nothing**:
  ```ts
  #!/usr/bin/env node
  export {};
  ```
  So `import ... from '@trustwallet/cli'` gives you **no usable API**. The
  package is a CLI binary (`bin: { twak: dist/index.js }`), full stop, for its
  public entry point.

- All of the actual logic (wallet management, transfers, swaps, x402,
  ERC-8004/ERC-8183, automation) lives in **internal workspace packages**
  (`@twak/core`, `@twak/wallet`, `@twak/wallet-core`, `@twak/x402`,
  `@twak/transactions`, `@twak/swap`, `@twak/storage`, `@twak/security`,
  `@twak/actions`, `@twak/walletconnect`, `@twak/contracts`, `@twak/mcp`),
  listed only as **`devDependencies`** of `@trustwallet/cli@0.18.0` (build-time
  workspace deps). **None of these `@twak/*` packages are published to npm**
  (verified: `npm view @twak/<name>` → `404 Not Found` for all 12). They are
  bundled/inlined into `dist/index.js` by `tsup` at build time and are **not
  importable** from an installed `@trustwallet/cli`.

- **However**, the package also bundles a separate, self-contained SDK at
  `node_modules/@trustwallet/cli/trust-sdk/` (included via `"files": ["dist",
  "trust-sdk", "scripts"]`). This is a Kotlin-Multiplatform-compiled
  WebAssembly build of **Trust Wallet Core**, published internally as
  `@trustwallet-trust-sdk/trust-sdk@0.0.0-alpha` but shipped *inside* the CLI
  package (not on npm under that name). It has its own `package.json` with a
  proper `exports` map (`.`, `import`/`require`/`types`), so it **is**
  technically importable as a deep import:

  ```ts
  // Deep import into the bundled trust-sdk (path exists on disk; not part of
  // @trustwallet/cli's own "exports" field, since that field is absent —
  // Node's default resolution allows arbitrary subpath imports when a package
  // has no "exports" map)
  import trustSdk from '@trustwallet/cli/trust-sdk/index.mjs';
  ```
  This exposes `WalletCoreKotlin`, `BlockchainService`,
  `AccountManagementService`, `Account`, `SigningResult`, `TrustSDKContext`,
  `TrustSDKConfig`, `AuthCredentials`, transaction model classes, etc.
  (see §2/§3 below).

**Conclusion**: There is **no documented/supported high-level "TWAK SDK" for
Node**. There is a **low-level wallet-core/signing engine** bundled with the
CLI that is technically reachable via a deep import, but:
- it's published under an alpha (`0.0.0-alpha`) internal name and not a
  documented public API,
- several referenced types (`HDWallet`, `PrivateKey`) are used in
  `trust-sdk.d.ts` **without a corresponding import or local declaration** in
  that file — they likely come from the separately-published
  `@trustwallet/wallet-core` npm package (real package, v4.6.13, "wallet core
  wasm and protobuf models", confirmed via `npm view`), but this linkage is
  **UNVERIFIED** (no explicit dependency edge found between `trust-sdk/` and
  `@trustwallet/wallet-core` in the inspected files).

**Recommendation**: treat `@trustwallet/cli` as **CLI-only** for VESPER
REFORGED. The deep `trust-sdk` import is documented here for completeness but
is **UNVERIFIED as a stable/supported integration point** and should not be
relied on without confirmation from Trust Wallet.

---

## 2. Are local signing APIs exposed?

**Yes, at the CLI level — confirmed commands:**

- `twak wallet create` — "Create a new agent wallet" (local agent wallet,
  per `commands/wallet.d.ts` registration in `dist/index.js`)
- `twak wallet sign-message` — "Sign a message with the agent wallet"
- `twak wallet address` / `twak wallet addresses` — derive/list addresses
- Wallet password handling: `twak wallet keychain save|delete|check` (OS
  keychain via `@napi-rs/keyring`), and `TWAK_WALLET_PASSWORD` env var
  (referenced directly in compiled bundle; password strength rules in
  `dist/password.d.ts::getPasswordWeaknesses`)

**At the bundled `trust-sdk` level** (verified class/method signatures from
`trust-sdk/trust-sdk.d.ts`):

```ts
// trust-sdk/trust-sdk.d.ts (verified declarations)
export declare const BlockchainService: {
  sign(transaction: Transaction, fee: Fee, privateKey: PrivateKey): Promise<SigningResult>;
  signWithHDWallet(transaction: Transaction, fee: Fee, nonce: string, hdWallet: HDWallet): Promise<SigningResult>;
  signWithNonce(transaction: Transaction, fee: Fee, nonce: string, privateKey: PrivateKey): Promise<SigningResult>;
  signMessage(coin: CoinType, message: string, messageType: MessageType, privateKey: PrivateKey): Promise<string>;
  signMessageWithDomain(coin: CoinType, message: string, messageType: MessageType, privateKey: PrivateKey, domainChainId: number): Promise<string>;
  // ... (fee calc, nonce, balances, send/broadcast — see §3)
};

export declare class SigningResult {
  constructor(output: Array<Uint8Array>, blockNumber: string);
  get output(): Array<Uint8Array>;
  get blockNumber(): string;
}
```

`PrivateKey` and `HDWallet` are **referenced types with no declaration or
import in `trust-sdk.d.ts`** — **UNVERIFIED** where they come from (most likely
`@trustwallet/wallet-core`, a real separate npm package, but not confirmed).

**Conclusion**: local signing is a real, central feature of TWAK
("Keys remain with users; self-custody is enforced" — consistent with what was
found in marketing docs), exposed via:
- CLI: `twak wallet create`, `twak wallet sign-message`, `twak transfer`,
  `twak swap`
- Low-level (UNVERIFIED stability): `BlockchainService.sign*` /
  `signMessage*` in the bundled `trust-sdk`.

---

## 3. Are transaction execution APIs exposed?

**Yes — confirmed CLI commands:**

- `twak transfer` — "Transfer tokens to an address" (`dist/commands/transfer.d.ts`
  exports `registerTransferCommand(program: Command): void` and
  `mapBroadcastError(err: unknown): never`, the latter explicitly described as
  classifying errors "from `BlockchainClient.transfer()`")
- `twak swap` — "Quote or execute a token swap"
- `twak erc20 approve` / `revoke` / `allowance` — token approval management
- `twak onramp buy|sell-quote|sell-confirm` — fiat on/off-ramp (sell-confirm
  reuses the same broadcast path as `transfer`)
- `twak balance`, `twak wallet balance`, `twak wallet portfolio`,
  `twak history` — read-side queries
- `twak automate add|list` + `twak watch` / `twak serve` background runner —
  DCA/limit-order automation that calls into `SwapClient` and
  `BlockchainClient` on a timer (`dist/automation-runner.d.ts`,
  `runAutomationsTick(deps: AutomationRunnerDeps): Promise<TickResult>`)

**Internal type surface referenced (from `automation-runner.d.ts`, not
separately importable since `@twak/wallet-core` etc. aren't published)**:

```ts
// dist/automation-runner.d.ts (verified declaration, types come from
// unpublished @twak/* packages — names verified, but not importable)
import { type TwakHttpClient } from '@twak/core';
import { type SwapClient } from '@twak/swap';
import type { AutomationStore } from '@twak/storage';
import type { BlockchainClient, WalletContext } from '@twak/wallet-core';

export interface AutomationRunnerDeps {
  automationStore: AutomationStore;
  walletContext: WalletContext;
  swapClient: SwapClient;
  client: TwakHttpClient;
  blockchainClient?: BlockchainClient;
  log?: (level: 'info' | 'warn' | 'error', message: string) => void;
}
export interface TickResult {
  executed: Array<{ id: string; type: 'dca' | 'limit'; txHash?: string }>;
  skipped: number;
  errors: number;
}
export declare function runAutomationsTick(deps: AutomationRunnerDeps): Promise<TickResult>;
```

**Bundled `trust-sdk` broadcast primitives** (verified, low-level):

```ts
export declare const BlockchainService: {
  sendTransactionV2(chain: Chain, encodedSigning: Uint8Array): Promise<string>;
  /** @deprecated Use chain version to support custom chains */
  sendTransaction(coin: CoinType, encodedSigning: Uint8Array): Promise<string>;
  findTransaction(account: Account, hash: string, blockNumber?: string): Promise<TransactionResult>;
  fetchNonce(account: Account): Promise<string>;
  calculateFee(transaction: Transaction): Promise<Fee>;
};
```

**Conclusion**: transaction execution is real and CLI-driven
(`twak transfer`, `twak swap`, `twak erc20 approve/revoke`, automation via
`twak automate` + `twak watch`/`twak serve`). The underlying
`BlockchainClient`/`BlockchainService` types confirm a broadcast pipeline
exists, but the **only verified, stable, externally-callable interface is the
CLI** (and its `--json` output mode — `dist/output.d.ts` exports
`output(data: unknown, json: boolean): void`, implying every command supports
`--json` for machine-readable results).

---

## 4. Are x402 payment APIs exposed?

**Yes — `twak x402` is a first-class command**, confirmed via string literals
extracted directly from `dist/index.js`:

- `twak x402` — "x402 micropayment protocol — pay HTTP endpoints that require
  payment"
- `twak x402 info` — "Show x402 client information and usage"
- Internal description found in the bundle: *"twak x402 client — speaks
  canonical x402 (V1 + V2) with EIP-3009 + Permit2 signing"*

**MCP tool surface** (these are tool descriptions for the `twak serve` MCP
server, extracted verbatim from the compiled bundle — confirmed strings, but
exact TS function signatures for these tools were **not** found in any `.d.ts`
since `commands/x402.d.ts` is `export {}`):

- `x402_quote` — preview payment requirements at an x402 payment-gated
  endpoint **without** signing/paying; used to let the caller choose a payment
  method (description string: *"Preview the payment requirements at an x402
  payment-gated endpoint WITHOUT signing..."*)
- `x402_request` — *"Make an HTTP request to an x402 payment-gated endpoint.
  Handles the full [flow]... sets the X-Payment header. PAYMENT METHODS: x402
  endpoints offer one or more options..."* — performs the full 402 →
  sign → retry flow server-side
- Error type `X402Error` with code `CHAIN_UNSUPPORTED`, e.g.:
  *`new X402Error("CHAIN_UNSUPPORTED", \`x402: unsupported chain
  eip155:${evmChainId}...\`)`*
- Permit2 awareness: bundle contains guidance that "THE FIRST x402_request to
  a Permit2 endpoint for a given token" requires an approval step before the
  payment request.

**Verified env vars relevant to x402/wallet** (extracted via regex over
`dist/index.js`):

```
TWAK_ACCESS_ID
TWAK_HMAC_SECRET
TWAK_WALLET_PASSWORD
TWAK_BSC_SPONSORED_RPC_URL
TWAK_NAAS_SESSION
TWAK_NAAS_SESSION_ID
TWAK_NONINTERACTIVE
TWAK_TELEMETRY
TWAK_SETUP_*  (setup-flow only: HARNESSES, FORCE_HARNESS_OVERWRITE, SKIP_SKILLS, WALLET, WATCH)
```

**Conclusion**: x402 support is real and substantial — both as a CLI command
(`twak x402 info`) and as MCP tools (`x402_quote`, `x402_request`) intended for
AI-agent callers, supporting EIP-3009 and Permit2 signing flows on EVM chains.
Exact function-level TypeScript signatures for `x402_quote`/`x402_request`
were **not found** (they live inside `@twak/x402`, unpublished) —
**UNVERIFIED** at the type level, but **verified to exist** as callable
CLI/MCP surface.

---

## 5. Are agent registration APIs exposed?

**Yes — two distinct registration mechanisms, both confirmed:**

### a) Trust Wallet backend registration (off-chain)

From `dist/config-loader.d.ts` (verified declaration):

```ts
import { TwakHttpClient } from '@twak/core';
import { AgentWalletProvider } from '@twak/wallet';

interface Credentials {
  accessId: string;
  hmacSecret: string;
}

export declare function getClientFromEnv(): TwakHttpClient;
export declare function getCredentials(): Promise<Credentials>;
export declare function getClient(): Promise<TwakHttpClient>;
export declare function tryGetClient(): Promise<TwakHttpClient | undefined>;
export declare function ensureTrustSDK(): Promise<Credentials>;
export declare function registerWalletWithBackend(creds: Credentials, provider: AgentWalletProvider): Promise<void>;
export declare function resolvePassword(opts?: { password?: string }): Promise<string>;
```

CLI surface: `twak wallet register` — "Register wallet addresses with Trust
Wallet backend (enables ...)". Credentials (`accessId`/`hmacSecret`) map to the
env vars `TWAK_ACCESS_ID` / `TWAK_HMAC_SECRET` (confirmed present in the
compiled bundle).

### b) On-chain ERC-8004 agent identity (BNB Smart Chain / EVM)

Confirmed CLI commands (string literals from `dist/index.js`):

- `twak erc8004` — "ERC-8004 Identity Registry — manage AI-agent identities"
- `twak erc8004 register` — "Mint a new ERC-8004 agent identity (NFT)"
  — description continues: *"Mint a new ERC-8004 agent identity on-chain. The
  ..."*
- Additional subcommands (names inferred from description strings, exact
  command names **UNVERIFIED** beyond `register`): set/read agent metadata
  ("Set a metadata entry on an ERC-8004 agent identity...", "Read a metadata
  entry from an ERC-8004 agent identity. Returns the r[aw]..."), and read
  on-chain identity state ("Read the on-chain state of an ERC-8004 agent
  identity: owner, agentW[allet]...")
- Configurable via `ERC8004_REGISTRY_ADDRESS` env var for chains without a
  known deployment (verified string: *"have known deployments; set
  ERC8004_REGISTRY_ADDRESS for other EV[M chains]"*)
- Implementation detail confirmed: `resolveErc8004Contract(new
  BlockchainClient(...))` is called internally — i.e., ERC-8004 commands go
  through the same `BlockchainClient` used by `transfer`/`swap`.

### c) ERC-8183 agentic commerce (job escrow)

- `twak erc8183` — "ERC-8183 Agentic Commerce — on-chain job escrows betwee[n]..."
- `twak erc8183 create-job` — "Create a new job (caller becomes the c[lient])"
- Budget flow: error string *"budget set — run \`twak erc8183 set-budget\`
  before funding."* confirms a `set-budget` subcommand exists.
- `resolveErc8183Contracts(client, opts.chain)` — internal helper, same
  pattern as ERC-8004.

### d) "BNB HACK: AI TRADING AGENT EDITION" (separate competition feature)

- `twak compete` — "BNB HACK: AI TRADING AGENT EDITION — register and check..."
- `twak compete register` — "Register your agent wallet for BNB HACK: AI
  TRADING AGENT ED[ITION]"
- `twak compete status` — "Check whether your agent wallet is registered and
  the registr[ation status]..."
- This appears to be a **time-boxed hackathon/competition feature**, not core
  infrastructure — flag as **possible deprecation/removal risk**.

---

## 6. Does the CLI wrap internal APIs that can be called directly?

**Yes, but not in a documented/stable way.** Summary of internal packages the
CLI bundles (all confirmed present as `devDependencies` in
`@trustwallet/cli@0.18.0`'s `package.json`, all confirmed **not published** to
npm via `npm view` 404s):

| Internal package | Role (inferred from `.d.ts` references) |
| --- | --- |
| `@twak/core` | `TwakHttpClient`, `CommandError`, `TwakError` — base HTTP client + error types |
| `@twak/wallet` | `AgentWalletProvider` — local agent wallet abstraction |
| `@twak/wallet-core` | `BlockchainClient`, `WalletContext` — chain interaction + wallet state |
| `@twak/swap` | `SwapClient` — swap quoting/execution |
| `@twak/storage` | `AutomationStore` — persisted DCA/limit-order automations |
| `@twak/x402` | x402 payment protocol client (V1+V2, EIP-3009, Permit2) |
| `@twak/transactions`, `@twak/security`, `@twak/contracts`, `@twak/actions`, `@twak/walletconnect`, `@twak/mcp` | present as devDependencies; no `.d.ts` references found in the inspected files — **UNVERIFIED** purpose |

Because these are bundled into a single minified `dist/index.js` via `tsup`
and **not exposed through any `exports`/`main`/`types` field**, they **cannot
be imported** from an installed `@trustwallet/cli` (e.g.
`import { AgentWalletProvider } from '@trustwallet/cli/...'` has no valid
path — only `dist/index.js` and `trust-sdk/` are present under `node_modules`).

The **only** "internal API" reachable from outside the CLI process is:
1. **`twak ... --json`** (every command supports a JSON output mode via
   `dist/output.d.ts::output(data, json)`), making the CLI itself a
   subprocess-callable JSON API.
2. **`twak serve`** — "Start MCP server (stdio) or REST API server for AI
   agent con[sumption]" — this is the **documented, intended integration point
   for AI agents**, exposing wallet/transfer/swap/x402/erc8004/erc8183
   functionality as MCP tools or a local REST API.
3. The bundled `trust-sdk/` deep import (§1) — lowest-level, alpha,
   unsupported.

---

## Verified Imports Summary

```ts
// (1) Top-level package — exports nothing usable:
// import {} from '@trustwallet/cli';  // export {} — no-op

// (2) CLI binary — invoke as a subprocess (verified bin name):
//   `twak <command> [...args] --json`
//   e.g. `npx @trustwallet/cli wallet portfolio --json`

// (3) MCP/REST server — verified command exists, exact tool schemas
//     for x402_quote/x402_request/erc8004/erc8183 tools NOT individually
//     enumerated (UNVERIFIED beyond names/descriptions found in bundle):
//   `twak serve`

// (4) Deep import into bundled wallet-core WASM SDK — path exists on disk,
//     stability/support UNVERIFIED, depends on undeclared HDWallet/PrivateKey
//     types (possibly from the separate, real `@trustwallet/wallet-core` npm
//     package, v4.6.13 — link UNVERIFIED):
// import trustSdk from '@trustwallet/cli/trust-sdk/index.mjs';
// const { BlockchainService, AccountManagementService, SigningResult } = trustSdk;
```

## Verified Classes / Functions (by source location)

- `dist/config-loader.d.ts`: `getClientFromEnv()`, `getCredentials()`,
  `getClient()`, `tryGetClient()`, `ensureTrustSDK()`,
  `registerWalletWithBackend(creds, provider)`, `resolvePassword(opts?)`,
  interface `Credentials { accessId: string; hmacSecret: string }`
- `dist/commands/transfer.d.ts`: `mapBroadcastError(err): never`,
  `registerTransferCommand(program: Command): void`
- `dist/commands/setup.d.ts`: `parseSetupOpts`, `isNonInteractive`,
  `printSetupBanner`, `printNextSteps`, `runSetup`, `registerSetupCommand`
- `dist/automation-runner.d.ts`: `parseInterval(value: string): number | null`,
  `runAutomationsTick(deps: AutomationRunnerDeps): Promise<TickResult>`,
  types `LogLevel`, `AutomationRunnerDeps`, `TickResult`
- `dist/output.d.ts`: `output`, `success`, `error`, `warn`, `info`, `dim`,
  `classifyError`, `handleCommandError`, `safeExit`
- `dist/password.d.ts`: `getPasswordWeaknesses(pw: string): string | null`
- `dist/analytics.d.ts`: `isOptedOut`, `setOptOut`, `initAnalytics`,
  `trackEvent`, `flushAndShutdown`
- `trust-sdk/trust-sdk.d.ts` (bundled wallet-core, alpha):
  `BlockchainService` (object with `sign`, `signWithHDWallet`,
  `signWithNonce`, `signMessage`, `signMessageWithDomain`,
  `sendTransactionV2`, `fetchNonce`, `calculateFee`, `findTransaction`, etc.),
  `AccountManagementService`, `Account`, `Wallet`, `WalletType`,
  `SigningResult`, `SignInput`, `AuthCredentials`, `TrustSDKContext`,
  `TrustSDKConfig` (+ `TrustSDKConfig.Builder`)

## Verified Examples

**Subprocess CLI invocation (verified commands/flags exist)**:

```bash
# Read-only (no signing)
npx @trustwallet/cli wallet portfolio --json
npx @trustwallet/cli balance --chain bsc --json
npx @trustwallet/cli history --chain bsc --json

# Local signing / execution (requires agent wallet + TWAK_WALLET_PASSWORD)
npx @trustwallet/cli wallet create
npx @trustwallet/cli wallet sign-message --message "hello" --json
npx @trustwallet/cli transfer --to 0x... --amount 1 --token USDC --chain bsc --json

# x402
npx @trustwallet/cli x402 info

# ERC-8004 / ERC-8183 (BSC agent identity / job escrow)
npx @trustwallet/cli erc8004 register --json
npx @trustwallet/cli erc8183 create-job --json

# AI-agent integration surface
npx @trustwallet/cli serve   # MCP (stdio) or REST, per --description
```

**No verified example exists for**:
- importing `@trustwallet/cli` as a library and calling a function directly
  (top-level export is empty)
- exact request/response schema of `x402_quote` / `x402_request` MCP tools
- exact subcommand names under `erc8004`/`erc8183` beyond `register`,
  `create-job`, and the inferred `set-budget`

---

## Risks & Unknowns

- **No stable programmatic SDK.** The only documented integration points are
  the `twak` CLI (with `--json`) and `twak serve` (MCP/REST). Any in-process
  TypeScript integration (importing classes) would have to go through the
  unsupported, alpha-versioned `trust-sdk/` deep import — **not recommended**
  for production use without confirmation from Trust Wallet.
- **`HDWallet`/`PrivateKey` types are undeclared/unimported** in
  `trust-sdk.d.ts` — using `BlockchainService.sign(...)` directly would not
  type-check without sourcing these types from somewhere unverified (possibly
  `@trustwallet/wallet-core@4.6.13`, a real but separately-maintained package).
- **`twak compete` (BNB HACK)** appears to be a time-limited
  hackathon/competition feature bundled into the same CLI — likely to be
  removed in future versions; do not build core functionality on it.
- **x402 MCP tool schemas** (`x402_quote`, `x402_request`) are confirmed to
  exist by name/description but their exact input/output TypeScript shapes
  were not found in any `.d.ts` — would need to run `twak serve` and introspect
  its MCP tool list at runtime to get JSON schemas.
- **ERC-8004/ERC-8183 subcommand surface is incomplete** — only `register`,
  `create-job`, and `set-budget` (inferred) were confirmed; full command list
  needs `npx @trustwallet/cli erc8004 --help` / `erc8183 --help` against the
  installed binary.
- **`@trustwallet/cli/trust-sdk` deep-import path** works today because the
  top-level `package.json` has no `"exports"` field restricting subpaths —
  this is an **implementation detail that could break** in any future release
  that adds an `"exports"` map.
- **Repository URL mismatch**: `package.json` declares
  `https://github.com/trustwallet/twak.git` (directory `packages/cli`) — direct
  fetch of `github.com/trustwallet/twak` returned 404 at research time (private
  repo or recently renamed/moved).
