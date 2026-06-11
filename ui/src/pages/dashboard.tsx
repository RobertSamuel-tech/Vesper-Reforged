import { useEffect, useState } from "react";
import { StatusBar } from "../components/StatusBar";
import { EventStream } from "../components/EventStream";
import { MissionControl } from "../components/MissionControl";
import { TWAKFlow } from "../components/TWAKFlow";
import { X402Marketplace } from "../components/X402Marketplace";
import { Pipeline } from "../components/Pipeline";
import { RiskShield } from "../components/RiskShield";
import { Timeline } from "../components/Timeline";
import { getDemoStatus } from "../mockData";
import { SCENARIOS } from "../scenarios";
import { useJudgeNarrative } from "../narrativeEngine";
import type { StatusResponse } from "../types";

const POLL_INTERVAL_MS = 5000;

/** Single-screen mission-control dashboard for the VESPER autonomous agent. */
export default function Dashboard() {
  const [liveData, setLiveData] = useState<StatusResponse>(() => getDemoStatus());
  const [selectedScenarioId, setSelectedScenarioId] = useState(SCENARIOS[0]!.id);
  const narrative = useJudgeNarrative(liveData);

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch("/api/status");
        if (!res.ok) throw new Error(`status ${res.status}`);
        const json = (await res.json()) as StatusResponse;
        if (!cancelled) setLiveData(json);
      } catch {
        if (!cancelled) setLiveData(getDemoStatus());
      }
    };

    void poll();
    const timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const judgeDemoActive = narrative.data !== null;

  const data = judgeDemoActive ? narrative.data! : liveData;
  const highlight = judgeDemoActive ? narrative.highlight : null;

  return (
    <div className="flex h-screen flex-col gap-3 overflow-hidden bg-slate-950 p-3 text-white">
      <StatusBar
        mode={data.mode}
        shadowMode={data.shadowMode}
        risk={data.risk}
        capitalUsd={data.capitalUsd}
        openPositions={data.position ? 1 : 0}
        fundingSignalsToday={data.fundingSignalsToday}
        pipeline={data.pipeline}
        twak={data.twak}
        x402={data.x402}
        scenarios={SCENARIOS}
        selectedScenarioId={selectedScenarioId}
        onScenarioChange={setSelectedScenarioId}
        judgeDemoActive={judgeDemoActive}
        onStartJudgeDemo={narrative.start}
        onStopJudgeDemo={narrative.stop}
        highlightMetrics={highlight === "metrics"}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto min-[1200px]:grid-cols-[33fr_42fr_25fr] min-[1200px]:overflow-hidden min-[1600px]:grid-cols-[35fr_40fr_25fr]">
        <div className="min-h-[280px] min-[1200px]:min-h-0">
          <EventStream events={data.events} highlight={highlight === "eventStream"} />
        </div>
        <div className="flex min-h-[280px] flex-col gap-3 overflow-y-auto pr-1 min-[1200px]:min-h-0">
          <MissionControl trade={data.trade} highlight={highlight === "tradeCard"} />
          <TWAKFlow twak={data.twak} />
          <X402Marketplace x402={data.x402} />
        </div>
        <div className="flex min-h-[320px] flex-col gap-3 min-[1200px]:min-h-0">
          <div className="min-h-[180px] flex-1">
            <Pipeline pipeline={data.pipeline} highlight={highlight === "pipeline"} />
          </div>
          <RiskShield risk={data.risk} highlight={highlight === "riskShield"} />
        </div>
      </div>
      <Timeline markers={data.timeline} pipeline={data.pipeline} trade={data.trade} highlight={highlight === "timeline"} />
    </div>
  );
}
