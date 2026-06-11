/**
 * position.types.ts
 *
 * Shared data types for position tracking and the PositionManager.
 */

export interface Position {
  id: string;
  token: string;
  tokenAddress: string;
  entryPrice: number;
  exitPrice?: number;
  size: string; // wei
  sizeUsd: number;
  stopLoss: number;
  takeProfit: number;
  txHash: string;
  closeTxHash?: string;
  openTime: number;
  closeTime?: number;
  status: "open" | "closed";
  pnl?: number;
  pnlUsd?: number;
  reason?: "tp" | "sl" | "timeout" | "manual";
}

export interface ClosedPosition extends Position {
  exitPrice: number;
  closeTxHash: string;
  closeTime: number;
  pnl: number;
  pnlUsd: number;
  reason: "tp" | "sl" | "timeout" | "manual";
}

export interface PositionConfig {
  routerAddress: string;
  usdtAddress: string;
  wbnbAddress: string;
  eligibleTokens: string[];
  maxSlippagePercent: number;
  monitorIntervalMs: number;
  positionTimeoutMs: number;
}
