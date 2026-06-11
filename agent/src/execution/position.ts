/**
 * position.ts
 *
 * PositionManager: tracks open/closed positions and reacts to funding-flip
 * signals from FundingRateScanner, sized and gated by SurvivalRiskEngine,
 * executed via TWAKExecutor against a PancakeSwap V2-compatible router.
 *
 * Phase 4D: live swap execution. All entry/exit swaps are real on-chain
 * transactions signed by TWAKExecutor's wallet. Position prices are
 * monitored via PriceProvider (CoinMarketCap, DexScreener fallback).
 *
 * Decimal assumption: amounts in/out of the router are treated as
 * 18-decimal values (true for WBNB, BSC-USD/USDT/BUSD, and the large
 * majority of BEP-20 tokens). A token with non-18 decimals would need a
 * decimals lookup before converting wei <-> USD.
 */

import { randomUUID } from "node:crypto";
import { AbiCoder, Interface, dataSlice, getAddress, id as topicId } from "ethers";
import { logger } from "../logger.js";
import { TWAKExecutor } from "./twak.js";
import { SurvivalRiskEngine } from "../risk/survival.js";
import { PriceProvider } from "../signal/pricing.js";
import { PancakeSwapQuoter } from "./dex.js";
import type { FundingFlip } from "../signal/scanner.js";
import type { ClosedPosition, Position, PositionConfig } from "./position.types.js";

/** Thrown by methods that require functionality not yet implemented. */
export class NotImplementedError extends Error {
  constructor(method: string) {
    super(`${method} is not implemented yet`);
    this.name = "NotImplementedError";
  }
}

/** Result of a swap quote (PancakeSwap). */
export interface SwapQuote {
  amountOut: bigint;
  priceImpactPercent: number;
  path: string[];
}

/** Result of an executed swap. */
export interface SwapResult {
  txHash: string;
  amountOut: bigint;
}

const ROUTER_INTERFACE = new Interface([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline)",
]);

const ERC20_TRANSFER_TOPIC = topicId("Transfer(address,address,uint256)");
const SWAP_DEADLINE_SECONDS = 600;
const PRICE_IMPACT_PROBE_DIVISOR = 10_000n;

/**
 * Manages the lifecycle of open/closed positions, including live swap
 * execution against a PancakeSwap V2-compatible router.
 */
export class PositionManager {
  private readonly config: PositionConfig;
  private readonly twakExecutor: TWAKExecutor;
  private readonly riskEngine: SurvivalRiskEngine;
  private readonly priceProvider: PriceProvider;
  private readonly quoter: PancakeSwapQuoter;

  private readonly openPositions: Map<string, Position> = new Map();
  private readonly positionHistory: ClosedPosition[] = [];
  private monitorHandle: NodeJS.Timeout | null = null;

  constructor(
    config: PositionConfig,
    twakExecutor: TWAKExecutor,
    riskEngine: SurvivalRiskEngine,
    priceProvider: PriceProvider = new PriceProvider(),
  ) {
    this.config = config;
    this.twakExecutor = twakExecutor;
    this.riskEngine = riskEngine;
    this.priceProvider = priceProvider;
    this.quoter = new PancakeSwapQuoter(twakExecutor.getProvider(), config.routerAddress);
  }

  /** Returns all currently open positions. */
  getOpenPositions(): Position[] {
    return Array.from(this.openPositions.values());
  }

  /** Returns the history of closed positions. */
  getPositionHistory(): ClosedPosition[] {
    return [...this.positionHistory];
  }

  /**
   * Starts the position monitor loop, which periodically checks open
   * positions against their stop-loss/take-profit/timeout conditions.
   */
  startMonitor(): void {
    if (this.monitorHandle) return;
    this.monitorHandle = setInterval(() => {
      void this.checkPositions();
    }, this.config.monitorIntervalMs);
  }

  /** Stops the position monitor loop. */
  stopMonitor(): void {
    if (this.monitorHandle) {
      clearInterval(this.monitorHandle);
      this.monitorHandle = null;
    }
  }

  /**
   * Reacts to a funding-flip signal from FundingRateScanner: checks the risk
   * engine and eligibility, then sizes and opens a position via PancakeSwap.
   */
  async onSignal(signal: FundingFlip): Promise<void> {
    if (!this.riskEngine.canTrade()) {
      logger.info("onSignal: risk engine canTrade() === false, skipping signal");
      return;
    }

    if (!this.config.eligibleTokens.includes(signal.token)) {
      logger.info(`onSignal: ${signal.token} is not in eligibleTokens, skipping`);
      return;
    }

    await this.openPosition(signal);
  }

