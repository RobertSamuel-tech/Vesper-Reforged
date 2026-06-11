export type EventType = "signal" | "payment" | "signing" | "tx" | "halt" | "pnl";

/** A single event in the agent event stream — one canonical shape for both demo and live modes. */
export interface AgentEvent {
  id: string;
  /** Unix ms timestamp. */
  time: number;
  type: EventType;
  title: string;
  detail: string;
  txHash?: string | null;
  amount?: string | null;
  percent?: number | null;
}

export interface RiskStatus {
  currentDrawdown: number;
  maxDrawdown: number;
  dailyTrades: number;
  totalTrades: number;
  availableCapital: string;
  halted: boolean;
  haltReason?: string;
  canTrade: boolean;
  positionSizePercent: number;
  stopLossPercent: number;
  takeProfitPercent: number;
}

export interface Position {
  token: string;
  entryPrice: number;
  currentPrice: number;
  sizeUsd: number;
  pnlPercent: number;
  /** Unix ms timestamp the position was opened. */
  openTime: number;
  stopLoss: number;
  takeProfit: number;
}

export type TradeStatus = "OPEN" | "TAKE_PROFIT" | "STOP_LOSS" | "TIMEOUT";

/** The most recent (or currently open) trade — drives the Mission Control card. */
export interface TradeCard {
  id: number;
  token: string;
  entryPrice: number;
  currentPrice: number;
  pnlPercent: number;
  sizeUsd: number;
  sizePercent: number;
  stopLoss: number;
  takeProfit: number;
  status: TradeStatus;
  openTime: number;
  closeTime?: number | null;
  txHash?: string | null;
}

/** Drives the TWAK signing flow visualization. */
export interface TwakState {
  active: boolean;
  walletAddress: string;
  txHash?: string | null;
}

/** Drives the x402 data marketplace receipt card. */
export interface X402Receipt {
  active: boolean;
  service: string;
  provider: string;
  costUsd: string;
  receiptHash: string;
  settled: boolean;
}

export type PipelineStage = "mcp" | "scanner" | "x402" | "twak" | "execution" | "risk";

export interface PipelineState {
  active: PipelineStage | null;
  completed: PipelineStage[];
}

/** A marker on the 8-hour funding-rate timeline. */
export interface TimelineMarker {
  /** Hours before now, 0-8. */
  hoursAgo: number;
  type: EventType;
  label: string;
  /** Outcome of the related trade, used for marker color. */
  outcome?: "profit" | "loss" | "open";
  pnlPercent?: number;
  token?: string;
  txHash?: string | null;
}

export type RegistrationStatus = "registered" | "not_registered" | "pending" | "error" | "unknown";

/** Competition registration status. Never report "registered" unless a real on-chain read confirmed it. */
export interface RegistrationInfo {
  status: RegistrationStatus;
  agentAddress?: string;
  competitionContract?: string;
  txHash?: string;
  detail?: string;
}

/** Shape returned by GET /api/status, polled every 5s. */
export interface StatusResponse {
  mode: "live" | "demo";
  /** True if SHADOW_MODE is active (full pipeline runs, no broadcasts). Always false in demo mode. */
  shadowMode: boolean;
  risk: RiskStatus;
  events: AgentEvent[];
  position: Position | null;
  trade: TradeCard | null;
  twak: TwakState;
  x402: X402Receipt;
  pipeline: PipelineState;
  timeline: TimelineMarker[];
  capitalUsd: number;
  fundingSignalsToday: number;
  /** Competition registration status, or null if not available from this feed. */
  registration: RegistrationInfo | null;
}
