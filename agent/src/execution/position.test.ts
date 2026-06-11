/**
 * position.test.ts
 *
 * Tests for PositionManager (Phase 4D): verify state queries, monitor
 * lifecycle, and the onSignal risk/eligibility gating. Live swap execution
 * (open/close via PancakeSwap, on-chain price monitoring) requires a funded
 * wallet and is exercised separately via a BSC testnet integration check,
 * not here.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PositionManager } from "./position.js";
import { TWAKExecutor } from "./twak.js";
import { SurvivalRiskEngine } from "../risk/survival.js";
import type { PositionConfig } from "./position.types.js";
import type { FundingFlip } from "../signal/scanner.js";

const TEST_MNEMONIC = "test test test test test test test test test test test junk";
const TEST_RPC = "http://127.0.0.1:8545";

const config: PositionConfig = {
  routerAddress: "0x10ED43C718714eb63d5aA57B78B54704E256024E", // PancakeSwap v2 router
  usdtAddress: "0x55d398326f99059fF775485246999027B3197955",
  wbnbAddress: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  eligibleTokens: ["CAKE"],
  maxSlippagePercent: 1,
  monitorIntervalMs: 60_000,
  positionTimeoutMs: 3_600_000,
};

const SIGNAL: FundingFlip = {
  token: "CAKE",
  tokenAddress: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
  exchange: "test-exchange",
  previousFundingRate: -0.0001,
  fundingRate: 0.0001,
  confidence: 0.8,
  timestamp: Date.now(),
};

function buildManager(initialCapitalWei: string, minimumCapitalWei: bigint): PositionManager {
  const twak = new TWAKExecutor(TEST_MNEMONIC, TEST_RPC);
  const risk = new SurvivalRiskEngine(initialCapitalWei, twak, minimumCapitalWei);
  return new PositionManager(config, twak, risk);
}

describe("PositionManager", () => {
  it("starts with no open positions and no history", () => {
    const pm = buildManager("1000000000000000000", 1n);
    assert.deepEqual(pm.getOpenPositions(), []);
    assert.deepEqual(pm.getPositionHistory(), []);
  });

  it("onSignal does nothing when the risk engine forbids trading", async () => {
    // currentCapital (0) <= minimumCapitalWei (1) -> canTrade() === false
    const pm = buildManager("0", 1n);
    await assert.doesNotReject(() => pm.onSignal(SIGNAL));
    assert.deepEqual(pm.getOpenPositions(), []);
  });

  it("onSignal does nothing when the signal's token is not eligible", async () => {
    const pm = buildManager("1000000000000000000", 1n);
    await assert.doesNotReject(() => pm.onSignal({ ...SIGNAL, token: "NOTLISTED" }));
    assert.deepEqual(pm.getOpenPositions(), []);
  });

  it("startMonitor/stopMonitor do not throw", () => {
    const pm = buildManager("1000000000000000000", 1n);
    pm.startMonitor();
    pm.startMonitor(); // idempotent
    pm.stopMonitor();
    pm.stopMonitor(); // idempotent
  });
});
