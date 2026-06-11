/**
 * survival.ts
 *
 * Implements the "survival" risk engine: a set of hard, non-configurable
 * limits that cap drawdown, position size, and trade frequency so the agent
 * cannot blow up its capital. Every limit below is a HARD CONSTANT — none of
 * them are read from config or overrideable at runtime.
 *
 * `MINIMUM_CAPITAL_USD` is a business rule expressed in USD, but on-chain
 * balances are in wei. Rather than assume a USD/wei conversion rate here,
 * the caller supplies `minimumCapitalWei` (the wei equivalent of
 * MINIMUM_CAPITAL_USD at current prices, e.g. via a price oracle) to the
 * constructor.
 */

import { logger } from "../logger.js";
import type { TWAKExecutor } from "../execution/twak.js";

/** A single completed trade as recorded into history. */
export interface TradeRecord {
  timestamp: number;
  pnl: number;
  token: string;
}

/** Input to recordTrade(): the result of a closed position. */
export interface CompletedTrade {
  token: string;
  entryPrice: number;
  exitPrice: number;
  size: number;
  timestamp: number;
}

/** A snapshot of the risk engine's current state. */
export interface RiskStatus {
  currentDrawdown: number;
  dailyTrades: number;
  totalTrades: number;
  availableCapital: string; // wei
  halted: boolean;
  haltReason?: string;
  peakCapital: string; // wei
  dailyLoss: string; // wei
  canTrade: boolean;
}

/** A win/loss distribution to Monte Carlo simulate. */
export interface DrawdownScenario {
  trades: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
}

/** Aggregated result of simulateDrawdown(). */
export interface SimulationResult {
  survivalRate: number; // 0-1
  avgMaxDrawdown: number;
  avgFinalCapital: number;
  blowups: number; // count of 30% DD hits
}

const MS_PER_DAY = 86_400_000;
const SIMULATION_ITERATIONS = 1000;
const BLOWUP_DRAWDOWN_PERCENT = 30;

/**
 * Enforces hard survival limits on the agent's trading activity.
 */
export class SurvivalRiskEngine {
  static readonly MAX_DRAWDOWN_PERCENT = 15;
  static readonly MAX_POSITION_SIZE_PERCENT = 10;
  static readonly STOP_LOSS_PERCENT = 3;
  static readonly TAKE_PROFIT_PERCENT = 4;
  static readonly MIN_TRADES_PER_DAY = 1;
  static readonly MAX_TRADES_PER_DAY = 5;
  static readonly DAILY_LOSS_CAP_PERCENT = 5;
  /** $10 floor, well above $1 disqualification. Converted to wei via minimumCapitalWei. */
  static readonly MINIMUM_CAPITAL_USD = 10;

  private readonly twakExecutor: TWAKExecutor;
  private readonly minimumCapitalWei: bigint;

  private readonly initialCapital: bigint;
  private currentCapital: bigint;
  private peakCapital: bigint;
  private dailyTrades = 0;
  private totalTrades = 0;
  private dailyLoss = 0n;
  private halted = false;
  private haltReason: string | null = null;
  private lastResetDay: number;
  private readonly tradeHistory: TradeRecord[] = [];

  constructor(initialCapitalWei: string, twakExecutor: TWAKExecutor, minimumCapitalWei: bigint) {
    this.initialCapital = BigInt(initialCapitalWei);
    this.currentCapital = this.initialCapital;
    this.peakCapital = this.initialCapital;
    this.twakExecutor = twakExecutor;
    this.minimumCapitalWei = minimumCapitalWei;
    this.lastResetDay = SurvivalRiskEngine.dayNumber(Date.now());
  }

  private static dayNumber(timestampMs: number): number {
    return Math.floor(timestampMs / MS_PER_DAY);
  }

  /** Resets daily counters if the wall-clock day has rolled over since the last reset. */
  private maybeResetDaily(now = Date.now()): void {
    const day = SurvivalRiskEngine.dayNumber(now);
    if (day !== this.lastResetDay) {
      this.resetDaily();
    }
  }

