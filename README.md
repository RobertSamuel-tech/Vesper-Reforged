<div align="center">

# VESPER-REFORGED

### Survive First. Profit Second.

**An autonomous trading operator that acquires premium intelligence through x402, executes securely through Trust Wallet local signing, and enforces survival-first risk controls on BNB Chain.**

![VESPER Dashboard](docs/screenshots/hero.png)

</div>

---

## Sponsor Stack

| Sponsor | Role | What it does for VESPER |
|---|---|---|
| **x402** | Intelligence | Pays per-call for premium funding-rate data — no API keys, no subscriptions, just metered access to the signal that drives every trade |
| **Trust Wallet (TWAK)** | Security | Signs every transaction locally with EIP-712 — the private key never leaves the wallet, never touches the agent process |
| **BNB Chain** | Execution | Settlement layer — every swap, every receipt, every position is executed and verifiable on-chain via PancakeSwap V2 |
| **VESPER** | Survival | The risk engine that decides whether any of the above is allowed to happen |

---

## Why VESPER Exists

Most autonomous trading agents are built to chase alpha. They size positions aggressively, trade constantly, and treat risk limits as suggestions. In a competitive environment, that's a death sentence — most agents don't lose because their strategy was wrong, they lose because they blew up their account or went silent and got disqualified.

**VESPER optimizes for survival, not profit.**

The agent will categorically refuse to:

- **Exceed drawdown limits** — a hard 15% drawdown ceiling, with an automatic full halt at 30%
- **Exceed position sizing** — no single position is ever larger than 10% of capital
- **Trade without premium intelligence** — every signal is checked against a paid x402 funding-rate feed before a trade is considered
- **Execute without secure local signing** — every transaction is signed locally via the Trust Wallet Agent Kit (TWAK); the agent never holds or transmits raw private keys

These aren't configuration options. They're hard-coded constants in [`agent/src/risk/survival.ts`](agent/src/risk/survival.ts), enforced before every trade, with no override path.

> **Survival is the feature.**

---

## Architecture

### High-Level Architecture

![High-Level Architecture](docs/architecture/high-level-architecture.svg)

Funding markets are continuously scanned for funding-rate dislocations. Before acting on a signal, the agent purchases premium confirmation data through the **x402** marketplace. Every candidate trade is then run through the **Survival Risk Engine** — only trades that pass every check are forwarded to the **Trust Wallet Agent Kit** for local signing, and from there to **PancakeSwap V2** on **BNB Chain**.

### Trade Lifecycle

![Trade Lifecycle](docs/architecture/trade-lifecycle.svg)

Every trade VESPER takes follows the same eight-step lifecycle, from signal detection to risk-metric reconciliation. No step is skipped, and no step is optional.

### Survival Engine

![Survival Engine](docs/architecture/survival-engine.svg)

Five hard limits — drawdown, position sizing, daily trade caps, emergency halt, and stop-loss/take-profit — surround a single objective: capital preservation. Any one of them tripping halts the agent.

---

## Sponsor Showcase: Load-Bearing Infrastructure

These integrations aren't decorative. Remove any one of them and VESPER cannot trade.

### x402 — Premium Intelligence Gateway

- **Economic access control**: the funding-rate intelligence feed (CoinMarketCap Funding Feed) is gated behind a per-request x402 payment — no payment, no data, no signal
- **Autonomous data purchasing**: the agent purchases data autonomously, mid-pipeline, as part of every trade decision — see `x402Quote` / `x402Request` in [`agent/src/execution/twak.ts`](agent/src/execution/twak.ts)
- **Receipts on the dashboard**: every purchase is shown live in the X402 Marketplace panel, with cost, provider, and settlement status

### Trust Wallet Agent Kit (TWAK) — Security Boundary

- **Local key custody**: the agent's signing key lives only inside the Trust Wallet CLI environment — it is never read into agent memory or logged
- **EIP-712 signing**: every transaction (approvals, swaps, registration) is signed locally before broadcast via `TWAKExecutor.sendTransaction` in [`agent/src/execution/twak.ts`](agent/src/execution/twak.ts)
- **Security boundary**: the agent process can *request* a signature, but cannot extract, export, or bypass the wallet — this is the line between "autonomous" and "unsafe"

### BNB Chain — Settlement Layer

- **Trade execution**: every approved trade is executed as a real PancakeSwap V2 swap, settled on BNB Chain
- **On-chain verification**: every transaction hash emitted by the agent is a real, independently verifiable BscScan record
- **Competition registration**: the agent registers and proves liveness against the competition contract directly on-chain (see [`agent/src/register.ts`](agent/src/register.ts))

---

## Proof of Autonomy

VESPER's dashboard renders the full lifecycle live, end to end, with no manual intervention:

