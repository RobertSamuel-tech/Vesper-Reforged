/**
 * replay.ts
 *
 * Drives the dashboard's normal StatusResponse state from a DemoScenario
 * (scenarios.ts), progressively, on the same timeline used by the live
 * agent (agent/src/demo/statusFeed.ts: updatePipeline/updateTwak/updateX402/
 * updateTrade/updateRisk/updateTimeline). The dashboard renders this exactly
 * like a polled StatusResponse — no overlay, no separate "video" UI.
 */

import type {
  AgentEvent,
  PipelineStage,
  PipelineState,
  RiskStatus,
  StatusResponse,
  TimelineMarker,
  TradeCard,
  TwakState,
  X402Receipt,
} from "./types";
import type { DemoEvent, DemoScenario } from "./scenarios";

const PIPELINE_ORDER: PipelineStage[] = ["mcp", "scanner", "x402", "twak", "execution", "risk"];
const TIMELINE_WINDOW_HOURS = 8;

const DEFAULT_PRICES: Record<string, number> = {
  CAKE: 2.84,
  BNB: 580,
  ETH: 3200,
  LINK: 14.2,
  AVAX: 28.5,
};

function extractToken(detail: string): string | null {
  const match = /^([A-Z]{2,6})[: ]/.exec(detail);
  return match ? match[1]! : null;
}

function extractPrice(detail: string, label: string): number | null {
  const match = new RegExp(`${label}\\s*\\$([\\d.]+)`).exec(detail);
  return match ? Number(match[1]) : null;
}

/** Internal mutable replay state, mirroring StatusFeed's private fields. */
interface ReplayState {
  events: AgentEvent[];
  trade: TradeCard | null;
  twak: TwakState;
  x402: X402Receipt;
  pipeline: PipelineState;
  risk: RiskStatus;
  timeline: TimelineMarker[];
  capitalUsd: number;
  fundingSignalsToday: number;
  nextTradeId: number;
  eventCounter: number;
  startedAt: number;
}

/** Builds a fresh replay state from a baseline StatusResponse (preserves wallet address, risk caps, capital). */
function initReplayState(baseline: StatusResponse): ReplayState {
  return {
    events: [],
    trade: null,
    twak: { active: false, walletAddress: baseline.twak.walletAddress, txHash: null },
    x402: { active: false, service: "", provider: "", costUsd: "", receiptHash: "", settled: false },
    pipeline: { active: null, completed: [] },
    risk: {
      ...baseline.risk,
      currentDrawdown: 0,
      dailyTrades: 0,
      halted: false,
      canTrade: true,
      haltReason: undefined,
    },
    timeline: [],
    capitalUsd: baseline.capitalUsd,
    fundingSignalsToday: 0,
    nextTradeId: 42,
    eventCounter: 0,
    startedAt: Date.now(),
  };
}

function updatePipeline(state: ReplayState, type: DemoEventType_): void {
  const stageByType: Partial<Record<DemoEventType_, PipelineStage>> = {
    signal: "scanner",
    payment: "x402",
    signing: "twak",
    tx: "execution",
    pnl: "risk",
    halt: "risk",
  };
  const stage = stageByType[type];
  if (!stage) return;

  const idx = PIPELINE_ORDER.indexOf(stage);
  state.pipeline = { active: stage, completed: PIPELINE_ORDER.slice(0, idx) };
}

function updateTwak(state: ReplayState, event: DemoEvent): void {
  state.twak.active = event.type === "signing";
  if (event.type === "tx" && event.txHash) state.twak.txHash = event.txHash;
}

function updateX402(state: ReplayState, event: DemoEvent): void {
  state.x402.active = event.type === "payment" && !!event.amount;
  if (state.x402.active) {
    state.x402.service = "CMC Funding Rate Feed";
    state.x402.provider = "CoinMarketCap Hub";
    state.x402.costUsd = event.amount ?? "$0.003";
    state.x402.receiptHash = event.txHash ?? state.x402.receiptHash;
    state.x402.settled = true;
  }
}

function updateTrade(state: ReplayState, event: DemoEvent): void {
  if (event.type === "signal") {
    const token = extractToken(event.detail) ?? state.trade?.token ?? "CAKE";
    const entryPrice = DEFAULT_PRICES[token] ?? 100;
    state.trade = {
      id: state.nextTradeId,
      token,
      entryPrice,
      currentPrice: entryPrice,
      pnlPercent: 0,
      sizeUsd: state.capitalUsd * (state.risk.positionSizePercent / 100),
      sizePercent: state.risk.positionSizePercent,
      stopLoss: entryPrice * (1 - state.risk.stopLossPercent / 100),
      takeProfit: entryPrice * (1 + state.risk.takeProfitPercent / 100),
      status: "OPEN",
      openTime: Date.now(),
      closeTime: null,
      txHash: null,
    };
    state.nextTradeId += 1;
    state.fundingSignalsToday += 1;
    return;
  }

  if (!state.trade) return;

  if (event.type === "tx") {
    const entry = extractPrice(event.detail, "Entry");
    const sl = extractPrice(event.detail, "SL");
    const tp = extractPrice(event.detail, "TP");
    if (entry !== null) state.trade.entryPrice = entry;
    if (sl !== null) state.trade.stopLoss = sl;
    if (tp !== null) state.trade.takeProfit = tp;
    state.trade.txHash = event.txHash ?? state.trade.txHash;
    state.trade.status = "OPEN";
    return;
  }

  if (event.type === "pnl") {
    const pct = event.percent ?? 0;
    state.trade.pnlPercent = pct;
    state.trade.currentPrice = state.trade.entryPrice * (1 + pct / 100);
    state.trade.status = pct >= 0 ? "TAKE_PROFIT" : "STOP_LOSS";
    state.trade.closeTime = Date.now();
    state.trade.txHash = event.txHash ?? state.trade.txHash;
  }
}

