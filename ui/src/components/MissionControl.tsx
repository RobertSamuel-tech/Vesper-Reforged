import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { TradeCard, TradeStatus } from "../types";
import { TxLink } from "./TxLink";

const STATUS_STYLES: Record<TradeStatus, { label: string; classes: string; emoji: string }> = {
  OPEN: { label: "OPEN", classes: "border-amber-400 text-amber-300 bg-amber-500/10", emoji: "🟡" },
  TAKE_PROFIT: { label: "TAKE PROFIT HIT", classes: "border-emerald-400 text-emerald-300 bg-emerald-500/10", emoji: "🟢" },
  STOP_LOSS: { label: "STOP LOSS HIT", classes: "border-red-400 text-red-300 bg-red-500/10", emoji: "🔴" },
  TIMEOUT: { label: "TIMEOUT", classes: "border-orange-400 text-orange-300 bg-orange-500/10", emoji: "🟠" },
};

function formatDuration(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  if (mins < 60) return `${mins} minutes`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

/** Animates a numeric value from 0 to its target over ~1 second. */
function useCountUp(target: number, durationMs = 1000): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let raf: number;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return value;
}

/** Center panel hero card: always shows the latest (open or closed) autonomous trade. */
export function MissionControl({ trade, highlight }: { trade: TradeCard | null; highlight?: boolean }) {
  const pnl = useCountUp(trade?.pnlPercent ?? 0);

  if (!trade) {
    return (
      <section className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-4 text-center">
        <span className="relative flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-amber-500" />
        </span>
        <p className="text-sm font-bold uppercase tracking-[0.3em] text-amber-300">Awaiting First Signal</p>
      </section>
    );
  }

  const status = STATUS_STYLES[trade.status];
  const range = trade.takeProfit - trade.stopLoss;
  const pricePct = (value: number) => Math.min(100, Math.max(0, ((value - trade.stopLoss) / range) * 100));
  const tpProgress = Math.min(100, Math.max(0, ((trade.currentPrice - trade.entryPrice) / (trade.takeProfit - trade.entryPrice)) * 100));
  const positive = pnl >= 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex flex-col divide-y divide-slate-700 rounded-xl border border-slate-700 bg-slate-900 text-sm shadow-[0_0_24px_rgba(16,185,129,0.08)] ${highlight ? "narrative-highlight" : ""}`}
    >
      {/* Header */}
      <div className="p-4">
        <div className="text-xs uppercase tracking-[0.3em] text-slate-400">Autonomous Trade #{trade.id}</div>
        <div className="mt-1 flex items-center justify-between">
          <span className="text-2xl font-extrabold text-emerald-400">{trade.token}</span>
          <span className={`rounded-full border px-2 py-1 text-xs font-bold ${status.classes}`}>
            {status.emoji} {status.label}
          </span>
        </div>
      </div>

      {/* Entry / Current / PnL */}
      <div className="p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-slate-500">Entry</div>
            <div className="font-bold text-white">${trade.entryPrice.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-slate-500">Current</div>
            <div className="font-bold text-white">${trade.currentPrice.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-slate-500">PnL</div>
            <div className={`font-extrabold ${positive ? "text-emerald-400" : "text-red-400"}`}>
              {positive ? "+" : ""}
              {pnl.toFixed(2)}%
            </div>
          </div>
        </div>
        <div className="relative mt-3 h-2 rounded-full bg-gradient-to-r from-red-500/40 via-white/10 to-emerald-500/40">
          <motion.div
            animate={{ left: `${pricePct(trade.entryPrice)}%` }}
            className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-white/70"
          />
          <motion.div
            animate={{ left: `${pricePct(trade.currentPrice)}%` }}
            transition={{ type: "spring", stiffness: 90, damping: 14 }}
            className={`absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full ${positive ? "bg-emerald-400" : "bg-red-400"}`}
          />
        </div>
      </div>

      {/* Size / SL-TP */}
      <div className="p-4">
        <div className="flex items-center justify-between text-slate-300">
          <span>
            SIZE: <span className="font-bold text-white">{trade.sizePercent}%</span> (${trade.sizeUsd.toFixed(0)})
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
          <span>
            SL: <span className="text-red-400">${trade.stopLoss.toFixed(2)}</span>
          </span>
          <span>
            TP: <span className="text-emerald-400">${trade.takeProfit.toFixed(2)}</span>
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
          <motion.div
            animate={{ width: `${Math.min(100, Math.max(0, tpProgress))}%` }}
            transition={{ type: "spring", stiffness: 80, damping: 16 }}
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
          />
        </div>
        <div className="mt-1 text-right text-[10px] uppercase tracking-widest text-slate-500">
          {Math.max(0, Math.min(100, tpProgress)).toFixed(0)}% to TP
        </div>
      </div>

      {/* Duration / Tx */}
      <div className="p-4">
        <div className="text-slate-300">
          DURATION:{" "}
          <span className="font-bold text-white">
            {formatDuration((trade.closeTime ?? Date.now()) - trade.openTime)}
          </span>
        </div>
        {trade.txHash && (
          <div className="mt-1 text-xs text-slate-400">
            TX: <TxLink hash={trade.txHash} />
          </div>
        )}
      </div>

      {/* Checklist */}
      <div className="space-y-1 p-4 text-xs text-slate-300">
        <div>✅ TWAK LOCAL SIGNING</div>
        <div>✅ x402 DATA PAID</div>
        <div>✅ AUTONOMOUS EXECUTION</div>
      </div>
    </motion.section>
  );
}
