import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircleIcon, LockClosedIcon, ShieldCheckIcon, SignalIcon } from "@heroicons/react/24/solid";
import type { TwakState } from "../types";
import { TxLink } from "./TxLink";

const STEPS = [
  { label: "Trust Wallet", sub: "Core", icon: ShieldCheckIcon },
  { label: "Local", sub: "Signature", icon: LockClosedIcon },
  { label: "Verification", sub: "(EIP-712)", icon: CheckCircleIcon },
  { label: "Broadcast", sub: "to BSC", icon: SignalIcon },
];

const STEP_DURATION_MS = 800;

function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** Animated vertical TWAK signing flow: Trust Wallet -> Signature -> Verification -> Broadcast. */
export function TWAKFlow({ twak }: { twak: TwakState }) {
  const [step, setStep] = useState(-1);

  useEffect(() => {
    if (!twak.active) {
      setStep(-1);
      return;
    }
    setStep(0);
    const timers = STEPS.slice(1).map((_, i) =>
      setTimeout(() => setStep(i + 1), STEP_DURATION_MS * (i + 1)),
    );
    return () => timers.forEach(clearTimeout);
  }, [twak.active]);

  if (!twak.active) return null;

  const done = step >= STEPS.length - 1;

  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900 p-4">
      <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.3em] text-slate-400">TWAK Local Signing</h2>
      <div className="flex flex-col items-stretch">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const active = i === step;
          const passed = i < step || done;
          return (
            <div key={s.label} className="flex flex-col items-center">
              <motion.div
                animate={
                  active
                    ? { boxShadow: ["0 0 0px rgba(168,85,247,0)", "0 0 18px rgba(168,85,247,0.7)", "0 0 0px rgba(168,85,247,0)"] }
                    : passed
                      ? { boxShadow: "0 0 14px rgba(16,185,129,0.5)" }
                      : {}
                }
                transition={{ duration: 0.8, repeat: active ? Infinity : 0 }}
                className={`flex w-44 items-center gap-2 rounded-lg border px-3 py-2 ${
                  passed
                    ? "border-emerald-400 bg-emerald-500/10 text-emerald-300"
                    : active
                      ? "border-purple-400 bg-purple-500/10 text-purple-300"
                      : "border-slate-700 bg-slate-800/40 text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <div className="text-xs leading-tight">
                  <div className="font-bold">{s.label}</div>
                  <div className="text-[10px] opacity-70">{s.sub}</div>
                </div>
              </motion.div>
              {i < STEPS.length - 1 && (
                <div className={`my-1 h-4 w-px ${passed ? "bg-emerald-400" : "bg-slate-600"} animate-pulse`} />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 space-y-1 text-xs text-slate-400">
        <div>
          Wallet: <span className="font-mono text-cyan-400">{shortAddress(twak.walletAddress)}</span>
        </div>
        {twak.txHash && (
          <div>
            Tx: <TxLink hash={twak.txHash} />
          </div>
        )}
      </div>
    </section>
  );
}
