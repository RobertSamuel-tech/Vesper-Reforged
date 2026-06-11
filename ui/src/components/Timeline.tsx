import { useState } from "react";
import { motion } from "framer-motion";
import type { EventType, PipelineState, PipelineStage, TimelineMarker, TradeCard } from "../types";
import { TxLink } from "./TxLink";

const HOURS = 8;
/** The most recent hour gets its own expanded section so dense activity near "now" doesn't collapse. */
const ZOOM_HOURS = 1;
/** Width (%) given to the zoomed final-hour section when it's active. */
const ZOOM_WIDTH_ACTIVE = 55;
/** Width (%) the final hour gets when the zoom isn't needed (proportional to its real share of 8h). */
const ZOOM_WIDTH_INACTIVE = (ZOOM_HOURS / HOURS) * 100;

const ROW_HEIGHT = 70;
const TRACK_HEIGHT = ROW_HEIGHT * 3;

const LIFECYCLE_STAGES = ["Funding Scan", "x402 Purchase", "TWAK Sign", "Execute", "Monitor", "TP/SL"] as const;

const PIPELINE_TO_STAGE: Partial<Record<PipelineStage, number>> = {
  scanner: 0,
  x402: 1,
  twak: 2,
  execution: 3,
};

/** Index into LIFECYCLE_STAGES for the agent's current step, or -1 if nothing has started. */
function currentStageIndex(pipeline: PipelineState, trade: TradeCard | null): number {
  if (trade) return trade.status === "OPEN" ? 4 : 5;
  if (pipeline.active) {
    const stage = PIPELINE_TO_STAGE[pipeline.active];
    if (stage !== undefined) return stage;
  }
  for (let i = pipeline.completed.length - 1; i >= 0; i--) {
    const stage = PIPELINE_TO_STAGE[pipeline.completed[i]!];
    if (stage !== undefined) return stage;
  }
  return -1;
}

interface MarkerVisual {
  shape: "diamond" | "circle" | "hex" | "pulse";
  color: string;
  ring: string;
  icon: string;
  label: string;
}

function visualFor(marker: TimelineMarker): MarkerVisual {
  switch (marker.type) {
    case "signal":
      return { shape: "pulse", color: "bg-amber-400", ring: "ring-amber-400/40", icon: "⚡", label: marker.token ?? "Signal" };
    case "payment":
      return { shape: "hex", color: "bg-purple-400", ring: "ring-purple-400/40", icon: "💳", label: "x402" };
    case "signing":
      return { shape: "hex", color: "bg-emerald-400", ring: "ring-emerald-400/40", icon: "🔐", label: "TWAK" };
    case "pnl": {
      const profit = (marker.pnlPercent ?? 0) >= 0;
      return {
        shape: "circle",
        color: profit ? "bg-emerald-400" : "bg-red-400",
        ring: profit ? "ring-emerald-400/40" : "ring-red-400/40",
        icon: profit ? "📈" : "📉",
        label: marker.pnlPercent != null ? `${marker.pnlPercent > 0 ? "+" : ""}${marker.pnlPercent}%` : "PnL",
      };
    }
    case "halt":
      return { shape: "circle", color: "bg-red-500", ring: "ring-red-500/40", icon: "🛑", label: "Halt" };
    case "tx":
    default:
      return { shape: "circle", color: "bg-blue-400", ring: "ring-blue-400/40", icon: "↗", label: marker.token ?? "Trade" };
  }
}

/** Which row (0=Funding, 1=Signals, 2=Trades/PnL) an event type belongs on. */
const ROW_FOR_TYPE: Record<EventType, 0 | 1 | 2> = {
  payment: 0,
  signing: 0,
  signal: 1,
  tx: 2,
  pnl: 2,
  halt: 2,
};

const ROW_LABELS = ["FUNDING", "SIGNALS", "TRADES / PNL"];

/**
 * Maps `hoursAgo` to a horizontal % position. The final `ZOOM_HOURS` get an
 * expanded share of the track (`zoomWidth`) so a burst of recent events can
 * spread out instead of collapsing into a single point at "now".
 */
