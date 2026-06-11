/**
 * judgeNarrative.ts
 *
 * Defines the 90-second "Judge Demo" narrative: a fixed sequence of scenes
 * that drive the existing dashboard's normal widgets (event stream,
 * pipeline, TWAK/x402 cards, trade card, risk panel, timeline) to tell the
 * story of why VESPER survives the competition.
 *
 * This is data only — no rendering, no fullscreen takeover. The UI-side copy
 * lives in ui/src/judgeNarrative.ts and is consumed by
 * ui/src/narrativeEngine.ts, which folds these scenes into the same
 * StatusResponse shape used by live polling and scenario replay.
 */

import type { DemoEvent } from "./recorder.js";
import type { PipelineStage, RiskStatus, TradeCard, TimelineMarker } from "./statusFeed.js";

export type NarrativeHighlight = "riskShield" | "eventStream" | "tradeCard" | "pipeline" | "timeline" | "metrics";

export type NarratorEventType = "info" | "warning" | "success" | "critical";

/** A timeline marker contributed by a narrative scene, added at `time` seconds into the narrative. */
export interface NarrativeTimelineMarker {
  /** Seconds from the start of the narrative. */
  time: number;
  type: TimelineMarker["type"];
  label: string;
  outcome?: TimelineMarker["outcome"];
  pnlPercent?: number;
  token?: string;
}

export interface NarrativeDashboardActions {
  /** Events appended to the event stream; each event's `time` is seconds from the start of the narrative. */
  addEvents?: DemoEvent[];
  /** Merged onto the current risk status when the scene starts. */
  updateRisk?: Partial<RiskStatus>;
  /** Merged onto (or used to open) the trade card when the scene starts. */
  updateTrade?: Partial<TradeCard>;
  /** Pipeline stages reached so far; the last entry becomes the active stage, the rest are marked completed. */
  highlightPipeline?: PipelineStage[];
  /** Markers added to the funding-rate timeline as the narrative progresses. */
  timelineMarkers?: NarrativeTimelineMarker[];
}

export interface NarrativeScene {
  id: number;
  name: string;
  /** Seconds from the start of the narrative. */
  startTime: number;
  /** Scene length in seconds. */
  duration: number;
  highlightComponent: NarrativeHighlight;
  narratorEvent: {
    title: string;
    detail: string;
    type: NarratorEventType;
  };
  dashboardActions: NarrativeDashboardActions;
}

/** Total narrative length in seconds. */
export const NARRATIVE_TOTAL_DURATION = 90;

/**
 * Six scenes telling the "VESPER survives the competition" story. All values
 * here are illustrative narrative content (titles, copy, sample tx hashes) —
 * the dashboard renders them through the same widgets used for live and
 * shadow-mode data, so judges see the real product, not a recording.
 */
