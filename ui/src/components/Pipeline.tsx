import { motion } from "framer-motion";
import {
  ArrowsRightLeftIcon,
  CheckCircleIcon,
  CpuChipIcon,
  CurrencyDollarIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/solid";
import type { PipelineStage, PipelineState } from "../types";

const STAGES: Array<{ id: PipelineStage; label: string; icon: typeof CpuChipIcon }> = [
  { id: "mcp", label: "MCP", icon: CpuChipIcon },
  { id: "scanner", label: "Funding Scanner", icon: MagnifyingGlassIcon },
  { id: "x402", label: "x402 Payment", icon: CurrencyDollarIcon },
  { id: "twak", label: "TWAK Signing", icon: KeyIcon },
  { id: "execution", label: "Execution", icon: ArrowsRightLeftIcon },
  { id: "risk", label: "Risk Engine", icon: ShieldCheckIcon },
];

/** Right column: animated vertical pipeline with the active stage glowing. */
export function Pipeline({ pipeline, highlight }: { pipeline: PipelineState; highlight?: boolean }) {
  return (
    <section
      className={`flex h-full min-h-0 flex-col rounded-xl border border-slate-700 bg-slate-900 p-4 ${highlight ? "narrative-highlight" : ""}`}
    >
      <h2 className="mb-3 shrink-0 text-sm font-bold uppercase tracking-[0.2em] text-slate-400">Agent Pipeline</h2>
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-y-auto">
        {STAGES.map((stage) => {
          const isActive = pipeline.active === stage.id;
          const isDone = pipeline.completed.includes(stage.id);
          const Icon = stage.icon;
          return (
            <motion.div
              key={stage.id}
              animate={
                isActive
                  ? {
                      boxShadow: [
                        "0 0 0px rgba(16,185,129,0)",
                        "0 0 16px rgba(16,185,129,0.55)",
                        "0 0 0px rgba(16,185,129,0)",
                      ],
                    }
                  : {}
              }
              transition={{ duration: 1.4, repeat: isActive ? Infinity : 0 }}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                isActive
                  ? "border-emerald-400 bg-emerald-500/10 text-emerald-300"
                  : isDone
                    ? "border-slate-700 bg-slate-800/40 text-slate-400"
                    : "border-slate-800 text-slate-600"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{stage.label}</span>
              {isDone && <CheckCircleIcon className="h-4 w-4 text-emerald-400" />}
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
