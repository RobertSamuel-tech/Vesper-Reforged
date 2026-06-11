/**
 * orchestrator.ts
 *
 * Central orchestrator that wires together signal scanning, execution, risk
 * management, demo fallback, and competition registration into a single
 * agent runtime loop. Pure dependency-injection glue — every subsystem is
 * constructed by the caller (see index.ts) and injected here unchanged.
 */

import { logger } from "./logger.js";
import type { FundingRateScanner } from "./signal/scanner.js";
import type { SurvivalRiskEngine, RiskStatus } from "./risk/survival.js";
import type { PositionManager } from "./execution/position.js";
import type { Position, ClosedPosition } from "./execution/position.types.js";
import type { TWAKExecutor } from "./execution/twak.js";
import type { DemoFallbackManager } from "./demo/fallback.js";
import type { DemoPlayer } from "./demo/player.js";
import type { PriceProvider } from "./signal/pricing.js";
import { CompetitionRegistration, type RegistrationResult } from "./register.js";

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/** Minimal interface for the dashboard's HTTP/WebSocket API server. */
export interface AgentServer {
  start(): void;
  stop(): void;
}

export interface OrchestratorConfig {
  demoMode: boolean;
  /** Shadow mode: full pipeline runs, but TWAKExecutor never broadcasts. Ignored if demoMode is true. */
  shadowMode: boolean;
  /** How often runScanCycle() runs automatically, in ms. 300_000 = 5 minutes. */
  scanIntervalMs: number;
  /** Address of the BNB HACK competition contract. */
  competitionContract: string;
  /** Starting capital, in wei, passed straight through to SurvivalRiskEngine. */
  initialCapitalWei: string;
  /** Minimum trades/week the agent is expected to make for the competition. */
  minTradesPerWeek: number;
}

/** All subsystems the orchestrator composes. Constructed and owned by the caller. */
export interface OrchestratorDeps {
  scanner: FundingRateScanner;
  risk: SurvivalRiskEngine;
  positions: PositionManager;
  twak: TWAKExecutor;
  demoFallback: DemoFallbackManager;
  demoPlayer: DemoPlayer;
  priceProvider: PriceProvider;
  /** Optional: defaults to a CompetitionRegistration built from twak/competitionContract. */
  registration?: CompetitionRegistration;
  /** Optional: the dashboard's HTTP/WebSocket API server. */
  server?: AgentServer;
}

export type OperatingMode = "demo" | "shadow" | "live";

export interface OrchestratorStatus {
  mode: OperatingMode;
  running: boolean;
  risk: RiskStatus;
  openPositions: Position[];
  closedPositions: ClosedPosition[];
  tradesThisWeek: number;
  minTradesPerWeek: number;
  meetsMinTradesPerWeek: boolean;
  registration: RegistrationResult | null;
  lastScanAt: number | null;
}

/**
 * Coordinates all agent subsystems and runs the main agent loop. Thin glue:
 * does not reimplement scanning, execution, risk, demo, or registration
 * logic — only sequences calls to the injected subsystems.
 */
export class VesperOrchestrator {
  private readonly config: OrchestratorConfig;
  private readonly scanner: FundingRateScanner;
  private readonly risk: SurvivalRiskEngine;
  private readonly positions: PositionManager;
  private readonly twak: TWAKExecutor;
  private readonly demoFallback: DemoFallbackManager;
  private readonly demoPlayer: DemoPlayer;
  private readonly priceProvider: PriceProvider;
  private readonly registration: CompetitionRegistration;
  private readonly server: AgentServer | null;

  private running = false;
  private scanTimer: NodeJS.Timeout | null = null;
  private lastScanAt: number | null = null;