function updateRisk(state: ReplayState, event: DemoEvent): void {
  if (event.type === "tx") state.risk.dailyTrades += 1;
  if (event.type === "pnl") {
    state.risk.totalTrades += 1;
    const pct = event.percent ?? 0;
    state.capitalUsd += state.capitalUsd * (state.risk.positionSizePercent / 100) * (pct / 100);
    if (pct < 0) state.risk.currentDrawdown = Math.min(state.risk.maxDrawdown, state.risk.currentDrawdown - pct);
  }
  if (event.type === "halt") {
    state.risk.halted = true;
    state.risk.canTrade = false;
    state.risk.currentDrawdown = state.risk.maxDrawdown + 0.2;
    state.risk.haltReason = event.detail;
  }
}

function updateTimeline(state: ReplayState, event: DemoEvent): void {
  const elapsedHours = (Date.now() - state.startedAt) / 3_600_000;
  state.timeline = state.timeline
    .map((marker) => ({ ...marker, hoursAgo: marker.hoursAgo + elapsedHours }))
    .filter((marker) => marker.hoursAgo <= TIMELINE_WINDOW_HOURS);

  const marker: TimelineMarker = {
    hoursAgo: 0,
    type: event.type,
    label: event.title,
    token: event.type === "signal" ? (extractToken(event.detail) ?? state.trade?.token) : state.trade?.token,
    txHash: event.txHash ?? null,
  };
  if (event.type === "pnl") {
    marker.pnlPercent = event.percent ?? 0;
    marker.outcome = (event.percent ?? 0) >= 0 ? "profit" : "loss";
  } else if (event.type === "halt") {
    marker.outcome = "loss";
  } else {
    marker.outcome = "open";
  }
  state.timeline.push(marker);
}

const MAX_EVENTS = 50;

function applyEvent(state: ReplayState, event: DemoEvent): void {
  state.eventCounter += 1;
  const agentEvent: AgentEvent = {
    id: `replay-${state.eventCounter}`,
    time: Date.now(),
    type: event.type,
    title: event.title,
    detail: event.detail,
    txHash: event.txHash ?? null,
    amount: event.amount ?? null,
    percent: event.percent ?? null,
  };
  state.events.push(agentEvent);
  if (state.events.length > MAX_EVENTS) state.events.shift();

  updatePipeline(state, event.type);
  updateTwak(state, event);
  updateX402(state, event);
  updateTrade(state, event);
  updateRisk(state, event);
  updateTimeline(state, event);
}

function snapshot(state: ReplayState, baseline: StatusResponse): StatusResponse {
  return {
    ...baseline,
    events: [...state.events].reverse(),
    position: null,
    trade: state.trade ? { ...state.trade } : null,
    twak: { ...state.twak },
    x402: { ...state.x402 },
    pipeline: { ...state.pipeline, completed: [...state.pipeline.completed] },
    risk: { ...state.risk },
    timeline: state.timeline.map((marker) => ({ ...marker })),
    capitalUsd: state.capitalUsd,
    fundingSignalsToday: state.fundingSignalsToday,
  };
}

// Re-exported under a local alias to avoid clashing with the DOM lib's `EventType`.
type DemoEventType_ = DemoEvent["type"];

export interface ReplayHandle {
  stop: () => void;
}

/**
 * Plays `scenario` on its own timeline (event.time seconds from start),
 * calling `onUpdate` with a full StatusResponse snapshot after each event.
 * `baseline` supplies fields that don't change during replay (mode,
 * shadowMode, wallet address, risk caps, registration).
 */
export function startScenarioReplay(
  scenario: DemoScenario,
  baseline: StatusResponse,
  onUpdate: (next: StatusResponse) => void,
): ReplayHandle {
  const state = initReplayState(baseline);
  onUpdate(snapshot(state, baseline));

  const timers = scenario.events.map((event) =>
    setTimeout(() => {
      applyEvent(state, event);
      onUpdate(snapshot(state, baseline));
    }, event.time * 1000),
  );

  return {
    stop: () => timers.forEach(clearTimeout),
  };
}
