# Vesper Operations Runbook

This is an engineering runbook for operating the Vesper agent process
(`agent/src/index.ts`). It is **not** a trading-strategy document — for risk
limits and signal logic, see `agent/src/risk/survival.ts` and
`agent/src/signal/scanner.ts`.

All modes are controlled via environment variables in `.env` (copy from
`.env.template`).

---

## 1. Demo Mode

**Config:**
```
DEMO_MODE=true
```

**Behavior:**
- `isDemoMode()` (`agent/src/demo/fallback.ts`) gates every live call. In demo
  mode, `DemoFallbackManager.runWithFallback()` never invokes the live
  function — it replays one of the five pre-built scenarios (A-E,
  `agent/src/demo/recorder.ts`) via `DemoPlayer`/`DemoEngine`.
- No RPC, wallet, CMC, or TWAK calls are made. `TWAKExecutor` is still
  constructed (an ephemeral random wallet is used if `TWAK_MNEMONIC` is not a
  valid BIP-39 mnemonic — see `index.ts: createTwakExecutor`), but its methods
  are not called on the live path.
- `agent/src/server.ts` serves the dashboard API (`GET /api/status`,
  `GET /api/events`, `POST /api/halt`, `WS /ws`) backed by `StatusFeed`, which
  loops through scenarios A-E continuously.

**When to use:**
- Judging / demo video recording.
- Local UI development with no network or credentials required.
- Default state of `.env.template` (`DEMO_MODE=true`).

**Start:**
```
npm run dev
```

---

## 2. Shadow Mode

**Config:**
```
DEMO_MODE=false
SHADOW_MODE=true
```

**Behavior:**
- `isShadowMode()` (`agent/src/demo/fallback.ts`) is true only when
  `SHADOW_MODE=true` and `DEMO_MODE` is not `true`. `index.ts` passes this
  flag into `TWAKExecutor`'s constructor.
- The full pipeline runs against live data: `FundingRateScanner.scan()`,
  `PriceProvider` (CMC/DexScreener), `SurvivalRiskEngine.canTrade()` /
  `calculatePositionSize()`, and `PositionManager.onSignal()` execute their
  real logic end-to-end, including read-only RPC calls (PancakeSwap quotes,
  allowance/balance checks).
- `PositionManager` logs a simulated x402 payment
  (`PositionManager [SHADOW]: x402 payment simulated for ...`) before each
  open/close instead of (not) making a real x402 request.
- The only thing suppressed is the final transaction broadcast:
  `TWAKExecutor.sendTransaction()` and `approveToken()` short-circuit, log
  the intended call (`TWAKExecutor [SHADOW]: would send transaction ...` /
  `would approve ...`), and return a synthetic receipt with hash
  `0xshadow_<timestamp>` and empty `logs` — no signing, no broadcast.
- `VesperOrchestrator.start()` logs `mode = SHADOW` on startup, and
  `getStatus().mode` reports `"shadow"`. The dashboard (`GET /api/status`)
  reflects this via `shadowMode: true` and shows an orange "Shadow Mode
  Active" banner.

**When to use:**
- Pre-competition integration testing against live BSC RPC + CMC, with a
  funded-but-disposable (or zero-funded) test wallet, before flipping to Live
  Mode. Synthetic `0xshadow_*` hashes will **not** resolve on BscScan — do not
  confuse them with real transactions.

---

## 3. Live Mode

**Config:**
```
DEMO_MODE=false
SHADOW_MODE=false
```

**Behavior:**
- Real x402 payments via `TWAKExecutor.x402Request()` (CLI-managed wallet,
  unlocked via `TWAK_WALLET_PASSWORD` / `--password`).
- Real TWAK local signing for swaps (`PositionManager` →
  `TWAKExecutor.sendTransaction()` / `approveToken()`), and for competition
  registration (`twak compete register`).
- Real on-chain transactions on BNB Smart Chain (PancakeSwap V2 swaps,
  ERC-20 approvals).
- `SurvivalRiskEngine` hard limits (15% max drawdown, 10% max position size,
  3% stop-loss, 4% take-profit, 5 trades/day, 5% daily loss cap) apply
  unconditionally — see `agent/src/risk/survival.ts` for the authoritative
  constants. `emergencyHalt()` is irreversible until the process is
  manually restarted.

**Pre-flight checklist before enabling Live Mode:**
- [ ] `BSC_RPC_URL` set to a reliable mainnet RPC endpoint.
- [ ] `TWAK_MNEMONIC` is a valid BIP-39 mnemonic for the funded agent wallet
      (an invalid mnemonic is a **fatal startup error** in live mode, by
      design — `index.ts` will refuse to start with a fake wallet).
- [ ] `twak` CLI is installed and its wallet is configured/unlocked
      (`TWAK_ACCESS_ID`, `TWAK_HMAC_SECRET`, wallet password).
- [ ] Wallet funded with enough native BNB for gas + USDT for position sizing.
- [ ] `CMC_API_KEY` set (price feed primary source; DexScreener is the
      no-key fallback).
- [ ] Competition registration confirmed (see Section 6).

**Start:**
```
npm run start   # after `npm run build`
```

---

## 4. Monitoring Checklist

Poll `GET /api/status` (default `http://localhost:3001/api/status`) and/or
subscribe to `WS /ws`. Check the following on each pass:

