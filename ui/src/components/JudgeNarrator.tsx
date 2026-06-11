import { AnimatePresence, motion } from "framer-motion";
import type { NarratorEventType, NarrativeScene } from "../judgeNarrative";
import { NARRATIVE_SCENES, NARRATIVE_TOTAL_DURATION } from "../judgeNarrative";
import type { NarratorState } from "../narrativeEngine";

const TYPE_STYLES: Record<NarratorEventType, string> = {
  info: "border-cyan-400/60 text-cyan-300",
  warning: "border-amber-400/60 text-amber-300",
  success: "border-emerald-400/60 text-emerald-300",
  critical: "border-red-400/60 text-red-300",
};

interface JudgeNarratorProps {
  scene: NarrativeScene;
  state: NarratorState;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onReplay: () => void;
}

/**
 * Narrator bar for the Judge Demo: shows the current scene's title/detail,
 * an overall progress bar, and playback controls. The dashboard underneath
 * stays fully visible — this is just another status strip.
 */
export function JudgeNarrator({ scene, state, onPause, onResume, onSkip, onReplay }: JudgeNarratorProps) {
  const elapsedSec = state.elapsedMs / 1000;
  const progress = Math.min(100, (elapsedSec / NARRATIVE_TOTAL_DURATION) * 100);
  const typeClass = TYPE_STYLES[scene.narratorEvent.type];

  return (
    <div className={`shrink-0 rounded-xl border bg-slate-900/95 p-3 text-sm shadow-[0_0_24px_rgba(52,211,153,0.15)] ${typeClass}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-slate-500">
            <span>
              Scene {scene.id}/{NARRATIVE_SCENES.length}: {scene.name}
            </span>
            <span className="text-slate-600">
              {Math.floor(elapsedSec)}s / {NARRATIVE_TOTAL_DURATION}s
            </span>
          </div>
          <AnimatePresence mode="wait">
            <motion.div
              key={scene.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="mt-1 truncate"
            >
              <span className="font-bold text-white">{scene.narratorEvent.title}</span>
              <span className="ml-2 truncate text-slate-300">{scene.narratorEvent.detail}</span>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {state.isComplete ? (
            <button
              onClick={onReplay}
              className="min-h-[44px] min-w-[44px] rounded-full border border-emerald-400 bg-emerald-500/10 px-4 text-xs font-bold uppercase tracking-widest text-emerald-300 transition-colors hover:bg-emerald-500/20"
            >
              ▶ Replay
            </button>
          ) : (
            <>
              <button
                onClick={state.isPlaying ? onPause : onResume}
                className="min-h-[44px] min-w-[44px] rounded-full border border-slate-600 bg-slate-800 px-4 text-xs font-bold uppercase tracking-widest text-slate-200 transition-colors hover:bg-slate-700"
              >
                {state.isPlaying ? "⏸ Pause" : "▶ Resume"}
              </button>
              <button
                onClick={onSkip}
                className="min-h-[44px] min-w-[44px] rounded-full border border-slate-600 bg-slate-800 px-4 text-xs font-bold uppercase tracking-widest text-slate-200 transition-colors hover:bg-slate-700"
              >
                ⏭ Skip
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
        <motion.div
          animate={{ width: `${progress}%` }}
          transition={{ ease: "linear", duration: 0.1 }}
          className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
        />
      </div>
    </div>
  );
}
