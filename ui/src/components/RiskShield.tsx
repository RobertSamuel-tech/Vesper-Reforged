import { useState } from "react";
import type { RiskStatus } from "../types";

function ddBarColor(dd: number, halted: boolean): string {
  if (halted) return "bg-red-500";
  if (dd >= 10) return "bg-amber-400";
  return "bg-emerald-400";
}

/** Small "Survival Engine" card: live risk parameters + emergency halt button. */
export function RiskShield({ risk, highlight }: { risk: RiskStatus; highlight?: boolean }) {
  const [halting, setHalting] = useState(false);
  const ddPct = Math.min(100, (risk.currentDrawdown / risk.maxDrawdown) * 100);

  const handleHalt = async () => {
    setHalting(true);
    try {
      await fetch("/api/halt", { method: "POST" });
    } catch {
      // offline/demo mode — no backend to call
    } finally {
      setHalting(false);
    }
  };

  return (
    <section
      className={`shrink-0 rounded-xl border bg-slate-900 p-4 text-xs [@media(max-height:800px)]:p-2.5 [@media(max-height:800px)]:text-[11px] ${
        risk.currentDrawdown > 10 ? "border-amber-500/60 animate-pulse" : "border-slate-700"
      } ${highlight ? "narrative-highlight" : ""}`}
    >
      <h2 className="mb-2 text-xs font-bold uppercase tracking-[0.3em] text-slate-400 [@media(max-height:800px)]:mb-1 [@media(max-height:800px)]:text-[10px]">🛡️ Survival Engine</h2>
      <dl className="space-y-1 text-slate-300 [@media(max-height:800px)]:space-y-0.5">
        <div className="flex justify-between">
          <dt>Max Drawdown</dt>
          <dd className="font-bold text-white">{risk.maxDrawdown}%</dd>
        </div>
        <div className="flex justify-between">
          <dt>Current DD</dt>
          <dd className={`font-bold ${risk.halted ? "text-red-400" : risk.currentDrawdown >= 10 ? "text-amber-400" : "text-emerald-400"}`}>
            {risk.currentDrawdown.toFixed(1)}% {risk.halted ? "🔴" : risk.currentDrawdown >= 10 ? "🟡" : "🟢"}
          </dd>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div className={`h-full rounded-full ${ddBarColor(risk.currentDrawdown, risk.halted)}`} style={{ width: `${ddPct}%` }} />
        </div>
        <div className="flex justify-between">
          <dt>Daily Trades</dt>
          <dd className="font-bold text-white">{risk.dailyTrades}/5</dd>
        </div>
        <div className="flex justify-between">
          <dt>Position Size</dt>
          <dd className="font-bold text-white">{risk.positionSizePercent}% (fixed)</dd>
        </div>
        <div className="flex justify-between">
          <dt>Stop Loss</dt>
          <dd className="font-bold text-white">{risk.stopLossPercent}%</dd>
        </div>
        <div className="flex justify-between">
          <dt>Take Profit</dt>
          <dd className="font-bold text-white">{risk.takeProfitPercent}%</dd>
        </div>
      </dl>
      <div className="mt-3 flex items-center justify-between border-t border-slate-700 pt-2 [@media(max-height:800px)]:mt-1.5 [@media(max-height:800px)]:pt-1.5">
        <span className={`font-bold ${risk.halted ? "text-red-400" : "text-emerald-400"}`}>
          STATUS: {risk.halted ? "HALTED 🔴" : "SAFE 🟢"}
        </span>
      </div>
      <button
        onClick={() => void handleHalt()}
        disabled={risk.halted || halting}
        className="mt-2 w-full rounded-lg border border-red-500/60 bg-red-500/10 py-1.5 font-bold uppercase tracking-widest text-red-400 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40 [@media(max-height:800px)]:mt-1.5 [@media(max-height:800px)]:py-1"
      >
        {risk.halted ? "Engine Halted" : halting ? "Halting..." : "Halt Engine"}
      </button>
    </section>
  );
}
