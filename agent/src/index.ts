/**
 * index.ts
 *
 * Entry point for the Vesper agent process. Loads configuration, constructs
 * every subsystem (scanner, risk engine, position manager, TWAK executor,
 * demo fallback/player, price provider, dashboard server, competition
 * registration), wires them into VesperOrchestrator, and starts the agent
 * loop with graceful shutdown handling.
 */

import "dotenv/config";
import { ethers } from "ethers";
import { pathToFileURL } from "node:url";
import { logger } from "./logger.js";
import { isDemoMode, isShadowMode, DemoFallbackManager } from "./demo/fallback.js";
import { DemoPlayer } from "./demo/player.js";
import { FundingRateScanner } from "./signal/scanner.js";
import { PriceProvider } from "./signal/pricing.js";
import { SurvivalRiskEngine } from "./risk/survival.js";
import { PositionManager } from "./execution/position.js";
import type { PositionConfig } from "./execution/position.types.js";
import { TWAKExecutor } from "./execution/twak.js";
import { startServer } from "./server.js";
import {
  VesperOrchestrator,
  type AgentServer,
  type OrchestratorConfig,
} from "./orchestrator.js";

// PancakeSwap V2 (BSC mainnet)
const PANCAKE_ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const USDT_ADDRESS = "0x55d398326f99059fF775485246999027B3197955";
const WBNB_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

const COMPETITION_CONTRACT = "0x212c61b9b72c95d95bf29cf032f5e5635629aed5";
const DEFAULT_RPC_URL = "https://bsc-dataseed.binance.org";
const DEFAULT_INITIAL_CAPITAL_WEI = "1000000000000000000"; // 1 BNB
/** Used in demo mode only, to avoid a live price lookup just to size minimumCapitalWei. */
const DEMO_BNB_PRICE_USD = 580;

/**
 * Builds the TWAKExecutor's wallet. TWAK_MNEMONIC must be a valid BIP-39
 * mnemonic (TWAKExecutor's constructor calls ethers.Wallet.fromPhrase
 * immediately and would throw otherwise). In demo mode an invalid/missing
 * mnemonic falls back to an ephemeral random wallet; in live mode it is a
 * fatal config error.
 */
function createTwakExecutor(demoMode: boolean, shadowMode: boolean): TWAKExecutor {
  const rpcUrl = process.env.BSC_RPC_URL || DEFAULT_RPC_URL;
  const cliPath = process.env.TWAK_CLI_PATH || "twak";
  let mnemonic = process.env.TWAK_MNEMONIC ?? "";

  if (!ethers.Mnemonic.isValidMnemonic(mnemonic)) {
    if (!demoMode) {
      throw new Error("TWAK_MNEMONIC is not a valid BIP-39 mnemonic; refusing to start in live mode");
    }
    logger.warn("index: TWAK_MNEMONIC is not a valid BIP-39 mnemonic; using an ephemeral demo wallet");
    mnemonic = ethers.Wallet.createRandom().mnemonic!.phrase;
  }

  return new TWAKExecutor(mnemonic, rpcUrl, cliPath, shadowMode);
}

/**
 * Converts SurvivalRiskEngine.MINIMUM_CAPITAL_USD into wei. In demo mode this
 * uses a static BNB price (no network calls allowed in demo mode); in live
 * mode it fetches the current BNB price via PriceProvider.
 */
async function computeMinimumCapitalWei(demoMode: boolean, priceProvider: PriceProvider): Promise<bigint> {
  const minimumUsd = SurvivalRiskEngine.MINIMUM_CAPITAL_USD;
  const priceUsd = demoMode ? DEMO_BNB_PRICE_USD : await priceProvider.getPrice(WBNB_ADDRESS);
  return BigInt(Math.floor((minimumUsd / priceUsd) * 1e18));
}

/** Wraps the existing startServer()/http.Server into the orchestrator's AgentServer interface. */
function createAgentServer(): AgentServer {
  let httpServer: ReturnType<typeof startServer> | null = null;
  return {
    start(): void {
      if (httpServer) return;
      httpServer = startServer();
    },
    stop(): void {
      httpServer?.close();
      httpServer = null;
    },
  };
}

export async function main(): Promise<void> {
  const demoMode = isDemoMode();
  const shadowMode = isShadowMode();

  const twak = createTwakExecutor(demoMode, shadowMode);
  const scanner = new FundingRateScanner();
  const priceProvider = new PriceProvider();
  const minimumCapitalWei = await computeMinimumCapitalWei(demoMode, priceProvider);
  const initialCapitalWei = process.env.INITIAL_CAPITAL_WEI ?? DEFAULT_INITIAL_CAPITAL_WEI;
  const risk = new SurvivalRiskEngine(initialCapitalWei, twak, minimumCapitalWei);

  const positionConfig: PositionConfig = {
    routerAddress: PANCAKE_ROUTER,
    usdtAddress: USDT_ADDRESS,
    wbnbAddress: WBNB_ADDRESS,
    eligibleTokens: ["CAKE", "BNB", "ETH", "LINK", "AVAX"],
    maxSlippagePercent: 1,
    monitorIntervalMs: 60_000,
    positionTimeoutMs: 4 * 60 * 60 * 1000,
  };
  const positions = new PositionManager(positionConfig, twak, risk, priceProvider);

  const demoPlayer = new DemoPlayer();
  const demoFallback = new DemoFallbackManager(demoPlayer);
  const server = createAgentServer();

  const config: OrchestratorConfig = {
    demoMode,
    shadowMode,
    scanIntervalMs: Number(process.env.SCAN_INTERVAL_MS ?? 300_000),
    competitionContract: process.env.COMPETITION_CONTRACT || COMPETITION_CONTRACT,
    initialCapitalWei,
    minTradesPerWeek: Number(process.env.MIN_TRADES_PER_WEEK ?? 7),
  };

  const orchestrator = new VesperOrchestrator(config, {
    scanner,
    risk,
    positions,
    twak,
    demoFallback,
    demoPlayer,
    priceProvider,
    server,
  });

  orchestrator.start();

  const shutdown = (signal: string): void => {
    logger.info(`index: received ${signal}, shutting down`);
    orchestrator.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