  private currentDrawdownPercent(): number {
    if (this.peakCapital <= 0n || this.currentCapital >= this.peakCapital) return 0;
    const drop = this.peakCapital - this.currentCapital;
    return (Number(drop) / Number(this.peakCapital)) * 100;
  }

  private dailyLossPercent(): number {
    if (this.initialCapital <= 0n) return 0;
    return (Number(this.dailyLoss) / Number(this.initialCapital)) * 100;
  }

  /** Returns true only if every survival condition is satisfied. */
  canTrade(): boolean {
    this.maybeResetDaily();

    if (this.halted) return false;
    if (this.dailyTrades >= SurvivalRiskEngine.MAX_TRADES_PER_DAY) return false;
    if (this.currentDrawdownPercent() >= SurvivalRiskEngine.MAX_DRAWDOWN_PERCENT) return false;
    if (this.currentCapital <= this.minimumCapitalWei) return false;

    const dailyLossCap =
      (this.initialCapital * BigInt(SurvivalRiskEngine.DAILY_LOSS_CAP_PERCENT)) / 100n;
    if (this.dailyLoss >= dailyLossCap) return false;

    return true;
  }

  /**
   * Always returns exactly MAX_POSITION_SIZE_PERCENT (10%) of currentCapital,
   * in wei. signalConfidence is ignored — this is anti-greed insurance.
   */
  calculatePositionSize(signalConfidence: number): string {
    void signalConfidence;
    const size =
      (this.currentCapital * BigInt(SurvivalRiskEngine.MAX_POSITION_SIZE_PERCENT)) / 100n;
    return size.toString();
  }

  /** True only if the stop is within STOP_LOSS_PERCENT (3%) of entry. No exceptions. */
  validateStopLoss(entryPrice: string, stopPrice: string): boolean {
    const entry = Number(entryPrice);
    const stop = Number(stopPrice);
    const distancePercent = (Math.abs(entry - stop) / entry) * 100;
    return distancePercent <= SurvivalRiskEngine.STOP_LOSS_PERCENT;
  }

  /** True only if the take-profit is at least TAKE_PROFIT_PERCENT (4%) above entry. No exceptions. */
  validateTakeProfit(entryPrice: string, tpPrice: string): boolean {
    const entry = Number(entryPrice);
    const tp = Number(tpPrice);
    const gainPercent = ((tp - entry) / entry) * 100;
    return gainPercent >= SurvivalRiskEngine.TAKE_PROFIT_PERCENT;
  }

  /**
   * Records a closed trade, updates capital/drawdown/daily-loss tracking,
   * and triggers emergencyHalt() if drawdown or daily loss limits are breached.
   */
  recordTrade(trade: CompletedTrade): void {
    this.maybeResetDaily(trade.timestamp);

    const pnlPercent = ((trade.exitPrice - trade.entryPrice) / trade.entryPrice) * 100;
    const pnl = ((trade.exitPrice - trade.entryPrice) / trade.entryPrice) * trade.size;
    const pnlWei = BigInt(Math.trunc(pnl));

    this.currentCapital += pnlWei;
    if (this.currentCapital > this.peakCapital) {
      this.peakCapital = this.currentCapital;
    }
    if (pnlWei < 0n) {
      this.dailyLoss += -pnlWei;
    }

    this.dailyTrades += 1;
    this.totalTrades += 1;
    this.tradeHistory.push({ timestamp: trade.timestamp, pnl, token: trade.token });

    const drawdown = this.currentDrawdownPercent();
    logger.info(
      `TRADE: ${trade.token} ${pnlPercent >= 0 ? "+" : ""}${pnlPercent.toFixed(1)}% | ` +
        `DD: ${drawdown.toFixed(0)}% | Daily: ${this.dailyTrades}/${SurvivalRiskEngine.MAX_TRADES_PER_DAY}`,
    );

    if (drawdown >= SurvivalRiskEngine.MAX_DRAWDOWN_PERCENT) {
      this.emergencyHalt(`max drawdown reached (${drawdown.toFixed(2)}%)`);
      return;
    }

    const dailyLossPercent = this.dailyLossPercent();
    if (dailyLossPercent >= SurvivalRiskEngine.DAILY_LOSS_CAP_PERCENT) {
      this.emergencyHalt(`daily loss cap reached (${dailyLossPercent.toFixed(2)}%)`);
    }
  }

