/**
 * narrativeEngine.ts
 *
 * Drives the dashboard's normal StatusResponse state through the 90-second
 * "Judge Demo" narrative (judgeNarrative.ts), the same way replay.ts drives
 * it from a DemoScenario. The dashboard renders the result through its
 * existing widgets — no overlay, no fullscreen, nothing hidden.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentEvent,
  PipelineState,
  RiskStatus,
  StatusResponse,
  TradeCard,
  TwakState,
  X402Receipt,
} from "./types";
import {
  NARRATIVE_SCENES,
  NARRATIVE_TOTAL_DURATION,
  type NarrativeHighlight,
  type NarrativeScene,
  type NarrativeTimelineMarker,
} from "./judgeNarrative";
import type { DemoEvent } from "./scenarios";

export interface NarratorState {
  isPlaying: boolean;
  currentScene: number;
  elapsedMs: number;
  isComplete: boolean;
}

const TICK_MS = 100;
const MAX_EVENTS = 50;
const TIMELINE_WINDOW_HOURS = 8;

interface EngineState {
  events: AgentEvent[];
  trade: TradeCard | null;
  twak: TwakState;
  x402: X402Receipt;
  pipeline: PipelineState;
  risk: RiskStatus;
  timelineMarkers: NarrativeTimelineMarker[];
  capitalUsd: number;
  fundingSignalsToday: number;
  eventCounter: number;
}

interface Cue {
  time: number;
  apply: (state: EngineState) => void;
}

function initEngineState(baseline: StatusResponse): EngineState {
  return {
    events: [],
    trade: null,
    twak: { active: false, walletAddress: baseline.twak.walletAddress, txHash: null },
    x402: { active: false, service: "", provider: "", costUsd: "", receiptHash: "", settled: false },
    pipeline: { active: null, completed: [] },
    risk: {
      ...baseline.risk,
      currentDrawdown: 0,
      dailyTrades: 0,
      totalTrades: 0,
      halted: false,
      canTrade: true,
      haltReason: undefined,
    },
    timelineMarkers: [],
    capitalUsd: baseline.capitalUsd,
    fundingSignalsToday: 0,
    eventCounter: 0,
  };
}

function applyEvent(state: EngineState, event: DemoEvent): void {
  state.eventCounter += 1;
  const agentEvent: AgentEvent = {
    id: `narrative-${state.eventCounter}`,
    time: Date.now(),
    type: event.type,
    title: event.title,
    detail: event.detail,
    txHash: event.txHash ?? null,
    amount: event.amount ?? null,
    percent: event.percent ?? null,
  };
  state.events.unshift(agentEvent);
  if (state.events.length > MAX_EVENTS) state.events.pop();

  if (event.type === "signal") state.fundingSignalsToday += 1;

  if (event.type === "signing") {
    state.twak.active = true;
  }
  if (event.type === "tx") {
    state.twak.active = false;
    if (event.txHash) state.twak.txHash = event.txHash;
  }
  if (event.type === "payment" && event.amount) {
    state.x402.active = true;
    state.x402.service = "CoinMarketCap Funding Feed";
    state.x402.provider = "CoinMarketCap Hub";
    state.x402.costUsd = event.amount;
    state.x402.receiptHash = event.txHash ?? state.x402.receiptHash;
    state.x402.settled = true;
  }
}

const EMPTY_TRADE: TradeCard = {
  id: 1,
  token: "",
  entryPrice: 0,
  currentPrice: 0,
  pnlPercent: 0,
  sizeUsd: 0,
  sizePercent: 0,
  stopLoss: 0,
  takeProfit: 0,
  status: "OPEN",
  openTime: Date.now(),
  closeTime: null,
  txHash: null,
};

/** Flattens all scene actions into a single time-ordered cue list. */
function buildCues(): Cue[] {
  const cues: Cue[] = [];

  for (const scene of NARRATIVE_SCENES) {
    const actions = scene.dashboardActions;

    cues.push({
      time: scene.startTime,
      apply: (state) => {
        if (actions.updateRisk) {
          state.risk = { ...state.risk, ...actions.updateRisk };
        }
        if (actions.updateTrade) {
          state.trade = { ...(state.trade ?? EMPTY_TRADE), ...actions.updateTrade, openTime: state.trade?.openTime ?? Date.now() };
        }
        if (actions.highlightPipeline && actions.highlightPipeline.length > 0) {
          const stages = actions.highlightPipeline;
          state.pipeline = { active: stages[stages.length - 1]!, completed: stages.slice(0, -1) };
        }
      },
    });

    for (const event of actions.addEvents ?? []) {
      cues.push({ time: event.time, apply: (state) => applyEvent(state, event) });
    }

    for (const marker of actions.timelineMarkers ?? []) {
      cues.push({ time: marker.time, apply: (state) => state.timelineMarkers.push(marker) });
    }
  }

  return cues.sort((a, b) => a.time - b.time);
}

function snapshot(state: EngineState, baseline: StatusResponse, elapsedSec: number): StatusResponse {
  return {
    ...baseline,
    events: [...state.events],
    position: null,
    trade: state.trade ? { ...state.trade } : null,
    twak: { ...state.twak },
    x402: { ...state.x402 },
    pipeline: { ...state.pipeline, completed: [...state.pipeline.completed] },
    risk: { ...state.risk },
    timeline: state.timelineMarkers
      .map((marker) => ({
        hoursAgo: Math.max(0, (elapsedSec - marker.time) / 3600),
        type: marker.type,
        label: marker.label,
        outcome: marker.outcome,
        pnlPercent: marker.pnlPercent,
        token: marker.token,
      }))
      .filter((marker) => marker.hoursAgo <= TIMELINE_WINDOW_HOURS),
    capitalUsd: state.capitalUsd,
    fundingSignalsToday: state.fundingSignalsToday,
  };
}

