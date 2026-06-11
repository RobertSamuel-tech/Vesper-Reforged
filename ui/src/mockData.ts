/**
 * mockData.ts
 *
 * Offline demo data: a self-contained, looping "scenario" used whenever
 * /api/status is unreachable (or DEMO_MODE is on, server-side). Lets the
 * dashboard run entirely without a backend.
 */

import type { AgentEvent, PipelineStage, StatusResponse, TimelineMarker } from "./types";

const PIPELINE_ORDER: PipelineStage[] = ["mcp", "scanner", "x402", "twak", "execution", "risk"];

const WALLET_ADDRESS = "0x71C7656EC7ab88b098defB751B7401B5f6d8976";

const SCRIPT: Array<Omit<AgentEvent, "id" | "time">> = [
  {
    type: "signal",
    title: "Funding Flip Detected",
    detail: "CAKE: +0.8% → -0.2% (4h change)",
    percent: 67,
    txHash: null,
    amount: null,
  },
  {
    type: "payment",
    title: "Data Marketplace Purchase",
    detail: "CMC Funding Rate Feed",
    amount: "$0.003",
    txHash: "0xabc123def456789012345678901234567890abcd",
    percent: null,
  },
  {
    type: "signing",
    title: "TWAK Local Signing",
    detail: "Trust Wallet Core — keys never leave device",
    amount: null,
    txHash: null,
    percent: null,
  },
  {
    type: "tx",
    title: "Trade Executed",
    detail: "USDT → CAKE | Slippage 0.3% | Size 10%",
    amount: null,
    txHash: "0xdef2345678901234567890123456789012345678",
    percent: null,
  },
  {
    type: "pnl",
    title: "Take Profit Hit",
    detail: "+2.8% in 45 minutes | $2.80 profit",
    percent: 2.8,
    txHash: "0xghi3456789012345678901234567890123456789",
    amount: null,
  },
];

const TIMELINE: TimelineMarker[] = [
  { hoursAgo: 7.6, type: "signal", label: "BNB funding flip detected", outcome: "open", token: "BNB" },
  {
    hoursAgo: 6.9,
    type: "payment",
    label: "x402 payment: $0.003",
    outcome: "open",
    token: "BNB",
    txHash: "0xabc123def456789012345678901234567890abcd",
  },
  { hoursAgo: 6.7, type: "signing", label: "TWAK signature verified", outcome: "open", token: "BNB" },
  {
    hoursAgo: 6.5,
    type: "tx",
    label: "USDT → BNB executed",
    outcome: "open",
    token: "BNB",
    txHash: "0xdef2345678901234567890123456789012345678",
  },
  { hoursAgo: 4.2, type: "signal", label: "ETH funding flip detected", outcome: "open", token: "ETH" },
  {
    hoursAgo: 3.7,
    type: "pnl",
    label: "Stop loss hit: -3.0%",
    outcome: "loss",
    pnlPercent: -3.0,
    token: "ETH",
    txHash: "0x456def1234567890123456789012345678901234",
  },
  { hoursAgo: 3.5, type: "halt", label: "Engine halted: 15.2% drawdown", outcome: "loss", token: "ETH" },
  { hoursAgo: 0.4, type: "signal", label: "CAKE funding flip detected", outcome: "open", token: "CAKE" },
  {
    hoursAgo: 0.05,
    type: "pnl",
    label: "Take profit hit: +2.8%",
    outcome: "profit",
    pnlPercent: 2.8,
    token: "CAKE",
    txHash: "0xghi3456789012345678901234567890123456789",
  },
];

let tick = 0;

/** Returns the next tick of the looping offline demo scenario. */
export function getDemoStatus(): StatusResponse {
  tick += 1;
  const cycle = tick % (SCRIPT.length * 2);
  const visible = Math.min(cycle + 1, SCRIPT.length);
  const halted = cycle >= SCRIPT.length;
  const now = Date.now();

  const events: AgentEvent[] = SCRIPT.slice(0, visible)
    .map((event, i) => ({
      ...event,
      id: `demo-${i}`,
      time: now - (visible - 1 - i) * 15_000,
    }))
    .reverse();

  const progress = visible / SCRIPT.length;
  const stageIndex = (visible - 1) % PIPELINE_ORDER.length;
  const entryPrice = 2.84;
  const currentPrice = entryPrice * (1 + progress * 0.028);
  const tookProfit = visible >= SCRIPT.length;

  return {
    mode: "demo",
    shadowMode: false,
    risk: {
      currentDrawdown: halted ? 15.2 : 2.1,
      maxDrawdown: 15,
      dailyTrades: Math.min(5, visible),
      totalTrades: 42,
      availableCapital: "970000000000000000",
      halted,
      ...(halted ? { haltReason: "max drawdown reached (15.20%)" } : {}),
      canTrade: !halted,
      positionSizePercent: 10,
      stopLossPercent: 3,
      takeProfitPercent: 4,
    },
    events,
    position: halted
      ? null
      : {
          token: "CAKE",
          entryPrice,
          currentPrice,
          sizeUsd: 100,
          pnlPercent: progress * 2.8,
          openTime: now - visible * 15_000,
          stopLoss: entryPrice * 0.97,
          takeProfit: entryPrice * 1.04,
        },
    trade: {
      id: 42,
      token: "CAKE",
      entryPrice,
      currentPrice: tookProfit ? entryPrice * 1.04 : currentPrice,
      pnlPercent: tookProfit ? 2.8 : progress * 2.8,
      sizeUsd: 100,
      sizePercent: 10,
      stopLoss: entryPrice * 0.97,
      takeProfit: entryPrice * 1.04,
      status: tookProfit ? "TAKE_PROFIT" : "OPEN",
      openTime: now - visible * 15_000,
      closeTime: tookProfit ? now : null,
      txHash: "0xdef2345678901234567890123456789012345678",
    },
    twak: {
      active: events[0]?.type === "signing",
      walletAddress: WALLET_ADDRESS,
      txHash: "0xdef2345678901234567890123456789012345678",
    },
    x402: {
      active: events[0]?.type === "payment",
      service: "CMC Funding Rate Feed",
      provider: "CoinMarketCap Hub",
      costUsd: "$0.003",
      receiptHash: "0xabc123def456789012345678901234567890abcd",
      settled: true,
    },
    pipeline: {
      active: PIPELINE_ORDER[stageIndex] ?? null,
      completed: PIPELINE_ORDER.slice(0, stageIndex),
    },
    timeline: TIMELINE,
    capitalUsd: 1000 + progress * 2.8,
    fundingSignalsToday: 3,
    // Offline mock has no CompetitionRegistration to query — never fabricate
    // a registration result.
    registration: null,
  };
}
