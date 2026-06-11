/**
 * fallback.ts
 *
 * DEMO_MODE detection plus DemoFallbackManager: if a live call (RPC, CMC,
 * TWAK, wallet) fails or DEMO_MODE forbids it, falls back to replaying a
 * canned scenario via DemoPlayer instead of letting the demo visibly fail.
 */

import { logger } from "../logger.js";
import { DemoPlayer } from "./player.js";
import { SCENARIOS } from "./recorder.js";

const DEFAULT_FALLBACK_SCENARIO = SCENARIOS[0]!.name;

/**
 * Returns true if DEMO_MODE=true. In demo mode, no RPC/wallet/CMC/TWAK
 * calls may be made — only scenario replay via DemoPlayer.
 */
export function isDemoMode(): boolean {
  return (process.env.DEMO_MODE ?? "false").trim().toLowerCase() === "true";
}

/**
 * Returns true if SHADOW_MODE=true (and DEMO_MODE is not also true). In
 * shadow mode the full live pipeline runs (signals, risk, x402, TWAK
 * signing) but TWAKExecutor never broadcasts a transaction — see
 * TWAKExecutor.isShadowMode().
 */
export function isShadowMode(): boolean {
  if (isDemoMode()) return false;
  return (process.env.SHADOW_MODE ?? "false").trim().toLowerCase() === "true";
}

/**
 * Wraps live calls so that failures (or DEMO_MODE) degrade gracefully to
 * replaying a pre-recorded scenario instead of crashing or hanging the demo.
 */
export class DemoFallbackManager {
  private readonly player: DemoPlayer;
  private readonly fallbackScenario: string;

  constructor(player: DemoPlayer, fallbackScenario: string = DEFAULT_FALLBACK_SCENARIO) {
    this.player = player;
    this.fallbackScenario = fallbackScenario;
  }

  /**
   * Runs `liveFn`. If DEMO_MODE is true, skips it entirely and replays the
   * fallback scenario. If `liveFn` throws (e.g. RPC/CMC/TWAK unavailable),
   * logs the error and replays the fallback scenario instead of propagating
   * the failure.
   */
  async runWithFallback<T>(liveFn: () => Promise<T>): Promise<T | null> {
    if (isDemoMode()) {
      logger.info("DemoFallbackManager: DEMO_MODE=true, replaying fallback scenario instead of live call");
      this.player.play(this.fallbackScenario);
      return null;
    }

    try {
      return await liveFn();
    } catch (err) {
      logger.error(`DemoFallbackManager: live call failed (${String(err)}), replaying fallback scenario`);
      this.player.play(this.fallbackScenario);
      return null;
    }
  }
}