| Step | Evidence |
|---|---|
| 1. Funding Signal Detected | ![Signal Detected](docs/screenshots/signal-detected.png) |
| 2. x402 Data Purchased | ![x402 Purchase](docs/screenshots/x402-purchase.png) |
| 3. Risk Approved | *(Survival Risk Engine — see Survival Engine diagram above)* |
| 4. TWAK Local Signing | ![TWAK Signing](docs/screenshots/twak-signing.png) |
| 5. Transaction Broadcast | ![Execution](docs/screenshots/execution.png) |
| 6. Position Managed | *(live PnL tracking on the Mission Control card)* |
| 7. Take Profit Hit | ![Take Profit](docs/screenshots/take-profit.png) |
| 8. Risk Metrics Updated | ![Survival Engine](docs/screenshots/survival-engine.png) |

A full timeline of a complete cycle — funding signal, x402 purchase, signing, execution, and exit, all on one timeline — is captured here:

![Timeline Proof](docs/screenshots/timeline-proof.png)

---

## Operating Modes

VESPER runs in two modes, switchable via environment variables (see [`OPERATIONS.md`](OPERATIONS.md) for the full runbook):

- **Shadow Mode** (`SHADOW_MODE=true`) — the full pipeline runs live (real signals, real x402 purchases, real risk checks, real TWAK signing) but transaction broadcast is suppressed
- **Live Mode** — real x402 payments, real TWAK signing, real BNB Chain transactions

---

## Live Trading Operations

### Prerequisites

| Requirement | Notes |
|---|---|
| BSC Mainnet RPC endpoint | e.g. a [QuickNode](https://www.quicknode.com/) or [Ankr](https://www.ankr.com/rpc/) BSC node |
| CoinMarketCap Pro API key | required for the funding-rate signal feed |
| Trust Wallet Agent Kit (TWAK) CLI | `npm install -g @trustwallet/cli`, authenticated with a TWAK access ID + HMAC secret |
| Funded BSC wallet | enough BNB for gas and capital for the configured trade size |

### Environment Setup

```bash
cp .env.template .env
```

Fill in `.env` — see [`.env.template`](.env.template) for the full list of variables, including network RPC, CMC API key, TWAK mnemonic/credentials, and risk configuration. `SHADOW_MODE` controls whether transactions are broadcast (see Operating Modes above).

### Step 1 — Shadow Mode (Paper Trading)

Run the full pipeline — signal detection, x402 purchases, risk checks, TWAK signing — with transaction broadcast suppressed:

```bash
SHADOW_MODE=true npm run dev
```

Confirm before going live:

- Funding signals are detected on schedule
- x402 payments settle against the CMC funding feed
- The Survival Risk Engine never halts unexpectedly
- Synthetic `0xshadow_*` transaction hashes appear in the event stream

### Step 2 — Live Trading

```bash
npm run dev
```

The agent derives its wallet via TWAK, scans for funding signals, and on a qualifying signal runs the full pipeline through to a signed, broadcast PancakeSwap V2 transaction. Position monitoring runs continuously against the configured stop-loss / take-profit.

### Step 3 — Monitor

```bash
npm run dev:server     # dashboard API + WebSocket feed
cd ui && npm run dev    # dashboard UI
```

Watch for:

- The mode badge reading **LIVE** (or **SHADOW** during paper trading)
- Funding signals appearing in the event stream
- The Mission Control trade card updating with live PnL
- The Risk Shield panel staying green, with drawdown below the 15% cap

### Emergency Stop

- **Dashboard**: use the halt control in the Risk Shield panel
- **API**: `POST /api/halt` — immediately halts the Survival Risk Engine and returns the updated risk status
- **Terminal**: `Ctrl+C`

A halt is final for the session — it is by design not auto-resumable, in keeping with [`MANIFESTO.md`](MANIFESTO.md).

### Safety Rules

- Start with the smallest capital allocation you're comfortable losing
- Never bypass or reconfigure the Survival Risk Engine's hard limits ([`agent/src/risk/survival.ts`](agent/src/risk/survival.ts))
- Always validate in Shadow Mode before switching to Live Mode
- Verify every transaction hash on [BscScan](https://bscscan.com) before assuming a trade succeeded

---

## Quick Start

```bash
npm install
cp .env.template .env   # configure wallet, RPC, and x402 credentials

npm run dev              # start the agent
npm run dev:server       # start the dashboard API + WebSocket feed
cd ui && npm run dev     # start the dashboard UI
```

See [`OPERATIONS.md`](OPERATIONS.md) for full configuration, deployment, and operational details.

---

## Closing

**Premium Data. Local Signing. Autonomous Execution. Proven Survival.**

Most teams built trading bots.

We built an autonomous operator.

**VESPER.**
**Survive First. Profit Second.**
