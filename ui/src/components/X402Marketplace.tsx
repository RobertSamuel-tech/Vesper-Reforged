import { motion } from "framer-motion";
import { CheckCircleIcon, LockClosedIcon } from "@heroicons/react/24/solid";
import type { X402Receipt } from "../types";
import { TxLink } from "./TxLink";

/** x402 data marketplace receipt card, shown when an x402 payment event fires. */
export function X402Marketplace({ x402 }: { x402: X402Receipt }) {
  if (!x402.active) return null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-blue-500/40 bg-slate-900 p-4 text-sm"
    >
      <div className="flex items-center justify-center gap-2 text-center">
        <LockClosedIcon className="h-4 w-4 text-blue-400" />
        <h2 className="text-xs font-bold uppercase tracking-[0.3em] text-blue-300">
          Data Marketplace Purchase — x402 Protocol
        </h2>
      </div>
      <dl className="mt-3 space-y-1 text-slate-300">
        <div className="flex justify-between">
          <dt className="text-slate-500">Service</dt>
          <dd>{x402.service}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Provider</dt>
          <dd>{x402.provider}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Cost</dt>
          <dd className="font-extrabold text-emerald-400">{x402.costUsd} USDT</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Receipt</dt>
          <dd>
            <TxLink hash={x402.receiptHash} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Status</dt>
          <dd className="flex items-center gap-1 font-bold text-emerald-400">
            <CheckCircleIcon className="h-4 w-4" /> SETTLED
          </dd>
        </div>
      </dl>
      <a
        href={`https://bscscan.com/tx/${x402.receiptHash}`}
        target="_blank"
        rel="noreferrer"
        className="mt-3 block rounded-lg border border-cyan-500/40 py-1.5 text-center text-xs font-bold uppercase tracking-widest text-cyan-400 hover:bg-cyan-500/10"
      >
        View on BscScan
      </a>
    </motion.section>
  );
}
