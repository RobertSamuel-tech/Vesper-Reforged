import { motion } from "framer-motion";
import type { PipelineState, RiskStatus, TwakState, X402Receipt } from "../types";
import type { DemoScenario } from "../scenarios";
import { SponsorBadges } from "./SponsorBadges";

interface StatusBarProps {
  mode: "live" | "demo";
  shadowMode: boolean;
  risk: RiskStatus | null;
  capitalUsd: number;
  openPositions: number;
  fundingSignalsToday: number;
  pipeline: PipelineState;
  twak: TwakState;
  x402: X402Receipt;
  scenarios: DemoScenario[];
  selectedScenarioId: string;
  onScenarioChange: (id: string) => void;
  judgeDemoActive: boolean;
  onStartJudgeDemo: () => void;
  onStopJudgeDemo: () => void;
  highlightMetrics: boolean;
}

/** Top header: title, mode badge, and the row of headline metric cards. */
export function StatusBar({
  mode,
  shadowMode,
  risk,
  capitalUsd,
  openPositions,
  fundingSignalsToday,
  pipeline,
  twak,
  x402,
  scenarios,
  selectedScenarioId,
  onScenarioChange,
  judgeDemoActive,
  onStartJudgeDemo,
  onStopJudgeDemo,
  highlightMetrics,
}: StatusBarProps) {
  const cards = [
    { label: "Capital", value: `$${capitalUsd.toFixed(2)}`, accent: "from-emerald-500/20 to-emerald-900/5 border-emerald-500/30" },
    { label: "Drawdown", value: `${(risk?.currentDrawdown ?? 0).toFixed(2)}%`, accent: "from-blue-500/20 to-blue-900/5 border-blue-500/30" },
    {
      label: "Daily Trades",
      value: `${risk?.dailyTrades ?? 0}/5`,
      accent: "from-purple-500/20 to-purple-900/5 border-purple-500/30",
      highlight: highlightMetrics,
    },
    { label: "Open Positions", value: `${openPositions}`, accent: "from-orange-500/20 to-orange-900/5 border-orange-500/30" },
    { label: "Funding Signals Today", value: `${fundingSignalsToday}`, accent: "from-cyan-500/20 to-cyan-900/5 border-cyan-500/30" },
    {
      label: "Risk Status",
      value: risk?.halted ? "HALTED" : "ACTIVE",
      accent: risk?.halted
        ? "from-red-500/20 to-red-900/5 border-red-500/30"
        : "from-emerald-500/20 to-emerald-900/5 border-emerald-500/30",
    },
  ];

  return (
    <header className="relative shrink-0 overflow-hidden border-b border-slate-700 px-6 py-4">
      {shadowMode && (
        <div className="relative -mx-6 -mt-4 mb-4 border-b border-orange-400/40 bg-orange-500/20 px-6 py-2 text-center text-xs font-bold uppercase tracking-[0.3em] text-orange-300">
          ⚠ Shadow Mode Active — full pipeline running, no transactions are broadcast
        </div>
      )}
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-wide text-white">
            VESPER <span className="text-emerald-400">Autonomous Agent</span>
          </h1>
        </div>
        <div className="flex max-w-full flex-wrap items-center justify-end gap-3">
          <SponsorBadges pipeline={pipeline} twak={twak} x402={x402} />
          <button
            onClick={judgeDemoActive ? onStopJudgeDemo : onStartJudgeDemo}
            className={`min-h-[44px] rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-widest transition-colors ${
              judgeDemoActive
                ? "border-red-400 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                : "border-emerald-400 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
            }`}
          >
            {judgeDemoActive ? "■ Stop" : "⚡ Autonomous Trade"}
          </button>
          {mode === "demo" && !judgeDemoActive && (
            <select
              value={selectedScenarioId}
              onChange={(e) => onScenarioChange(e.target.value)}
              className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[10px] uppercase tracking-widest text-slate-300"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <span className="text-xs uppercase tracking-[0.3em] text-slate-400">
            DD: <span className={(risk?.currentDrawdown ?? 0) >= 10 ? "text-amber-400" : "text-emerald-400"}>{(risk?.currentDrawdown ?? 0).toFixed(1)}%</span>
          </span>
          {(shadowMode || mode === "live") && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold tracking-widest ${
                shadowMode ? "border-orange-400 text-orange-400" : "border-emerald-400 text-emerald-400"
              }`}
            >
              {shadowMode ? "SHADOW" : "LIVE"}
            </span>
          )}
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-lg border bg-slate-900 bg-gradient-to-br p-3 ${card.accent} ${card.highlight ? "narrative-highlight" : ""}`}
          >
            <div className="text-[10px] uppercase tracking-widest text-slate-500">{card.label}</div>
            <div className="mt-1 text-lg font-bold text-white">{card.value}</div>
          </motion.div>
        ))}
      </div>
    </header>
  );
}
