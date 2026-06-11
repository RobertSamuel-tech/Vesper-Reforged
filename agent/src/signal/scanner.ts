/**
 * scanner.ts
 *
 * Purpose: Scans funding rate data across exchanges/markets to detect
 * "funding flip" events (sign changes in funding rate) that can be used
 * as trading signals by the Vesper agent.
 *
 * TODO:
 * - Define data sources for funding rate feeds
 * - Implement polling/streaming logic
 * - Implement flip detection algorithm
 * - Emit detected flips to the orchestrator
 */

/**
 * Represents a detected funding rate flip event.
 */
export interface FundingFlip {
  /** Token symbol, e.g. "CAKE". Must match an entry in PositionConfig.eligibleTokens. */
  token: string;
  /** BEP-20 token contract address on BSC. */
  tokenAddress: string;
  /** Exchange/market the funding rate was observed on. */
  exchange: string;
  /** Funding rate before the flip. */
  previousFundingRate: number;
  /** Funding rate after the flip (current). */
  fundingRate: number;
  /** Signal confidence/strength, 0-1. */
  confidence: number;
  /** Unix ms timestamp the flip was detected. */
  timestamp: number;
}

/**
 * Scans funding rates and identifies flip signals.
 *
 * TODO:
 * - Implement constructor configuration (exchanges, symbols, intervals)
 * - Implement start/stop scanning lifecycle
 * - Implement flip detection logic
 */
export class FundingRateScanner {
  // TODO: implement scanner state and methods

  constructor() {
    // TODO: initialize scanner configuration
  }

  /**
   * Polls configured funding-rate sources for sign-flip events.
   *
   * TODO: wire up real exchange/DEX funding-rate feeds. Until then this
   * returns no signals — it never fabricates a flip.
   */
  async scan(): Promise<FundingFlip[]> {
    return [];
  }
}
