/**
 * demo.test.ts
 *
 * Verifies the demo system runs entirely offline: SCENARIOS are well-formed,
 * DemoPlayer/DemoEngine replay them by emitting DemoEvents on a timer (no
 * network/RPC/wallet/CMC/TWAK calls), DemoFallbackManager degrades to replay,
 * and DemoEngine.replay() is gated on DEMO_MODE.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DemoRecorder, SCENARIOS } from "./recorder.js";
import { DemoPlayer } from "./player.js";
import { DemoFallbackManager } from "./fallback.js";
import { DemoEngine } from "./engine.js";

describe("SCENARIOS", () => {
  it("has all five pre-built scenarios A-E", () => {
    assert.equal(SCENARIOS.length, 5);
    for (const prefix of ["A:", "B:", "C:", "D:", "E:"]) {
      assert.ok(SCENARIOS.some((s) => s.name.startsWith(prefix)), `missing scenario ${prefix}`);
    }
  });

  it("every event's time falls within its scenario's duration", () => {
    for (const scenario of SCENARIOS) {
      for (const event of scenario.events) {
        assert.ok(event.time <= scenario.duration, `${scenario.name}: event at ${event.time}s exceeds duration`);
      }
    }
  });
});

describe("DemoRecorder", () => {
  it("listScenarios includes the five pre-built scenarios", () => {
    const recorder = new DemoRecorder();
    const names = recorder.listScenarios();
    for (const scenario of SCENARIOS) {
      assert.ok(names.includes(scenario.name));
    }
  });

  it("loadScenario returns a pre-built scenario without touching disk", async () => {
    const recorder = new DemoRecorder("./does-not-exist");
    const scenario = await recorder.loadScenario(SCENARIOS[0]!.name);
    assert.equal(scenario, SCENARIOS[0]);
  });
});

describe("DemoPlayer", () => {
  it("emits start, each event, then complete at 5x speed", async () => {
    const player = new DemoPlayer(SCENARIOS);
    const scenario = SCENARIOS.find((s) => s.name.startsWith("B:"))!; // shortest scenario

    const seen: string[] = [];
    player.on("start", () => seen.push("start"));
    player.on("event", (event) => seen.push(`event:${event.type}`));

    await new Promise<void>((resolve) => {
      player.on("complete", () => resolve());
      player.play(scenario.name, 5);
    });

    assert.equal(seen[0], "start");
    assert.equal(seen.length, 1 + scenario.events.length);
    assert.equal(seen.at(-1), `event:${scenario.events.at(-1)!.type}`);
  });

  it("stop() cancels pending events", async () => {
    const player = new DemoPlayer(SCENARIOS);
    const scenario = SCENARIOS.find((s) => s.name.startsWith("A:"))!;

    let eventCount = 0;
    player.on("event", () => {
      eventCount += 1;
    });

    player.play(scenario.name, 5);
    player.stop();

    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(eventCount, 0);
    assert.equal(player.isPlaying(), false);
  });

  it("throws on an unknown scenario name", () => {
    const player = new DemoPlayer(SCENARIOS);
    assert.throws(() => player.play("does not exist"));
  });
});

describe("DemoFallbackManager", () => {
  it("falls back to replay when DEMO_MODE=true, without calling liveFn", async () => {
    const original = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "true";
    try {
      const player = new DemoPlayer(SCENARIOS);
      const fallback = new DemoFallbackManager(player);

      let liveCalled = false;
      const result = await fallback.runWithFallback(async () => {
        liveCalled = true;
        return "live";
      });

      assert.equal(liveCalled, false);
      assert.equal(result, null);
      assert.equal(player.isPlaying(), true);
      player.stop();
    } finally {
      process.env.DEMO_MODE = original;
    }
  });

  it("falls back to replay when liveFn throws", async () => {
    const original = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "false";
    try {
      const player = new DemoPlayer(SCENARIOS);
      const fallback = new DemoFallbackManager(player);

      const result = await fallback.runWithFallback(async () => {
        throw new Error("RPC unavailable");
      });

      assert.equal(result, null);
      assert.equal(player.isPlaying(), true);
      player.stop();
    } finally {
      process.env.DEMO_MODE = original;
    }
  });

  it("returns liveFn's result when DEMO_MODE=false and it succeeds", async () => {
    const original = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "false";
    try {
      const player = new DemoPlayer(SCENARIOS);
      const fallback = new DemoFallbackManager(player);
      const result = await fallback.runWithFallback(async () => "ok");
      assert.equal(result, "ok");
      assert.equal(player.isPlaying(), false);
    } finally {
      process.env.DEMO_MODE = original;
    }
  });
});

describe("DemoEngine", () => {
  it("getMode() reflects the demoMode constructor argument", () => {
    assert.equal(new DemoEngine(true).getMode(), "demo");
    assert.equal(new DemoEngine(false).getMode(), "live");
  });

  it("listScenarios returns A-E with names and durations", () => {
    const engine = new DemoEngine(true);
    const scenarios = engine.listScenarios();
    assert.deepEqual(
      scenarios.map((s) => s.id),
      ["A", "B", "C", "D", "E"],
    );
    for (const scenario of scenarios) {
      assert.ok(scenario.name.startsWith(`${scenario.id}:`));
      assert.ok(scenario.duration > 0);
    }
  });

  it("replay() streams events to onEvent and supports speed controls", async () => {
    const engine = new DemoEngine(true);
    const scenario = SCENARIOS.find((s) => s.name.startsWith("B:"))!;

    const events: string[] = [];
    await new Promise<void>((resolve) => {
      engine.replay("B", (event) => events.push(event.type), 5);
      // 30s scenario at 5x = 6s; poll for completion instead of waiting the full duration.
      const check = setInterval(() => {
        if (!engine.isReplaying()) {
          clearInterval(check);
          resolve();
        }
      }, 50);
    });

    assert.equal(events.length, scenario.events.length);
  });

  it("replay() throws when DEMO_MODE is false", () => {
    const engine = new DemoEngine(false);
    assert.throws(() => engine.replay("A", () => {}));
  });
});
