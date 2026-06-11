/**
 * engine.ts
 *
 * DemoEngine: the demo/production mode switch.
 *
 * - DEMO_MODE=true  -> only DemoPlayer/SCENARIOS are used. No RPC, wallet,
 *   CMC, or TWAK calls are made anywhere in this module.
 * - DEMO_MODE=false -> replay() is disabled; the real pipeline
 *   (TWAKExecutor/PriceProvider/PositionManager/SurvivalRiskEngine, wired up
 *   in orchestrator.ts) is responsible for emitting DemoEvent-shaped events
 *   to the same `onEvent` handler the dashboard uses for replay, so that
 *   "Every event streams through the same UI components" in both modes.
 *
 * The dashboard's "Replay Demo" button + scenario selector (A-E) + speed
 * controls (1x/2x/5x) map directly onto `listScenarios()` and `replay()`.
 */

import { logger } from "../logger.js";
import { DemoFallbackManager, isDemoMode } from "./fallback.js";
import { DemoPlayer, type PlaybackSpeed } from "./player.js";
import { SCENARIOS, type DemoEvent } from "./recorder.js";

/** Scenario selector codes shown in the dashboard (A-E). */
export type ScenarioId = "A" | "B" | "C" | "D" | "E";

const SCENARIO_NAMES: Record<ScenarioId, string> = {
  A: "A: CAKE Funding Flip +2.8%",
  B: "B: x402 Payment Failure",
  C: "C: Risk Engine Halt at 15% DD",
  D: "D: TWAK Signing Animation",
  E: "E: BscScan Verification",
};

/** A scenario as shown by the dashboard's scenario selector. */
export interface ScenarioOption {
  id: ScenarioId;
  name: string;
  duration: number;
}

/** Callback the dashboard uses to render a DemoEvent — same shape in both modes. */
export type DemoEventHandler = (event: DemoEvent) => void;

export type EngineMode = "demo" | "live";

/**
 * Top-level demo/production switch. Construct once at startup; `mode` is
 * fixed for the lifetime of the instance (re-create to change DEMO_MODE).
 */
export class DemoEngine {
  private readonly mode: EngineMode;
  private readonly player: DemoPlayer;
  private readonly fallback: DemoFallbackManager;

  constructor(demoMode: boolean = isDemoMode()) {
    this.mode = demoMode ? "demo" : "live";
    this.player = new DemoPlayer(SCENARIOS);
    this.fallback = new DemoFallbackManager(this.player);
  }

  /** "demo" if DEMO_MODE=true, otherwise "live". */
  getMode(): EngineMode {
    return this.mode;
  }

  /** Scenario options for the dashboard's A-E scenario selector. */
  listScenarios(): ScenarioOption[] {
    return (Object.keys(SCENARIO_NAMES) as ScenarioId[]).map((id) => {
      const scenario = SCENARIOS.find((s) => s.name === SCENARIO_NAMES[id]);
      if (!scenario) throw new Error(`DemoEngine: scenario ${id} (${SCENARIO_NAMES[id]}) not found`);
      return { id, name: scenario.name, duration: scenario.duration };
    });
  }

  /**
   * "Replay Demo" button handler: replays scenario `id` at `speed`x,
   * streaming each DemoEvent to `onEvent`. Only available in demo mode.
   */
  replay(id: ScenarioId, onEvent: DemoEventHandler, speed: PlaybackSpeed = 1): void {
    if (this.mode !== "demo") {
      throw new Error("DemoEngine.replay: DEMO_MODE is false; replay is only available in demo mode");
    }

    this.player.removeAllListeners("event");
    this.player.removeAllListeners("complete");
    this.player.on("event", onEvent);
    this.player.on("complete", () => {
      logger.info(`DemoEngine: scenario ${id} (${SCENARIO_NAMES[id]}) complete`);
    });

    this.player.play(SCENARIO_NAMES[id], speed);
  }

  /** Stops any in-progress replay. */
  stop(): void {
    this.player.stop();
  }

  /** True while a replay is in progress. */
  isReplaying(): boolean {
    return this.player.isPlaying();
  }

  /** Used by the live pipeline to gracefully degrade to a replay on failure. */
  getFallbackManager(): DemoFallbackManager {
    return this.fallback;
  }
}
