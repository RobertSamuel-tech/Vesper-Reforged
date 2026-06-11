import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  BoltIcon,
  CreditCardIcon,
  ExclamationTriangleIcon,
  ArrowRightIcon,
  KeyIcon,
} from "@heroicons/react/24/solid";
import type { AgentEvent, EventType } from "../types";
import { TxLink } from "./TxLink";

const STYLES: Record<EventType, { icon: typeof BoltIcon; classes: string; anim: string }> = {
  signal: { icon: BoltIcon, classes: "border-yellow-500/50 bg-yellow-900/20 text-yellow-300", anim: "animate-pulse" },
  payment: { icon: CreditCardIcon, classes: "border-blue-500/50 bg-blue-900/20 text-blue-300", anim: "animate-slide-in-right" },
  signing: { icon: KeyIcon, classes: "border-purple-500/50 bg-purple-900/20 text-purple-300", anim: "animate-glow-3s" },
  tx: { icon: ArrowRightIcon, classes: "border-orange-500/50 bg-orange-900/20 text-orange-300", anim: "animate-bounce" },
  halt: { icon: ExclamationTriangleIcon, classes: "border-red-500/60 bg-red-900/40 text-red-300", anim: "animate-flash-slow" },
  pnl: { icon: ArrowTrendingUpIcon, classes: "border-emerald-500/50 bg-emerald-900/20 text-emerald-300", anim: "" },
};

function styleFor(event: AgentEvent): { icon: typeof BoltIcon; classes: string; anim: string } {
  if (event.type === "pnl" && (event.percent ?? 0) < 0) {
    return { icon: ArrowTrendingDownIcon, classes: "border-red-500/50 bg-red-900/20 text-red-300", anim: "animate-shake" };
  }
  return STYLES[event.type];
}

/** Scrollable, color-coded, newest-first stream of agent events. */
export function EventStream({ events, highlight }: { events: AgentEvent[]; highlight?: boolean }) {
  return (
    <section
      className={`flex h-full flex-col rounded-xl border border-slate-700 bg-slate-900 p-4 ${highlight ? "narrative-highlight" : ""}`}
    >
      <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.2em] text-slate-400">Agent Event Stream</h2>
      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        <AnimatePresence initial={false}>
          {events.map((event, i) => {
            const style = styleFor(event);
            const Icon = style.icon;
            return (
              <motion.div
                key={event.id}
                layout
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0, scale: i === 0 ? [1, 1.015, 1] : 1 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.35 }}
                className={`rounded-lg border p-3 ${style.classes} ${i === 0 ? style.anim : ""}`}
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-slate-500">
                  <span>{new Date(event.time).toLocaleTimeString()}</span>
                  {event.amount && <span className="font-bold text-slate-300">{event.amount} paid</span>}
                </div>
                <div className="mt-1 flex items-center gap-2 font-semibold text-white">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{event.title}</span>
                  {event.percent != null && (
                    <span className={event.percent >= 0 ? "text-emerald-400" : "text-red-400"}>
                      {event.percent > 0 ? "+" : ""}
                      {event.percent}%
                    </span>
                  )}
                </div>
                <div className="mt-1 text-sm text-slate-400">{event.detail}</div>
                {event.txHash && (
                  <div className="mt-1 text-xs">
                    tx: <TxLink hash={event.txHash} />
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {events.length === 0 && <div className="py-8 text-center text-sm text-slate-500">No events yet</div>}
      </div>
    </section>
  );
}
