/**
 * player.ts
 *
 * DemoPlayer: replays a DemoScenario's events on a timer, emitting each
 * DemoEvent at its scaled time via Node's EventEmitter. Consumers (e.g. the
 * dashboard's "Replay Demo" button) subscribe to the "event"/"start"/
 * "complete" events — the same shape that production mode would stream
 * through the UI.
 *
 * Entirely offline: no network, RPC, wallet, or CMC/TWAK calls — just
 * setTimeout against in-memory scenario data.
 */

import { EventEmitter } from "node:events";
import { SCENARIOS, type DemoEvent, type DemoScenario } from "./recorder.js";

/** Playback speed multipliers exposed by the dashboard's speed controls. */
export type PlaybackSpeed = 1 | 2 | 5;

/**
 * Replays demo scenarios by emitting their events on a (speed-scaled) timer.
 *
 * Events:
 *  - "start"    (scenario: DemoScenario)
 *  - "event"    (event: DemoEvent)
 *  - "complete" (scenario: DemoScenario)
 */
export class DemoPlayer extends EventEmitter {
  private readonly scenarios: Map<string, DemoScenario>;
  private timers: NodeJS.Timeout[] = [];
  private playing = false;

  constructor(scenarios: DemoScenario[] = SCENARIOS) {
    super();
    this.scenarios = new Map(scenarios.map((scenario) => [scenario.name, scenario]));
  }

  /** Names of all scenarios this player can replay. */
  getScenarioNames(): string[] {
    return [...this.scenarios.keys()];
  }

  /** True while a scenario's events are still being emitted. */
  isPlaying(): boolean {
    return this.playing;
  }

  /**
   * Replays `scenarioName`'s events at `speed`x. Stops any in-progress
   * playback first. Throws if the scenario name is unknown.
   */
  play(scenarioName: string, speed: PlaybackSpeed = 1): void {
    const scenario = this.scenarios.get(scenarioName);
    if (!scenario) {
      throw new Error(`DemoPlayer: unknown scenario "${scenarioName}"`);
    }

    this.stop();
    this.playing = true;
    this.emit("start", scenario);

    for (const event of scenario.events) {
      const delayMs = (event.time * 1000) / speed;
      this.timers.push(
        setTimeout(() => {
          this.emit("event", event);
        }, delayMs),
      );
    }

    this.timers.push(
      setTimeout(() => {
        this.playing = false;
        this.emit("complete", scenario);
      }, (scenario.duration * 1000) / speed),
    );
  }

  /** Cancels any pending/in-progress playback without emitting "complete". */
  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    this.playing = false;
  }
}

export type { DemoEvent, DemoScenario };