function positionFor(hoursAgo: number, zoomWidth: number): number {
  if (hoursAgo <= ZOOM_HOURS) {
    const frac = (ZOOM_HOURS - hoursAgo) / ZOOM_HOURS;
    return 100 - zoomWidth + frac * zoomWidth;
  }
  const clamped = Math.min(hoursAgo, HOURS);
  return ((HOURS - clamped) / (HOURS - ZOOM_HOURS)) * (100 - zoomWidth);
}

/**
 * Positions event markers left-to-right. Markers older than `ZOOM_HOURS` use
 * `positionFor` (proportional to real elapsed time). Markers within the
 * zoomed final hour are spaced *evenly* by rank instead of by raw timestamp —
 * real-world events often land within seconds of each other, and a literal
 * time-proportional layout would still collapse them to a single point.
 */
function layoutPositions(markers: TimelineMarker[], zoomWidth: number): number[] {
  const positions = new Array<number>(markers.length);
  const zoomIdx: number[] = [];
  markers.forEach((m, i) => {
    if (m.hoursAgo <= ZOOM_HOURS) {
      zoomIdx.push(i);
    } else {
      const clamped = Math.min(m.hoursAgo, HOURS);
      positions[i] = ((HOURS - clamped) / (HOURS - ZOOM_HOURS)) * (100 - zoomWidth);
    }
  });
  if (zoomIdx.length > 0) {
    const sorted = [...zoomIdx].sort((a, b) => markers[b]!.hoursAgo - markers[a]!.hoursAgo);
    sorted.forEach((i, rank) => {
      const frac = sorted.length > 1 ? rank / (sorted.length - 1) : 1;
      positions[i] = 100 - zoomWidth + frac * zoomWidth;
    });
  }
  return positions;
}

interface RowPlacement {
  subrow: number;
  showLabel: boolean;
}

/** Greedily places same-row markers into up to 2 vertical sub-lanes, hiding labels only when both lanes collide. */
function layoutRow(order: number[], positions: number[], minGapPct = 10): Map<number, RowPlacement> {
  const lastPos = [-Infinity, -Infinity];
  const result = new Map<number, RowPlacement>();
  for (const idx of order) {
    const pos = positions[idx]!;
    let placed = false;
    for (let lane = 0; lane < 2; lane++) {
      if (pos - lastPos[lane]! >= minGapPct) {
        lastPos[lane] = pos;
        result.set(idx, { subrow: lane, showLabel: true });
        placed = true;
        break;
      }
    }
    if (!placed) {
      result.set(idx, { subrow: 0, showLabel: false });
    }
  }
  return result;
}

interface TimelineProps {
  markers: TimelineMarker[];
  pipeline: PipelineState;
  trade: TradeCard | null;
  highlight?: boolean;
}

