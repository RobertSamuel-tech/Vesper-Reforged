import type { PipelineState, TwakState, X402Receipt } from "../types";

interface SponsorBadgesProps {
  pipeline: PipelineState;
  twak: TwakState;
  x402: X402Receipt;
}

interface Badge {
  label: string;
  active: boolean;
}

/**
 * Sponsor badge strip: MCP / x402 / TWAK / BSC. Each badge turns green only
 * when that subsystem is actually active or has completed its stage in the
 * current pipeline state — derived entirely from the polled StatusResponse
 * (real, shadow, or demo-scenario data), never hardcoded.
 */
export function SponsorBadges({ pipeline, twak, x402 }: SponsorBadgesProps) {
  const stageReached = (stage: PipelineState["active"]): boolean =>
    pipeline.active === stage || pipeline.completed.includes(stage as Exclude<typeof stage, null>);

  const badges: Badge[] = [
    { label: "MCP", active: stageReached("mcp") },
    { label: "x402", active: stageReached("x402") || x402.active },
    { label: "TWAK", active: stageReached("twak") || twak.active },
    { label: "BSC", active: stageReached("execution") },
  ];

  return (
    <div className="flex max-w-full flex-wrap items-center gap-2">
      {badges.map((badge) => (
        <span
          key={badge.label}
          className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-widest transition-colors ${
            badge.active
              ? "border-emerald-400 bg-emerald-500/10 text-emerald-300"
              : "border-slate-700 text-slate-500"
          }`}
        >
          {badge.label}
        </span>
      ))}
    </div>
  );
}
