/**
 * recorder.ts
 *
 * Defines the shape of demo events/scenarios, a registry of five pre-built
 * scenarios recorded during build week, and DemoRecorder for saving/loading
 * additional recorded scenarios as JSON files on disk.
 *
 * Pre-built SCENARIOS require no files and no network access — they are the
 * backbone of the "demo that cannot fail" (see fallback.ts/engine.ts).
 */

import { readdirSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** The kind of thing a demo event represents, used to pick its UI treatment. */
export type DemoEventType = "signal" | "payment" | "signing" | "tx" | "pnl" | "halt";

/**
 * A single timestamped event within a demo scenario. This is the canonical
 * shape streamed to the UI — both in demo replay and (once wired up) live
 * production mode use this same shape.
 */
export interface DemoEvent {
  /** Seconds from the start of the scenario. */
  time: number;
  type: DemoEventType;
  title: string;
  detail: string;
  percent?: number | null;
  amount?: string | null;
  txHash?: string | null;
}

/** A full demo scenario: a named, timed sequence of events. */
export interface DemoScenario {
  name: string;
  /** Total scenario length in seconds. */
  duration: number;
  events: DemoEvent[];
  /** Set when a scenario is recorded to disk via DemoRecorder.recordScenario(). */
  timestamp?: number;
}

/**
 * Five scenarios recorded during build week, hardcoded so the demo can
 * always run — even fully offline with no recordings on disk.
 */
export const SCENARIOS: DemoScenario[] = [
  {
    name: "A: CAKE Funding Flip +2.8%",
    duration: 120,
    events: [
      {
        time: 0,
        type: "signal",
        title: "Funding Flip Detected",
        detail: "CAKE: +0.8% → -0.2% (4h change)",
        percent: 67,
        txHash: null,
      },
      {
        time: 15,
        type: "payment",
        title: "x402 Payment",
        detail: "CMC Funding Rate Data",
        amount: "$0.003",
        txHash: "0xabc123def456789012345678901234567890abcd",
      },
      {
        time: 30,
        type: "signing",
        title: "TWAK Local Signing",
        detail: "Trust Wallet Core — Keys never leave device",
        amount: null,
        txHash: null,
      },
      {
        time: 45,
        type: "tx",
        title: "Autonomous Execution",
        detail: "USDT → CAKE | Slippage: 0.3% | Size: 10%",
        amount: null,
        txHash: "0xdef2345678901234567890123456789012345678",
      },
      {
        time: 90,
        type: "pnl",
        title: "Take Profit Hit",
        detail: "+2.8% in 45 minutes | $2.80 profit",
        percent: 2.8,
        txHash: "0xghi3456789012345678901234567890123456789",
      },
    ],
  },
  {
    name: "B: x402 Payment Failure",
    duration: 30,
    events: [
      {
        time: 0,
        type: "signal",
        title: "Funding Flip Detected",
        detail: "BNB: +1.2% → -0.5%",
        percent: 72,
        txHash: null,
      },
      {
        time: 10,
        type: "payment",
        title: "x402 Payment Failed",
        detail: "Insufficient x402 balance. Signal aborted.",
        amount: null,
        txHash: null,
      },
      {
        time: 15,
        type: "halt",
        title: "Signal Aborted",
        detail: "No data = no trade. Capital preserved.",
        percent: null,
        txHash: null,
      },
    ],
  },
  {
    name: "C: Risk Engine Halt at 15% DD",
    duration: 60,
    events: [
      {
        time: 0,
        type: "signal",
        title: "Funding Flip Detected",
        detail: "ETH: +0.6% → -0.3%",
        percent: 55,
        txHash: null,
      },
      {
        time: 15,
        type: "tx",
        title: "Position Opened",
        detail: "USDT → ETH | Size: 10% | Entry: $3,200",
        amount: null,
        txHash: "0x123abc...",
      },
      {
        time: 30,
        type: "pnl",
        title: "Stop Loss Hit",
        detail: "-3.0% | $30 loss",
        percent: -3.0,
        txHash: "0x456def...",
      },
      {
        time: 45,
        type: "signal",
        title: "Funding Flip Detected",
        detail: "CAKE: +0.9% → -0.4%",
        percent: 70,
        txHash: null,
      },
      {
        time: 50,
        type: "halt",
        title: "ENGINE HALTED",
        detail: "Drawdown: 15.2% | Daily loss: 5.1% | Trading stopped.",
        percent: null,
        txHash: null,
      },
    ],
  },
  {
    name: "D: TWAK Signing Animation",
    duration: 45,
    events: [
      {
        time: 0,
        type: "signal",
        title: "Funding Flip Detected",
        detail: "LINK: +0.7% → -0.1%",
        percent: 60,
        txHash: null,
      },
      {
        time: 10,
        type: "payment",
        title: "x402 Payment",
        detail: "CMC Data | $0.003",
        amount: "$0.003",
        txHash: "0xpay111...",
      },
      {
        time: 15,
        type: "signing",
        title: "TWAK Local Signing",
        detail: "Deriving wallet from mnemonic...",
        amount: null,
        txHash: null,
      },
      {
        time: 20,
        type: "signing",
        title: "TWAK Local Signing",
        detail: "Signing with Trust Wallet Core...",
        amount: null,
        txHash: null,
      },
      {
        time: 25,
        type: "signing",
        title: "TWAK Local Signing",
        detail: "✅ Signature verified. Broadcasting...",
        amount: null,
        txHash: null,
      },
      {
        time: 30,
        type: "tx",
        title: "Autonomous Execution",
        detail: "USDT → LINK | Tx confirmed in 3.2s",
        amount: null,
        txHash: "0xtx222...",
      },
    ],
  },
  {
    name: "E: BscScan Verification",
    duration: 30,
    events: [
      {
        time: 0,
        type: "tx",
        title: "Trade Executed",
        detail: "AVAX: Entry $28.50 | Size 10% | SL $27.65 | TP $29.64",
        amount: null,
        txHash: "0xtx333aaa...",
      },
      {
        time: 10,
        type: "pnl",
        title: "Position Closed",
        detail: "+4.0% in 2 hours | $40 profit",
        percent: 4.0,
        txHash: "0xtx444bbb...",
      },
      {
        time: 20,
        type: "signal",
        title: "Audit Trail",
        detail: "BscScan: 0xtx333aaa... → 0xtx444bbb... | Fully on-chain. Fully verifiable.",
        amount: null,
        txHash: "0xtx333aaa...",
      },
    ],
  },
];

/** Converts a scenario name into a filesystem-safe filename (without extension). */
function scenarioFileSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

/**
 * Records and loads demo scenarios as JSON files on disk, in addition to
 * the hardcoded SCENARIOS registry above.
 */
export class DemoRecorder {
  private readonly storagePath: string;

  constructor(storagePath: string = "./demo-recordings") {
    this.storagePath = storagePath;
  }

  /** Saves `events` as a named scenario: `{name, duration, events, timestamp}`. */
  async recordScenario(name: string, events: DemoEvent[]): Promise<void> {
    await mkdir(this.storagePath, { recursive: true });

    const duration = events.reduce((max, event) => Math.max(max, event.time), 0);
    const scenario: DemoScenario = { name, duration, events, timestamp: Date.now() };

    const file = path.join(this.storagePath, `${scenarioFileSlug(name)}.json`);
    await writeFile(file, JSON.stringify(scenario, null, 2), "utf-8");
  }

  /**
   * Loads a scenario by name: checks the hardcoded SCENARIOS first, then
   * falls back to a recorded JSON file in `storagePath`.
   */
  async loadScenario(name: string): Promise<DemoScenario> {
    const builtin = SCENARIOS.find((scenario) => scenario.name === name);
    if (builtin) return builtin;

    const file = path.join(this.storagePath, `${scenarioFileSlug(name)}.json`);
    const raw = await readFile(file, "utf-8");
    return JSON.parse(raw) as DemoScenario;
  }

  /** Lists all available scenario names: hardcoded SCENARIOS plus any recorded on disk. */
  listScenarios(): string[] {
    const names = new Set(SCENARIOS.map((scenario) => scenario.name));

    let recorded: string[];
    try {
      recorded = readdirSync(this.storagePath)
        .filter((file) => file.endsWith(".json"))
        .map((file) => file.slice(0, -".json".length));
    } catch {
      recorded = [];
    }

    for (const name of recorded) names.add(name);
    return [...names];
  }
}