export const NARRATIVE_SCENES: NarrativeScene[] = [
  {
    id: 1,
    name: "THE HOOK",
    startTime: 0,
    duration: 10,
    highlightComponent: "riskShield",
    narratorEvent: {
      title: "Competition Survival Requirements",
      detail:
        "90% of agents will die this week — blown up by drawdown or disqualified by inactivity. VESPER was built to survive.",
      type: "critical",
    },
    dashboardActions: {
      updateRisk: { currentDrawdown: 0, dailyTrades: 0, totalTrades: 0, halted: false, canTrade: true },
      addEvents: [
        {
          time: 0,
          type: "halt",
          title: "SURVIVAL MODE ENGAGED",
          detail: "Max DD: 15% | Daily limit: 5 trades | Minimum: 1/day",
          percent: null,
          txHash: null,
        },
      ],
    },
  },
  {
    id: 2,
    name: "THE OXYGEN",
    startTime: 10,
    duration: 15,
    highlightComponent: "eventStream",
    narratorEvent: {
      title: "The Oxygen: x402 Data",
      detail: "No payment. No data. No trade. VESPER pays per-request for premium funding-rate data.",
      type: "info",
    },
    dashboardActions: {
      addEvents: [
        {
          time: 10,
          type: "signal",
          title: "Funding Flip Detected",
          detail: "CAKE: +0.8% → -0.2% (4h change)",
          percent: 67,
          txHash: null,
        },
        {
          time: 15,
          type: "payment",
          title: "x402 Data Purchase",
          detail: "CMC Funding Rate Feed | $0.003 | SETTLED",
          amount: "$0.003",
          txHash: "0xabc123def456789012345678901234567890abcd",
        },
      ],
      highlightPipeline: ["mcp", "scanner", "x402"],
    },
  },
  {
    id: 3,
    name: "THE FIST",
    startTime: 25,
    duration: 15,
    highlightComponent: "pipeline",
    narratorEvent: {
      title: "The Fist: TWAK Local Signing",
      detail: "Keys never leave the device. Autonomous execution with zero custody risk.",
      type: "success",
    },
    dashboardActions: {
      addEvents: [
        {
          time: 25,
          type: "signing",
          title: "TWAK Local Signing",
          detail: "Trust Wallet Core — deriving wallet from mnemonic...",
          amount: null,
          txHash: null,
        },
        {
          time: 30,
          type: "signing",
          title: "TWAK Local Signing",
          detail: "✅ Local signature verified. Broadcasting...",
          amount: null,
          txHash: null,
        },
        {
          time: 35,
          type: "tx",
          title: "Autonomous Execution",
          detail: "USDT → CAKE | Slippage: 0.3% | Size: 10%",
          amount: null,
          txHash: "0xdef2345678901234567890123456789012345678",
        },
      ],
      highlightPipeline: ["mcp", "scanner", "x402", "twak", "execution"],
      updateTrade: {
        token: "CAKE",
        entryPrice: 2.84,
        currentPrice: 2.84,
        pnlPercent: 0,
        sizeUsd: 100,
        sizePercent: 10,
        stopLoss: 2.75,
        takeProfit: 2.92,
        status: "OPEN",
        closeTime: null,
        txHash: "0xdef2345678901234567890123456789012345678",
      },
    },
  },
  {
    id: 4,
    name: "THE HEARTBEAT",
    startTime: 40,
    duration: 15,
    highlightComponent: "metrics",
    narratorEvent: {
      title: "The Heartbeat: Activity Maintenance",
      detail: "Even during dead markets, VESPER maintains required competition activity with micro-trades.",
      type: "warning",
    },
    dashboardActions: {
      addEvents: [
        {
          time: 40,
          type: "signal",
          title: "No Funding Opportunities",
          detail: "Market quiet. Heartbeat protection on standby.",
          percent: null,
          txHash: null,
        },
        {
          time: 45,
          type: "tx",
          title: "HEARTBEAT EXECUTION",
          detail: "USDT → BNB | Minimum size | Activity maintained",
          amount: null,
          txHash: "0xheartbeat567890123456789012345678901234ab",
        },
      ],
      updateRisk: { dailyTrades: 1, totalTrades: 2 },
    },
  },
  {
    id: 5,
    name: "THE KILL",
    startTime: 55,
    duration: 20,
    highlightComponent: "tradeCard",
    narratorEvent: {
      title: "The Kill: Autonomous Profit",
      detail: "Fully autonomous. Fully verifiable. The agent captures the move without human intervention.",
      type: "success",
    },
    dashboardActions: {
      addEvents: [
        {
          time: 55,
          type: "pnl",
          title: "Price Movement",
          detail: "CAKE: $2.84 → $2.88 (+1.4%)",
          percent: 1.4,
          txHash: null,
        },
        {
          time: 65,
          type: "pnl",
          title: "Price Movement",
          detail: "CAKE: $2.88 → $2.92 (+2.8%)",
          percent: 2.8,
          txHash: null,
        },
        {
          time: 75,
          type: "pnl",
          title: "TAKE PROFIT HIT",
          detail: "+2.8% in 45 minutes | $2.80 profit",
          percent: 2.8,
          txHash: "0xexit890123456789012345678901234567890abcd",
        },
      ],
      updateTrade: {
        currentPrice: 2.92,
        pnlPercent: 2.8,
        status: "TAKE_PROFIT",
        txHash: "0xexit890123456789012345678901234567890abcd",
      },
      timelineMarkers: [
        { time: 55, type: "signal", label: "Funding Flip Detected", token: "CAKE", outcome: "open" },
        { time: 65, type: "tx", label: "Autonomous Execution", token: "CAKE", outcome: "open" },
        { time: 75, type: "pnl", label: "Take Profit Hit", token: "CAKE", pnlPercent: 2.8, outcome: "profit" },
      ],
    },
  },
  {
    id: 6,
    name: "THE VAULT",
    startTime: 75,
    duration: 15,
    highlightComponent: "riskShield",
    narratorEvent: {
      title: "VESPER SURVIVES",
      detail: "When others die to drawdown and inactivity, VESPER endures. Built for the competition. Built to win.",
      type: "success",
    },
    dashboardActions: {
      addEvents: [
        {
          time: 80,
          type: "signal",
          title: "VESPER SURVIVAL REPORT",
          detail: "x402 ✓ | TWAK ✓ | On-Chain ✓ | Risk Limits ✓ | Activity ✓",
          percent: null,
          txHash: null,
        },
        {
          time: 85,
          type: "signal",
          title: "Final Metrics",
          detail: "Max DD: 3.1% | Trades: 9 | Status: ALIVE",
          percent: null,
          txHash: null,
        },
      ],
      updateRisk: { currentDrawdown: 3.1, dailyTrades: 2, totalTrades: 9, halted: false },
      highlightPipeline: ["mcp", "scanner", "x402", "twak", "execution", "risk"],
    },
  },
];
