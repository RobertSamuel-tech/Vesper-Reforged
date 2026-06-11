/**
 * register.ts
 *
 * Competition registration: checks and performs on-chain registration with
 * the BNB HACK competition contract via TWAKExecutor.
 *
 * Honesty rules (do not relax these):
 *  - "registered" is only ever returned after a real on-chain read confirms
 *    it (or, for registerCompetition(), after a fresh checkRegistration()
 *    confirms the just-submitted tx landed).
 *  - If the chain/CLI is unreachable, that is reported as "pending" — an RPC
 *    outage is not evidence of non-registration, and is never silently
 *    upgraded to "registered".
 */

import { Contract } from "ethers";
import { logger } from "./logger.js";
import { TWAKExecutor } from "./execution/twak.js";

export type RegistrationStatus = "registered" | "not_registered" | "pending" | "error";

export interface RegistrationResult {
  status: RegistrationStatus;
  agentAddress: string;
  competitionContract: string;
  txHash?: string;
  detail?: string;
  checkedAt: number;
}

/** Minimal read interface assumed for the competition contract. */
const COMPETITION_ABI = ["function isRegistered(address agent) view returns (bool)"];

function extractTxHash(result: unknown): string | undefined {
  if (result && typeof result === "object") {
    const record = result as Record<string, unknown>;
    for (const key of ["txHash", "transactionHash", "hash"]) {
      const value = record[key];
      if (typeof value === "string") return value;
    }
  }
  return undefined;
}

/**
 * Checks and performs competition registration for the agent wallet.
 * Composes the existing TWAKExecutor — does not reimplement signing/CLI.
 */
export class CompetitionRegistration {
  private readonly twak: TWAKExecutor;
  private readonly competitionContract: string;
  private lastResult: RegistrationResult | null = null;

  constructor(twak: TWAKExecutor, competitionContract: string) {
    this.twak = twak;
    this.competitionContract = competitionContract;
  }

  /**
   * Reads on-chain registration status for the agent wallet from the
   * competition contract. A failed chain call returns "pending", never
   * "not_registered" — we cannot prove a negative when we can't reach the
   * chain at all.
   */
  async checkRegistration(): Promise<RegistrationResult> {
    const agentAddress = this.twak.getAddress();
    const base = {
      agentAddress,
      competitionContract: this.competitionContract,
      checkedAt: Date.now(),
    };

    try {
      const contract = new Contract(this.competitionContract, COMPETITION_ABI, this.twak.getProvider());
      const registered = (await contract.isRegistered(agentAddress)) as boolean;
      this.lastResult = { ...base, status: registered ? "registered" : "not_registered" };
    } catch (err) {
      logger.warn(
        `CompetitionRegistration.checkRegistration: on-chain read failed (${String(err)}), reporting pending`,
      );
      this.lastResult = { ...base, status: "pending", detail: String(err) };
    }

    return this.lastResult;
  }

  /**
   * Submits the registration transaction via `twak compete register`. Only
   * reports "registered" once a follow-up checkRegistration() confirms it
   * on-chain. Any failure (CLI missing, RPC down, tx reverted, not yet
   * confirmed) returns "pending" with the underlying detail so the caller
   * can retry — never fabricates a successful registration.
   */
  async registerCompetition(password?: string): Promise<RegistrationResult> {
    const agentAddress = this.twak.getAddress();
    const base = {
      agentAddress,
      competitionContract: this.competitionContract,
      checkedAt: Date.now(),
    };

    let txHash: string | undefined;
    try {
      const result = await this.twak.registerCompetition(password);
      txHash = extractTxHash(result);
      logger.info(
        `CompetitionRegistration.registerCompetition: twak compete register returned${txHash ? ` (tx=${txHash})` : ""}`,
      );
    } catch (err) {
      logger.error(`CompetitionRegistration.registerCompetition: twak CLI call failed (${String(err)})`);
      this.lastResult = { ...base, status: "pending", detail: String(err) };
      return this.lastResult;
    }

    const confirmed = await this.checkRegistration();
    if (confirmed.status === "registered") {
      this.lastResult = { ...confirmed, ...(txHash ? { txHash } : {}) };
      return this.lastResult;
    }

    this.lastResult = {
      ...base,
      status: "pending",
      ...(txHash ? { txHash } : {}),
      detail: confirmed.detail ?? "transaction submitted; on-chain confirmation pending",
    };
    return this.lastResult;
  }

  /**
   * Returns the last known registration status, performing a fresh
   * on-chain check if none has been done yet.
   */
  async getRegistrationStatus(): Promise<RegistrationResult> {
    if (this.lastResult) return this.lastResult;
    return this.checkRegistration();
  }

  /** Synchronous accessor for the last cached result, or null if never checked. */
  getCachedStatus(): RegistrationResult | null {
    return this.lastResult;
  }
}