  /**
   * Opens a new position by swapping USDT for `signal.tokenAddress`, sized
   * by the risk engine, with stop-loss/take-profit derived from the
   * SurvivalRiskEngine's hard constants.
   */
  private async openPosition(signal: FundingFlip): Promise<void> {
    const sizeWei = BigInt(this.riskEngine.calculatePositionSize(signal.confidence));

    this.logShadowX402Payment(`${signal.token} price data`);

    const quote = await this.getSwapQuote(this.config.usdtAddress, signal.tokenAddress, sizeWei);
    await this.approveIfNeeded(this.config.usdtAddress, this.config.routerAddress, sizeWei);
    const result = await this.executeSwap(this.config.usdtAddress, sizeWei, quote);

    const entryPrice = await this.priceProvider.getPrice(signal.tokenAddress);
    const stopLoss = entryPrice * (1 - SurvivalRiskEngine.STOP_LOSS_PERCENT / 100);
    const takeProfit = entryPrice * (1 + SurvivalRiskEngine.TAKE_PROFIT_PERCENT / 100);

    if (
      !this.riskEngine.validateStopLoss(String(entryPrice), String(stopLoss)) ||
      !this.riskEngine.validateTakeProfit(String(entryPrice), String(takeProfit))
    ) {
      logger.error(
        `openPosition: derived stop/take-profit for ${signal.token} failed risk validation, aborting`,
      );
      return;
    }

    const position: Position = {
      id: randomUUID(),
      token: signal.token,
      tokenAddress: signal.tokenAddress,
      entryPrice,
      size: result.amountOut.toString(),
      sizeUsd: Number(sizeWei) / 1e18,
      stopLoss,
      takeProfit,
      txHash: result.txHash,
      openTime: Date.now(),
      status: "open",
    };

    this.openPositions.set(position.id, position);
    logger.info(
      `OPEN: ${position.token} @ $${entryPrice} | size=${position.size} | tx=${position.txHash}`,
    );
  }

  /** Iterates open positions and closes any that hit TP/SL/timeout. */
  private async checkPositions(): Promise<void> {
    for (const position of this.openPositions.values()) {
      try {
        const priceUsd = await this.priceProvider.getPrice(position.tokenAddress);

        const hitTakeProfit = priceUsd >= position.takeProfit;
        const hitStopLoss = priceUsd <= position.stopLoss;
        const timedOut = Date.now() - position.openTime >= this.config.positionTimeoutMs;

        if (hitTakeProfit) {
          await this.closePosition(position, "tp");
        } else if (hitStopLoss) {
          await this.closePosition(position, "sl");
        } else if (timedOut) {
          await this.closePosition(position, "timeout");
        }
      } catch (err) {
        logger.error(`checkPositions: failed to evaluate position ${position.id}: ${String(err)}`);
      }
    }
  }

  /**
   * Fetches a swap quote from PancakeSwap for a direct `tokenIn -> tokenOut`
   * swap of `amountIn`, including a price-impact estimate derived by
   * comparing against a small "marginal rate" probe quote.
   */
  private async getSwapQuote(tokenIn: string, tokenOut: string, amountIn: bigint): Promise<SwapQuote> {
    const amountOut = BigInt(await this.quoter.getAmountsOut(tokenIn, tokenOut, amountIn.toString()));

    const probeAmount = amountIn / PRICE_IMPACT_PROBE_DIVISOR > 0n ? amountIn / PRICE_IMPACT_PROBE_DIVISOR : 1n;
    const probeOut = BigInt(await this.quoter.getAmountsOut(tokenIn, tokenOut, probeAmount.toString()));
    const expectedOutAtMarginalRate = probeOut > 0n ? (probeOut * amountIn) / probeAmount : amountOut;

    const priceImpactPercent =
      expectedOutAtMarginalRate > 0n
        ? (Number(expectedOutAtMarginalRate - amountOut) / Number(expectedOutAtMarginalRate)) * 100
        : 0;

    return { amountOut, priceImpactPercent, path: [tokenIn, tokenOut] };
  }

  /**
   * Approves `spender` to spend `amount` of `tokenAddress` if the current
   * on-chain allowance is insufficient.
   */
  private async approveIfNeeded(tokenAddress: string, spender: string, amount: bigint): Promise<void> {
    const owner = this.twakExecutor.getAddress();
    const currentAllowance = BigInt(await this.quoter.getAllowance(tokenAddress, owner, spender));
    if (currentAllowance >= amount) return;

    const receipt = await this.twakExecutor.approveToken(tokenAddress, spender, amount);
    logger.info(`approveIfNeeded: approved ${tokenAddress} for ${spender} | tx=${receipt?.hash ?? "unknown"}`);
  }

