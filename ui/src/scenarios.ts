/**
 * scenarios.ts
 *
 * UI-side copy of the five pre-built demo scenarios from
 * agent/src/demo/recorder.ts SCENARIOS. Used by replay.ts to drive the
 * dashboard's normal widgets (event stream, pipeline, TWAK/x402 cards,
 * trade card, risk panel, timeline) progressively from real scenario data —
 * no values here are invented.
 */

export type DemoEventType = "signal" | "payment" | "signing" | "tx" | "pnl" | "halt";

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

export interface DemoScenario {
  id: string;
  name: string;
  duration: number;
  events: DemoEvent[];
}

export const SCENARIOS: DemoScenario[] = [
  {
    id: "A",
    name: "A: CAKE Funding Flip +2.8%",
    duration: 120,
    events: [
      { time: 0, type: "signal", title: "Funding Flip Detected", detail: "CAKE: +0.8% → -0.2% (4h change)", percent: 67, txHash: null },
      { time: 15, type: "payment", title: "x402 Payment", detail: "CMC Funding Rate Data", amount: "$0.003", txHash: "0xabc123def456789012345678901234567890abcd" },
      { time: 30, type: "signing", title: "TWAK Local Signing", detail: "Trust Wallet Core — Keys never leave device", amount: null, txHash: null },
      { time: 45, type: "tx", title: "Autonomous Execution", detail: "USDT → CAKE | Slippage: 0.3% | Size: 10%", amount: null, txHash: "0xdef2345678901234567890123456789012345678" },
      { time: 90, type: "pnl", title: "Take Profit Hit", detail: "+2.8% in 45 minutes | $2.80 profit", percent: 2.8, txHash: "0xghi3456789012345678901234567890123456789" },
    ],
  },
  {
    id: "B",
    name: "B: x402 Payment Failure",
    duration: 30,
    events: [
      { time: 0, type: "signal", title: "Funding Flip Detected", detail: "BNB: +1.2% → -0.5%", percent: 72, txHash: null },
      { time: 10, type: "payment", title: "x402 Payment Failed", detail: "Insufficient x402 balance. Signal aborted.", amount: null, txHash: null },
      { time: 15, type: "halt", title: "Signal Aborted", detail: "No data = no trade. Capital preserved.", percent: null, txHash: null },
    ],
  },
  {
    id: "C",
    name: "C: Risk Engine Halt at 15% DD",
    duration: 60,
    events: [
      { time: 0, type: "signal", title: "Funding Flip Detected", detail: "ETH: +0.6% → -0.3%", percent: 55, txHash: null },
      { time: 15, type: "tx", title: "Position Opened", detail: "USDT → ETH | Size: 10% | Entry: $3,200", amount: null, txHash: "0x123abc..." },
      { time: 30, type: "pnl", title: "Stop Loss Hit", detail: "-3.0% | $30 loss", percent: -3.0, txHash: "0x456def..." },
      { time: 45, type: "signal", title: "Funding Flip Detected", detail: "CAKE: +0.9% → -0.4%", percent: 70, txHash: null },
      { time: 50, type: "halt", title: "ENGINE HALTED", detail: "Drawdown: 15.2% | Daily loss: 5.1% | Trading stopped.", percent: null, txHash: null },
    ],
  },
  {
    id: "D",
    name: "D: TWAK Signing Animation",
    duration: 45,
    events: [
      { time: 0, type: "signal", title: "Funding Flip Detected", detail: "LINK: +0.7% → -0.1%", percent: 60, txHash: null },
      { time: 10, type: "payment", title: "x402 Payment", detail: "CMC Data | $0.003", amount: "$0.003", txHash: "0xpay111..." },
      { time: 15, type: "signing", title: "TWAK Local Signing", detail: "Deriving wallet from mnemonic...", amount: null, txHash: null },
      { time: 20, type: "signing", title: "TWAK Local Signing", detail: "Signing with Trust Wallet Core...", amount: null, txHash: null },
      { time: 25, type: "signing", title: "TWAK Local Signing", detail: "✅ Signature verified. Broadcasting...", amount: null, txHash: null },
      { time: 30, type: "tx", title: "Autonomous Execution", detail: "USDT → LINK | Tx confirmed in 3.2s", amount: null, txHash: "0xtx222..." },
    ],
  },
  {
    id: "E",
    name: "E: BscScan Verification",
    duration: 30,
    events: [
      { time: 0, type: "tx", title: "Trade Executed", detail: "AVAX: Entry $28.50 | Size 10% | SL $27.65 | TP $29.64", amount: null, txHash: "0xtx333aaa..." },
      { time: 10, type: "pnl", title: "Position Closed", detail: "+4.0% in 2 hours | $40 profit", percent: 4.0, txHash: "0xtx444bbb..." },
      { time: 20, type: "signal", title: "Audit Trail", detail: "BscScan: 0xtx333aaa... → 0xtx444bbb... | Fully on-chain. Fully verifiable.", amount: null, txHash: "0xtx333aaa..." },
    ],
  },
];