| Subsystem | Healthy signal | Where to look |
|---|---|---|
| **Funding scanner** | `runScanCycle()` completing every `scanIntervalMs` (default 5 min) without thrown errors in logs | process logs (winston), `lastScanAt` would be reflected in `getStatus()` |
| **x402 payment status** | `x402.active` / `x402.settled` true after each scan that needed price data; no `x402 quote`/`x402 request` CLI errors in logs | `StatusResponse.x402` |
| **TWAK signing** | `twak.active` toggles during signing, `twak.txHash` populated on completed transactions; no `twak` CLI spawn errors | `StatusResponse.twak`, process logs |
| **Risk engine status** | `risk.halted === false`, `risk.canTrade === true`, `currentDrawdown` well under 15%, `dailyTrades` under 5 | `StatusResponse.risk` / `SurvivalRiskEngine.getStatus()` |
| **Dashboard API** | `GET /api/status` returns 200 with a fresh `StatusResponse`; `WS /ws` connection stays open and receives `event` messages | direct HTTP/WS check |

Log level is controlled by `LOG_LEVEL` (default `info`).

---

## 5. Emergency Procedures

1. **Stop the orchestrator**
   - Send `SIGINT`/`SIGTERM` to the agent process (Ctrl+C, or `kill <pid>`).
     `index.ts` calls `orchestrator.stop()`, which clears the scan timer,
     stops `PositionManager`'s monitor loop, stops `DemoPlayer`, and stops the
     dashboard server, then exits.
   - Alternatively, call `POST /api/halt` to trigger
     `StatusFeed.halt()` / `SurvivalRiskEngine.emergencyHalt()`. This is
     **irreversible** for the running process — trading will not resume until
     the process is restarted.

2. **Disable live execution**
   - Set `DEMO_MODE=true` in `.env` and restart. This forces all subsequent
     cycles through `DemoFallbackManager` (replay only, no live calls).
   - For a faster kill without a restart, use `POST /api/halt` (see above) —
     `SurvivalRiskEngine.canTrade()` will return `false` for the remainder of
     the process lifetime.

3. **Export logs**
   - Winston logs to console (stdout/stderr) — redirect the process output to
     a file at startup (e.g. `npm run start > agent.log 2>&1`), or capture
     from your process manager/host logging.
   - Copy the resulting log file off-host before any restart that could
     rotate or truncate it.

4. **Preserve transaction history**
   - `PositionManager.getPositionHistory()` (exposed via
     `VesperOrchestrator.getStatus().closedPositions`) holds all closed
     positions for the process lifetime, each with `txHash`, `closeTxHash`,
     `pnl`, `pnlUsd`, and `reason`. This is **in-memory only** — capture
     `GET /api/status` output (or the orchestrator's `getStatus()`) before
     stopping the process if you need a record.
   - Cross-reference `txHash`/`closeTxHash` values on BscScan
     (`https://bscscan.com/tx/<hash>`) for the canonical on-chain record,
     which persists independently of the agent process.

---

## 6. Competition Registration

Use `VesperOrchestrator` (or `CompetitionRegistration` directly,
`agent/src/register.ts`):

- **Verify registration status** — call `checkRegistration()` (forces a fresh
  on-chain `isRegistered(address)` read) or `getRegistrationStatus()` (returns
  the last cached result, fetching once if none exists). Possible
  `status` values:
  - `"registered"` — confirmed on-chain.
  - `"not_registered"` — confirmed on-chain, registration not yet submitted.
  - `"pending"` — chain/CLI unreachable, or a registration tx was submitted
    but not yet confirmed. **Never treat `"pending" `as `"registered"`.**
- **Verify wallet address** — `RegistrationResult.agentAddress` (from
  `TWAKExecutor.getAddress()`). Confirm this matches the wallet you intend to
  compete with (derived from `TWAK_MNEMONIC`).
- **Verify competition contract** — `RegistrationResult.competitionContract`
  should equal the configured contract,
  `0x212c61b9b72c95d95bf29cf032f5e5635629aed5` (overridable via
  `COMPETITION_CONTRACT` env var). Cross-check this address on BscScan before
  relying on it.

To register: `registerCompetition(password?)` submits
`twak compete register`, then re-runs `checkRegistration()` to confirm. If the
post-submit check doesn't show `"registered"`, the result is `"pending"` with
a `detail` explaining why — retry `checkRegistration()` later rather than
re-submitting blindly.

---

## 7. Demo Video Procedure

Run in **Demo Mode** (`DEMO_MODE=true`).

1. **Start the dashboard**
   ```
   npm run dev
   ```
   Confirm `server: listening on http://localhost:3001 (mode=demo)` in logs,
   then open the dashboard UI.

2. **Play Scenario A** — *"A: CAKE Funding Flip +2.8%"*
   Demonstrates the full happy-path pipeline: funding flip signal → x402
   payment for data → TWAK signing → autonomous swap → take-profit close at
   +2.8%.

3. **Play Scenario D** — *"D: TWAK Signing Animation"*
   Demonstrates the TWAK local-signing flow in detail (key derivation →
   Trust Wallet Core signing → broadcast confirmation in ~3.2s).

4. **Show the Risk Halt scenario** — *"C: Risk Engine Halt at 15% DD"*
   Demonstrates a losing trade (stop-loss hit), a second signal arriving, and
   `SurvivalRiskEngine` halting the agent at 15.2% drawdown / 5.1% daily loss.
   Use this to show the hard survival limits are enforced, not advisory.

5. **Show BscScan verification** — *"E: BscScan Verification"*
   Demonstrates the audit trail: a trade's entry/exit `txHash`es shown in the
   UI, then opened on `https://bscscan.com/tx/<hash>` to show the same data
   confirmed on-chain — "fully on-chain, fully verifiable."

Scenarios can be triggered via the dashboard's replay controls (`DemoPlayer`)
or, in the absence of a replay button, by calling the `/ws` stream and
selecting the named scenario from `agent/src/demo/recorder.ts`'s `SCENARIOS`.