/** Bottom panel: mission-control style 8-hour event timeline (Funding / Signals / Trades rows), with a live lifecycle strip and summary stats. */
export function Timeline({ markers, pipeline, trade, highlight }: TimelineProps) {
  const [hovered, setHovered] = useState<number | null>(null);

  const stageIdx = currentStageIndex(pipeline, trade);

  const zoomActive = markers.filter((m) => m.hoursAgo <= ZOOM_HOURS).length >= 2;
  const zoomWidth = zoomActive ? ZOOM_WIDTH_ACTIVE : ZOOM_WIDTH_INACTIVE;

  const positions = layoutPositions(markers, zoomWidth);
  const positioned = markers.map((marker, i) => ({
    marker,
    pos: positions[i]!,
    visual: visualFor(marker),
    row: ROW_FOR_TYPE[marker.type],
  }));

  const placements = new Map<number, RowPlacement>();
  for (let row = 0; row < 3; row++) {
    const indices = positioned.map((_, i) => i).filter((i) => positioned[i]!.row === row);
    const order = [...indices].sort((a, b) => positioned[a]!.pos - positioned[b]!.pos);
    for (const [idx, placement] of layoutRow(order, positioned.map((p) => p.pos))) {
      placements.set(idx, placement);
    }
  }

  const gridMarks = zoomActive ? [8, 6, 4, 2, 1, 0.5, 0] : [8, 6, 4, 2, 0];

  const signals = markers.filter((m) => m.type === "signal").length;
  const trades = markers.filter((m) => m.type === "tx").length;
  const wins = markers.filter((m) => m.type === "pnl" && (m.pnlPercent ?? 0) >= 0).length;
  const losses = markers.filter((m) => m.type === "pnl" && (m.pnlPercent ?? 0) < 0).length;
  const closedTrades = wins + losses;
  const winRate = closedTrades > 0 ? Math.round((wins / closedTrades) * 100) : null;

  return (
    <section
      className={`shrink-0 rounded-xl border border-[#334155] bg-[#1e293b] p-4 ${highlight ? "narrative-highlight" : ""}`}
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-400">Funding Rate Timeline (8H)</h2>
        <div className="flex flex-wrap items-center gap-3">
          {[
            { label: "Signals", value: signals },
            { label: "Trades", value: trades },
            { label: "Wins", value: wins },
            { label: "Win Rate", value: winRate != null ? `${winRate}%` : "—" },
          ].map((stat) => (
            <span
              key={stat.label}
              className="rounded border border-slate-600 bg-slate-900/60 px-3 py-1.5 text-[10px] uppercase tracking-widest text-slate-400"
            >
              {stat.label}: <span className="font-bold text-slate-200">{stat.value}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Lifecycle progress strip */}
      <div className="mb-3 flex items-center gap-1.5 text-[10px] uppercase tracking-widest">
        {LIFECYCLE_STAGES.map((stage, i) => {
          const done = stageIdx > i;
          const active = stageIdx === i;
          return (
            <div key={stage} className="flex flex-1 items-center gap-1.5">
              <motion.div
                animate={
                  active
                    ? { boxShadow: ["0 0 0px rgba(16,185,129,0)", "0 0 10px rgba(16,185,129,0.7)", "0 0 0px rgba(16,185,129,0)"] }
                    : {}
                }
                transition={{ duration: 1.4, repeat: active ? Infinity : 0 }}
                className={`h-1.5 flex-1 rounded-full ${
                  active ? "bg-emerald-400" : done ? "bg-emerald-700" : "bg-slate-700"
                }`}
              />
              <span className={`hidden truncate sm:inline ${active ? "font-bold text-emerald-300" : done ? "text-slate-400" : "text-slate-600"}`}>
                {stage}
              </span>
              {i < LIFECYCLE_STAGES.length - 1 && <span className="hidden text-slate-700 lg:inline">→</span>}
            </div>
          );
        })}
      </div>

      {/* Timeline track: 3 rows (Funding / Signals / Trades+PnL) */}
      <div className="relative rounded-lg border border-[#334155] bg-[#111827]" style={{ height: TRACK_HEIGHT }}>
        {/* Row bands + labels */}
        {ROW_LABELS.map((label, row) => (
          <div
            key={label}
            className={`absolute inset-x-0 ${row < 2 ? "border-b border-slate-800" : ""}`}
            style={{ top: row * ROW_HEIGHT, height: ROW_HEIGHT }}
          >
            <span className="absolute left-2 top-1.5 text-[10px] uppercase tracking-widest text-slate-600">{label}</span>
          </div>
        ))}

        {/* Hour grid */}
        {gridMarks.map((h) => (
          <div
            key={`grid-${h}`}
            className="absolute top-0 h-full w-px bg-slate-700/50"
            style={{ left: `${positionFor(h, zoomWidth)}%` }}
          />
        ))}
        {/* Funding-update reference diamonds along the top row */}
        {gridMarks.map((h) => (
          <div
            key={`fr-${h}`}
            className="absolute top-2 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-cyan-400/40"
            style={{ left: `${positionFor(h, zoomWidth)}%` }}
          />
        ))}
        {/* Zoomed-final-hour divider */}
        {zoomActive && (
          <div
            className="absolute top-0 h-full border-l border-dashed border-slate-500/50"
            style={{ left: `${positionFor(ZOOM_HOURS, zoomWidth)}%` }}
          >
            <span className="absolute -top-0 right-1 text-[9px] uppercase tracking-widest text-slate-500">last hour ↗</span>
          </div>
        )}

        {/* NOW indicator */}
        <motion.div
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 1.6, repeat: Infinity }}
          className="absolute right-0 top-0 h-full w-[2px] bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.9)]"
        />
        <span className="absolute -top-5 right-0 translate-x-1/2 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
          Now
        </span>

        {markers.length === 0 && (
          <>
            <div className="absolute inset-0 flex items-center justify-center text-xs uppercase tracking-[0.3em] text-slate-500">
              Awaiting Funding Opportunities
            </div>
            <motion.div
              animate={{ left: ["0%", "100%"] }}
              transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
              className="absolute top-0 h-full w-px bg-gradient-to-b from-transparent via-emerald-400/70 to-transparent"
            />
          </>
        )}

        {positioned.map(({ marker, pos, visual, row }, i) => {
          const placement = placements.get(i)!;
          const rowTop = row * ROW_HEIGHT;
          const markerTop = rowTop + (placement.subrow === 0 ? ROW_HEIGHT * 0.4 : ROW_HEIGHT * 0.78);
          // Near the track edges, anchor labels/tooltips inward so they don't spill off-screen.
          const hAlign = pos < 8 ? "left" : pos > 92 ? "right" : "center";
          const hAlignClass = hAlign === "left" ? "left-0" : hAlign === "right" ? "right-0" : "left-1/2 -translate-x-1/2";

          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.04, type: "spring", stiffness: 260, damping: 20 }}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className="absolute -translate-y-1/2 cursor-pointer"
              style={{ left: `${pos}%`, top: markerTop }}
            >
              {/* Marker shape */}
              <motion.div
                animate={visual.shape === "pulse" ? { boxShadow: ["0 0 0px rgba(251,191,36,0)", "0 0 10px rgba(251,191,36,0.8)", "0 0 0px rgba(251,191,36,0)"] } : {}}
                transition={{ duration: 1.6, repeat: visual.shape === "pulse" ? Infinity : 0 }}
                className={`h-4 w-4 -translate-x-1/2 ring-2 ring-black/50 ${visual.color} ${visual.ring} ${
                  visual.shape === "diamond" || visual.shape === "pulse" ? "rotate-45" : visual.shape === "hex" ? "" : "rounded-full"
                }`}
                style={
                  visual.shape === "hex"
                    ? { clipPath: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)" }
                    : undefined
                }
              />

              {/* Event label */}
              {placement.showLabel && (
                <div className={`absolute top-[18px] whitespace-nowrap text-xs text-slate-300 sm:text-sm ${hAlignClass}`}>
                  {visual.icon} {visual.label}
                </div>
              )}

              {/* Hover card */}
              {hovered === i && (
                <div
                  className={`absolute bottom-[22px] z-20 whitespace-nowrap rounded border border-slate-600 bg-slate-950/95 px-3 py-2 text-sm text-white shadow-xl ${hAlignClass}`}
                >
                  {marker.token && <div className="font-bold text-cyan-400">{marker.token}</div>}
                  <div className="text-slate-400">{new Date(Date.now() - marker.hoursAgo * 3_600_000).toLocaleTimeString()}</div>
                  <div>
                    {visual.icon} {marker.label}
                  </div>
                  {marker.pnlPercent != null && (
                    <div className={marker.pnlPercent >= 0 ? "text-emerald-400" : "text-red-400"}>
                      {marker.pnlPercent > 0 ? "+" : ""}
                      {marker.pnlPercent}%
                    </div>
                  )}
                  {marker.txHash && (
                    <div className="mt-0.5">
                      tx: <TxLink hash={marker.txHash} />
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Axis labels */}
      <div className="relative mt-1 h-4 text-[10px] uppercase tracking-widest text-slate-500">
        {gridMarks.map((h) => (
          <span
            key={`axis-${h}`}
            className="absolute -translate-x-1/2"
            style={{ left: `${positionFor(h, zoomWidth)}%` }}
          >
            {h === 0 ? "now" : `-${h}h`}
          </span>
        ))}
      </div>
    </section>
  );
}