function sceneIndexAt(elapsedSec: number): number {
  const idx = NARRATIVE_SCENES.findIndex((s) => elapsedSec >= s.startTime && elapsedSec < s.startTime + s.duration);
  return idx >= 0 ? idx : NARRATIVE_SCENES.length - 1;
}

export interface UseJudgeNarrativeResult {
  state: NarratorState;
  /** Live StatusResponse snapshot, or null if the narrative hasn't started. */
  data: StatusResponse | null;
  currentScene: NarrativeScene | null;
  highlight: NarrativeHighlight | null;
  start: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  replay: () => void;
  stop: () => void;
}

/**
 * Drives `data` through the 90-second Judge Demo narrative. `baseline`
 * supplies fields that don't change (mode, shadowMode, wallet address, risk
 * caps, registration) — same contract as startScenarioReplay.
 */
export function useJudgeNarrative(baseline: StatusResponse): UseJudgeNarrativeResult {
  const [state, setState] = useState<NarratorState>({
    isPlaying: false,
    currentScene: 0,
    elapsedMs: 0,
    isComplete: false,
  });
  const [data, setData] = useState<StatusResponse | null>(null);

  const engineState = useRef<EngineState | null>(null);
  const cues = useRef<Cue[]>(buildCues());
  const appliedCueIndex = useRef(0);
  const elapsedMsRef = useRef(0);
  const stateRef = useRef(state);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const baselineRef = useRef(baseline);
  baselineRef.current = baseline;
  stateRef.current = state;

  const stopTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const applyCuesUpTo = (es: EngineState, targetSec: number) => {
    while (
      appliedCueIndex.current < cues.current.length &&
      cues.current[appliedCueIndex.current]!.time <= targetSec
    ) {
      cues.current[appliedCueIndex.current]!.apply(es);
      appliedCueIndex.current += 1;
    }
  };

  const tick = useCallback(() => {
    const es = engineState.current;
    if (!es) return;

    elapsedMsRef.current += TICK_MS;
    const elapsedMs = elapsedMsRef.current;
    const elapsedSec = elapsedMs / 1000;

    applyCuesUpTo(es, elapsedSec);
    setData(snapshot(es, baselineRef.current, elapsedSec));

    if (elapsedSec >= NARRATIVE_TOTAL_DURATION) {
      stopTimer();
      setState({
        isPlaying: false,
        currentScene: NARRATIVE_SCENES.length - 1,
        elapsedMs: NARRATIVE_TOTAL_DURATION * 1000,
        isComplete: true,
      });
      return;
    }

    setState({ isPlaying: true, currentScene: sceneIndexAt(elapsedSec), elapsedMs, isComplete: false });
  }, []);

  const start = useCallback(() => {
    stopTimer();
    engineState.current = initEngineState(baselineRef.current);
    appliedCueIndex.current = 0;
    elapsedMsRef.current = 0;
    applyCuesUpTo(engineState.current, 0);
    setData(snapshot(engineState.current, baselineRef.current, 0));
    setState({ isPlaying: true, currentScene: 0, elapsedMs: 0, isComplete: false });
    intervalRef.current = setInterval(tick, TICK_MS);
  }, [tick]);

  const pause = useCallback(() => {
    stopTimer();
    setState((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  const resume = useCallback(() => {
    if (stateRef.current.isComplete || !engineState.current) return;
    stopTimer();
    setState((prev) => ({ ...prev, isPlaying: true }));
    intervalRef.current = setInterval(tick, TICK_MS);
  }, [tick]);

  const skip = useCallback(() => {
    const es = engineState.current;
    if (!es) return;

    const nextSceneIdx = stateRef.current.currentScene + 1;
    const targetSec =
      nextSceneIdx < NARRATIVE_SCENES.length ? NARRATIVE_SCENES[nextSceneIdx]!.startTime : NARRATIVE_TOTAL_DURATION;

    elapsedMsRef.current = targetSec * 1000;
    applyCuesUpTo(es, targetSec);
    setData(snapshot(es, baselineRef.current, targetSec));

    if (targetSec >= NARRATIVE_TOTAL_DURATION) {
      stopTimer();
      setState({
        isPlaying: false,
        currentScene: NARRATIVE_SCENES.length - 1,
        elapsedMs: targetSec * 1000,
        isComplete: true,
      });
    } else {
      setState((prev) => ({ ...prev, currentScene: nextSceneIdx, elapsedMs: targetSec * 1000 }));
    }
  }, []);

  const replay = useCallback(() => {
    start();
  }, [start]);

  const stop = useCallback(() => {
    stopTimer();
    engineState.current = null;
    appliedCueIndex.current = 0;
    elapsedMsRef.current = 0;
    setData(null);
    setState({ isPlaying: false, currentScene: 0, elapsedMs: 0, isComplete: false });
  }, []);

  useEffect(() => stopTimer, []);

  const currentScene = data ? (NARRATIVE_SCENES[state.currentScene] ?? null) : null;
  const highlight = currentScene?.highlightComponent ?? null;

  return { state, data, currentScene, highlight, start, pause, resume, skip, replay, stop };
}
