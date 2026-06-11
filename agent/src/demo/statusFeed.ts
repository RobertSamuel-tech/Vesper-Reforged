/**
 * statusFeed.ts
 *
 * Builds the StatusResponse JSON consumed by the dashboard (GET /api/status,
 * GET /api/events, WebSocket /ws) by replaying DemoEngine scenarios and
 * deriving event-stream / trade / TWAK / x402 / pipeline / risk / timeline
 * state from each DemoEvent. In demo mode this loops through scenarios A-E
 * forever so the dashboard always has fresh, realistic data to poll.
 */

import { DemoEngine, type ScenarioId } from "./engine.js";
import { isDemoMode, isShadowMode } from "./fallback.js";
import type { DemoEvent, DemoEventType } from "./recorder.js";

export type EventType = DemoEventType;

export interface AgentEvent {
  id: string;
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

export type TradeStatus = "OPEN" | "TAKE_PROFIT" | "STOP_LOSS" | "TIMEOUT";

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

export interface TwakState {
  active: boolean;
  walletAddress: string;
  txHash?: string | null;
}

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

export type RegistrationStatus = "registered" | "not_registered" | "pending" | "error" | "unknown";

/** Competition registration status. Never report "registered" unless a real on-chain read confirmed it. */
export interface RegistrationInfo {
  status: RegistrationStatus;
  agentAddress?: string;
  competitionContract?: string;
  txHash?: string;
  detail?: string;
}

export interface TimelineMarker {
  hoursAgo: number;
  type: EventType;
  label: string;
  outcome?: "profit" | "loss" | "open";
  pnlPercent?: number;
  token?: string;
}

export interface StatusResponse {
  mode: "live" | "demo";
  /** True if SHADOW_MODE is active (full pipeline runs, no broadcasts). Always false in demo mode. */
  shadowMode: boolean;
  risk: RiskStatus;
  events: AgentEvent[];
  position: null;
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

const PIPELINE_ORDER: PipelineStage[] = ["mcp", "scanner", "x402", "twak", "execution", "risk"];
const SCENARIO_ORDER: ScenarioId[] = ["A", "B", "C", "D", "E"];
const WALLET_ADDRESS = "0x71C7656EC7ab88b098defB751B7401B5f6d8976";
const MAX_EVENTS = 50;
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

/** Streams demo (or, once wired up, live) events and exposes a polled StatusResponse snapshot. */
export class StatusFeed {
  private readonly mode: "demo" | "live";
  private readonly shadowMode: boolean;
  private readonly engine: DemoEngine;
  private readonly startedAt = Date.now();

  private events: AgentEvent[] = [];
  private trade: TradeCard | null = null;
  private twak: TwakState = { active: false, walletAddress: WALLET_ADDRESS, txHash: null };
  private x402: X402Receipt = {
    active: false,
    service: "",
    provider: "",
    costUsd: "",
    receiptHash: "",
    settled: false,
  };
  private pipeline: PipelineState = { active: null, completed: [] };
  private risk: RiskStatus = {
    currentDrawdown: 0,
    maxDrawdown: 15,
    dailyTrades: 0,
    totalTrades: 0,
    availableCapital: "1000000000000000000",
    halted: false,
    canTrade: true,
    positionSizePercent: 10,
    stopLossPercent: 3,
    takeProfitPercent: 4,
  };
  private timeline: TimelineMarker[] = [];
  private capitalUsd = 1000;
  private fundingSignalsToday = 0;
  private nextTradeId = 42;
  private scenarioIndex = 0;
  private eventCounter = 0;
  private scenarioTimer: NodeJS.Timeout | null = null;
  private listeners: Array<(event: AgentEvent) => void> = [];

  constructor() {
    this.mode = isDemoMode() ? "demo" : "live";
    this.shadowMode = isShadowMode();
    this.engine = new DemoEngine(this.mode === "demo");
    if (this.mode === "demo") this.playNextScenario();
  }

  /** Subscribes to each new event as it streams in (used by the WebSocket server). */
  onEvent(listener: (event: AgentEvent) => void): void {
    this.listeners.push(listener);
  }

  /** Returns a fresh StatusResponse snapshot for GET /api/status. */
  getStatus(): StatusResponse {
    return {
      mode: this.mode,
      shadowMode: this.shadowMode,
      risk: { ...this.risk },
      events: [...this.events].reverse(),
      position: null,
      trade: this.trade ? { ...this.trade } : null,
      twak: { ...this.twak },
      x402: { ...this.x402 },
      pipeline: { ...this.pipeline, completed: [...this.pipeline.completed] },
      timeline: this.timeline.map((marker) => ({ ...marker })),
      capitalUsd: this.capitalUsd,
      fundingSignalsToday: this.fundingSignalsToday,
      // StatusFeed has no CompetitionRegistration of its own — never fabricate
      // a registration result. See VesperOrchestrator.getRegistrationStatus()
      // for the real, on-chain-verified status.
      registration: null,
    };
  }

  /** Returns the most recent `limit` events, newest first, for GET /api/events. */
  getEvents(limit = MAX_EVENTS): AgentEvent[] {
    return [...this.events].reverse().slice(0, limit);
  }

  /** Emergency stop for POST /api/halt: irreversible until the process restarts. */
  halt(reason = "manual halt via /api/halt"): RiskStatus {
    this.risk.halted = true;
    this.risk.canTrade = false;
    this.risk.haltReason = reason;
    this.engine.stop();
    if (this.scenarioTimer) clearTimeout(this.scenarioTimer);
    this.pipeline = { active: "risk", completed: PIPELINE_ORDER.slice(0, -1) };
    return { ...this.risk };
  }