  /**
   * Executes a swap on PancakeSwap via
   * swapExactTokensForTokensSupportingFeeOnTransferTokens, signed and sent
   * by TWAKExecutor's wallet. Returns the actual output amount, parsed from
   * the recipient's ERC-20 Transfer log when available (falling back to the
   * pre-trade quote).
   */
  private async executeSwap(tokenIn: string, amountIn: bigint, quote: SwapQuote): Promise<SwapResult> {
    void tokenIn;
    const minOut =
      (quote.amountOut * BigInt(Math.floor((100 - this.config.maxSlippagePercent) * 100))) / 10_000n;
    const deadline = Math.floor(Date.now() / 1000) + SWAP_DEADLINE_SECONDS;
    const recipient = this.twakExecutor.getAddress();

    const data = ROUTER_INTERFACE.encodeFunctionData(
      "swapExactTokensForTokensSupportingFeeOnTransferTokens",
      [amountIn, minOut, quote.path, recipient, deadline],
    );

    const receipt = await this.twakExecutor.sendTransaction({ to: this.config.routerAddress, data });
    if (!receipt) {
      throw new Error("executeSwap: transaction did not produce a receipt");
    }

    const tokenOut = quote.path[quote.path.length - 1];
    const amountOut = parseTransferAmount(receipt.logs, tokenOut, recipient) ?? quote.amountOut;

    return { txHash: receipt.hash, amountOut };
  }

  /**
   * Closes an open position by swapping its token back to USDT, computes
   * pnl, records the trade with the risk engine, and moves the position to
   * positionHistory.
   */
  private async closePosition(position: Position, reason: NonNullable<Position["reason"]>): Promise<void> {
    const amountIn = BigInt(position.size);

    this.logShadowX402Payment(`${position.token} price data`);

    const quote = await this.getSwapQuote(position.tokenAddress, this.config.usdtAddress, amountIn);
    await this.approveIfNeeded(position.tokenAddress, this.config.routerAddress, amountIn);
    const result = await this.executeSwap(position.tokenAddress, amountIn, quote);

    const exitPrice = await this.priceProvider.getPrice(position.tokenAddress);
    const proceedsUsd = Number(result.amountOut) / 1e18;
    const pnl = ((exitPrice - position.entryPrice) / position.entryPrice) * position.sizeUsd;

    const closed: ClosedPosition = {
      ...position,
      exitPrice,
      closeTxHash: result.txHash,
      closeTime: Date.now(),
      pnl,
      pnlUsd: proceedsUsd - position.sizeUsd,
      reason,
      status: "closed",
    };

    this.openPositions.delete(position.id);
    this.positionHistory.push(closed);

    this.riskEngine.recordTrade({
      token: position.token,
      entryPrice: position.entryPrice,
      exitPrice,
      size: position.sizeUsd,
      timestamp: closed.closeTime,
    });

    logger.info(
      `CLOSE: ${position.token} reason=${reason} pnl=$${closed.pnlUsd.toFixed(2)} tx=${result.txHash}`,
    );
  }

  /**
   * In shadow mode (TWAKExecutor.isShadowMode()), logs a simulated x402
   * payment for `label` (no real x402 request is made — PositionManager does
   * not call x402 directly either way). No-op outside shadow mode.
   */
  private logShadowX402Payment(label: string): void {
    if (!this.twakExecutor.isShadowMode()) return;
    logger.info(`PositionManager [SHADOW]: x402 payment simulated for ${label} ($0.003)`);
  }
}

/**
 * Scans transaction receipt logs for an ERC-20 Transfer of `tokenAddress`
 * to `recipient`, returning the transferred amount, or null if no such
 * log is found.
 */
function parseTransferAmount(
  logs: readonly { address: string; topics: readonly string[]; data: string }[],
  tokenAddress: string,
  recipient: string,
): bigint | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== tokenAddress.toLowerCase()) continue;
    if (log.topics[0] !== ERC20_TRANSFER_TOPIC) continue;

    const to = getAddress(dataSlice(log.topics[2], 12));
    if (to.toLowerCase() !== recipient.toLowerCase()) continue;

    const decoded = AbiCoder.defaultAbiCoder().decode(["uint256"], log.data);
    return decoded[0] as bigint;
  }
  return null;
}