  constructor(config: OrchestratorConfig, deps: OrchestratorDeps) {
    this.config = config;
    this.scanner = deps.scanner;
    this.risk = deps.risk;
    this.positions = deps.positions;
    this.twak = deps.twak;
    this.demoFallback = deps.demoFallback;
    this.demoPlayer = deps.demoPlayer;
    this.priceProvider = deps.priceProvider;
    this.registration = deps.registration ?? new CompetitionRegistration(this.twak, config.competitionContract);
    this.server = deps.server ?? null;
  }

  /**
   * Starts the agent: begins position monitoring, brings up the dashboard
   * API server (if provided), kicks off an initial registration check, runs
   * an immediate scan cycle, and schedules subsequent cycles every
   * `scanIntervalMs`.
   */
  start(): void {
    if (this.running) return;
    this.running = true;

    const mode = this.operatingMode();
    logger.info(`VesperOrchestrator: mode = ${mode.toUpperCase()}`);
    logger.info(
      `VesperOrchestrator: starting in ${mode} mode (scanIntervalMs=${this.config.scanIntervalMs})`,
    );

    this.positions.startMonitor();
    this.server?.start();

    void this.registration.checkRegistration().catch((err: unknown) => {
      logger.warn(`VesperOrchestrator: initial registration check failed (${String(err)})`);
    });

    void this.runScanCycle();
    this.scanTimer = setInterval(() => void this.runScanCycle(), this.config.scanIntervalMs);
  }

  /** Stops the agent loop, position monitor, demo playback, and dashboard server. */
  stop(): void {
    if (!this.running) return;
    this.running = false;

    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    this.positions.stopMonitor();
    this.demoPlayer.stop();
    this.server?.stop();

    logger.info("VesperOrchestrator: stopped");
  }

  /**
   * One iteration of the agent loop: in demo mode (or if the live path
   * fails), DemoFallbackManager replays a scenario instead. Otherwise scans
   * for funding-flip signals and feeds each one to PositionManager.onSignal.
   */
  async runScanCycle(): Promise<void> {
    this.lastScanAt = Date.now();
    await this.demoFallback.runWithFallback(() => this.liveScan());
  }

  private async liveScan(): Promise<null> {
    if (!this.risk.canTrade()) {
      logger.info("VesperOrchestrator: risk engine halted or limits reached, skipping scan");
      return null;
    }

    const flips = await this.scanner.scan();
    for (const flip of flips) {
      await this.positions.onSignal(flip);
    }
    return null;
  }

  /** Delegates to CompetitionRegistration: real on-chain read, never fabricated. */
  async checkRegistration(): Promise<RegistrationResult> {
    return this.registration.checkRegistration();
  }

  /** Delegates to CompetitionRegistration: real on-chain tx, returns "pending" on failure. */
  async registerCompetition(password?: string): Promise<RegistrationResult> {
    return this.registration.registerCompetition(password);
  }

  /** Last known registration status (cached); does not block on a chain call. */
  async getRegistrationStatus(): Promise<RegistrationResult> {
    return this.registration.getRegistrationStatus();
  }

  /** "demo" if demoMode, else "shadow" if shadowMode, else "live". */
  private operatingMode(): OperatingMode {
    if (this.config.demoMode) return "demo";
    if (this.config.shadowMode) return "shadow";
    return "live";
  }

  /** Returns a snapshot of agent state for the dashboard/API. */
  getStatus(): OrchestratorStatus {
    const closedPositions = this.positions.getPositionHistory();
    const weekAgo = Date.now() - MS_PER_WEEK;
    const tradesThisWeek = closedPositions.filter((p) => p.closeTime >= weekAgo).length;

    return {
      mode: this.operatingMode(),
      running: this.running,
      risk: this.risk.getStatus(),
      openPositions: this.positions.getOpenPositions(),
      closedPositions,
      tradesThisWeek,
      minTradesPerWeek: this.config.minTradesPerWeek,
      meetsMinTradesPerWeek: tradesThisWeek >= this.config.minTradesPerWeek,
      registration: this.registration.getCachedStatus(),
      lastScanAt: this.lastScanAt,
    };
  }
}