  private playNextScenario(): void {
    const id = SCENARIO_ORDER[this.scenarioIndex % SCENARIO_ORDER.length]!;
    this.scenarioIndex += 1;

    const option = this.engine.listScenarios().find((s) => s.id === id);
    const durationMs = (option?.duration ?? 30) * 1000;

    this.engine.replay(id, (event) => this.handleEvent(event), 1);

    this.scenarioTimer = setTimeout(() => {
      if (!this.risk.halted) this.playNextScenario();
    }, durationMs + 1000);
  }

  private ageTimeline(): void {
    const elapsedHours = (Date.now() - this.startedAt) / 3_600_000;
    this.timeline = this.timeline
      .map((marker) => ({ ...marker, hoursAgo: marker.hoursAgo + elapsedHours }))
      .filter((marker) => marker.hoursAgo <= TIMELINE_WINDOW_HOURS);
  }

  private handleEvent(event: DemoEvent): void {
    this.eventCounter += 1;
    const agentEvent: AgentEvent = {
      id: `evt-${this.eventCounter}`,
      time: Date.now(),
      type: event.type,
      title: event.title,
      detail: event.detail,
      txHash: event.txHash ?? null,
      amount: event.amount ?? null,
      percent: event.percent ?? null,
    };
    this.events.push(agentEvent);
    if (this.events.length > MAX_EVENTS) this.events.shift();
    for (const listener of this.listeners) listener(agentEvent);

    this.updatePipeline(event.type);
    this.updateTwak(event);
    this.updateX402(event);
    this.updateTrade(event);
    this.updateRisk(event);
    this.updateTimeline(event);
  }

  private updatePipeline(type: EventType): void {
    const stageByType: Partial<Record<EventType, PipelineStage>> = {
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
    this.pipeline = { active: stage, completed: PIPELINE_ORDER.slice(0, idx) };
  }

  private updateTwak(event: DemoEvent): void {
    this.twak.active = event.type === "signing";
    if (event.type === "tx" && event.txHash) this.twak.txHash = event.txHash;
  }

  private updateX402(event: DemoEvent): void {
    this.x402.active = event.type === "payment" && !!event.amount;
    if (this.x402.active) {
      this.x402.service = "CMC Funding Rate Feed";
      this.x402.provider = "CoinMarketCap Hub";
      this.x402.costUsd = event.amount ?? "$0.003";
      this.x402.receiptHash = event.txHash ?? this.x402.receiptHash;
      this.x402.settled = true;
    }
  }

  private updateTrade(event: DemoEvent): void {
    if (event.type === "signal") {
      const token = extractToken(event.detail) ?? this.trade?.token ?? "CAKE";
      const entryPrice = DEFAULT_PRICES[token] ?? 100;
      this.trade = {
        id: this.nextTradeId,
        token,
        entryPrice,
        currentPrice: entryPrice,
        pnlPercent: 0,
        sizeUsd: this.capitalUsd * (this.risk.positionSizePercent / 100),
        sizePercent: this.risk.positionSizePercent,
        stopLoss: entryPrice * (1 - this.risk.stopLossPercent / 100),
        takeProfit: entryPrice * (1 + this.risk.takeProfitPercent / 100),
        status: "OPEN",
        openTime: Date.now(),
        closeTime: null,
        txHash: null,
      };
      this.nextTradeId += 1;
      this.fundingSignalsToday += 1;
      return;
    }

    if (!this.trade) return;

    if (event.type === "tx") {
      const entry = extractPrice(event.detail, "Entry");
      const sl = extractPrice(event.detail, "SL");
      const tp = extractPrice(event.detail, "TP");
      if (entry !== null) this.trade.entryPrice = entry;
      if (sl !== null) this.trade.stopLoss = sl;
      if (tp !== null) this.trade.takeProfit = tp;
      this.trade.txHash = event.txHash ?? this.trade.txHash;
      this.trade.status = "OPEN";
      return;
    }

    if (event.type === "pnl") {
      const pct = event.percent ?? 0;
      this.trade.pnlPercent = pct;
      this.trade.currentPrice = this.trade.entryPrice * (1 + pct / 100);
      this.trade.status = pct >= 0 ? "TAKE_PROFIT" : "STOP_LOSS";
      this.trade.closeTime = Date.now();
      this.trade.txHash = event.txHash ?? this.trade.txHash;
    }
  }

  private updateRisk(event: DemoEvent): void {
    if (event.type === "tx") this.risk.dailyTrades += 1;
    if (event.type === "pnl") {
      this.risk.totalTrades += 1;
      const pct = event.percent ?? 0;
      this.capitalUsd += this.capitalUsd * (this.risk.positionSizePercent / 100) * (pct / 100);
      if (pct < 0) this.risk.currentDrawdown = Math.min(this.risk.maxDrawdown, this.risk.currentDrawdown - pct);
    }
    if (event.type === "halt") {
      this.risk.halted = true;
      this.risk.canTrade = false;
      this.risk.currentDrawdown = this.risk.maxDrawdown + 0.2;
      this.risk.haltReason = event.detail;
    }
  }

  private updateTimeline(event: DemoEvent): void {
    this.ageTimeline();
    const marker: TimelineMarker = {
      hoursAgo: 0,
      type: event.type,
      label: event.title,
      token: event.type === "signal" ? (extractToken(event.detail) ?? this.trade?.token) : this.trade?.token,
    };
    if (event.type === "pnl") {
      marker.pnlPercent = event.percent ?? 0;
      marker.outcome = (event.percent ?? 0) >= 0 ? "profit" : "loss";
    } else if (event.type === "halt") {
      marker.outcome = "loss";
    } else {
      marker.outcome = "open";
    }
    this.timeline.push(marker);
  }
}