  /** Returns a complete snapshot of the engine's current state. */
  getStatus(): RiskStatus {
    const status: RiskStatus = {
      currentDrawdown: this.currentDrawdownPercent(),
      dailyTrades: this.dailyTrades,
      totalTrades: this.totalTrades,
      availableCapital: this.currentCapital.toString(),
      halted: this.halted,
      peakCapital: this.peakCapital.toString(),
      dailyLoss: this.dailyLoss.toString(),
      canTrade: this.canTrade(),
    };
    if (this.haltReason !== null) {
      status.haltReason = this.haltReason;
    }
    return status;
  }

  /**
   * Permanently halts trading. Irreversible until the engine is manually
   * reconstructed/restarted by the operator.
   */
  emergencyHalt(reason: string): void {
    this.halted = true;
    this.haltReason = reason;
    logger.error(
      `HALTED: ${reason} | DD: ${this.currentDrawdownPercent().toFixed(2)}% | ` +
        `DailyLoss: ${this.dailyLossPercent().toFixed(2)}%`,
    );
  }

  /** Resets daily counters. Called automatically by canTrade()/recordTrade() on day rollover. */
  resetDaily(): void {
    this.dailyTrades = 0;
    this.dailyLoss = 0n;
    this.lastResetDay = SurvivalRiskEngine.dayNumber(Date.now());
  }

  /**
   * Refreshes currentCapital (and peakCapital, if a new high) from the agent
   * wallet's on-chain balance via TWAKExecutor.
   */
  async syncCapitalFromChain(tokenAddress?: string): Promise<void> {
    this.currentCapital = await this.twakExecutor.getBalance(tokenAddress);
    if (this.currentCapital > this.peakCapital) {
      this.peakCapital = this.currentCapital;
    }
  }

  /**
   * Monte Carlo simulation (1000 iterations per scenario) verifying the
   * engine's MAX_DRAWDOWN_PERCENT halt would survive the given win/loss
   * distributions.
   */
  simulateDrawdown(scenarios: DrawdownScenario[]): SimulationResult {
    const startCapital = Number(this.initialCapital);

    let survived = 0;
    let blowups = 0;
    let totalMaxDD = 0;
    let totalFinalCapital = 0;
    let runs = 0;

    for (const scenario of scenarios) {
      for (let i = 0; i < SIMULATION_ITERATIONS; i++) {
        let capital = startCapital;
        let peak = startCapital;
        let maxDD = 0;
        let haltedInRun = false;

        for (let t = 0; t < scenario.trades; t++) {
          const isWin = Math.random() < scenario.winRate;
          const pnlPercent = isWin ? scenario.avgWin : -scenario.avgLoss;
          capital += capital * (pnlPercent / 100);
          if (capital > peak) peak = capital;

          const dd = peak > 0 ? ((peak - capital) / peak) * 100 : 0;
          if (dd > maxDD) maxDD = dd;

          if (dd >= SurvivalRiskEngine.MAX_DRAWDOWN_PERCENT) {
            haltedInRun = true;
            break;
          }
        }

        if (!haltedInRun) survived += 1;
        if (maxDD >= BLOWUP_DRAWDOWN_PERCENT) blowups += 1;
        totalMaxDD += maxDD;
        totalFinalCapital += capital;
        runs += 1;
      }
    }

    return {
      survivalRate: runs > 0 ? survived / runs : 0,
      avgMaxDrawdown: runs > 0 ? totalMaxDD / runs : 0,
      avgFinalCapital: runs > 0 ? totalFinalCapital / runs : 0,
      blowups,
    };
  }
}
