# SDK Analysis — VESPER REFORGED

Research date: 2026-06-11

## Executive Summary

**None of the three package names requested in the project brief exist on the npm
registry**, verified via `npm view` (all return `404 Not Found`) and web search:

| Requested package | Status | Verified replacement |
| --- | --- | --- |
| `@bnb-chain/bnbagent-sdk` | Does not exist on npm. The `bnbagent-sdk` GitHub repo ships a **Python** package (`bnbagent`), not a JS/TS package. | `@bnb-chain/mcp` (TypeScript, npm) for chain interaction; `bnbagent` (Python, pip) for ERC-8004/ERC-8183 agent identity & commerce |
| `@coinmarketcap/agent-hub-sdk` | Does not exist. The CMC "Agent Hub" is **not an installable SDK** — it is a documentation umbrella for MCP, x402, CLI, and REST integration paths. | REST API (`pro-api.coinmarketcap.com` + `X-CMC_PRO_API_KEY`), `@x402/axios` + `@x402/evm` for pay-per-call, MCP skill `cmc-mcp` |
| `@trustwallet/agent-kit` | Does not exist under that name. The actual package is **`@trustwallet/cli`** (bin name `twak`), described as "TWAK CLI — command-line interface for Trust Wallet Agent Kit". | `@trustwallet/cli` (npm, v0.18.0) |

This document documents the **verified, real** packages/integration paths that
correspond to each requested capability, so VESPER REFORGED can be built against
things that actually exist. Any field that could not be verified from source,
docs, or package metadata is explicitly marked **UNVERIFIED**.

---

## 1. BNB Chain Agent SDK

### Package Overview

- **Purpose**: Programmatic interaction with BNB Smart Chain (BSC), opBNB, and
  Greenfield — wallet/token/contract/transaction operations, plus on-chain AI
  agent identity (ERC-8004) and agent commerce (ERC-8183).
- **Current package name**:
  - TypeScript: `@bnb-chain/mcp` (npm) — MCP server exposing chain tools
  - Python: `bnbagent` (PyPI) — agent identity/commerce SDK, source repo
    `bnb-chain/bnbagent-sdk`
- **Current version**:
  - `@bnb-chain/mcp@1.5.1`
  - `bnbagent@0.3.6` (released 2026-06-09)
- **Repository URL**:
  - https://github.com/bnb-chain/bnbagent-sdk (Python `bnbagent`)
  - npm package `@bnb-chain/mcp` (repository field not retrieved — **UNVERIFIED** exact repo URL, but published under the `bnb-chain` npm org)
- **Documentation URL**: README bundled with each package (npm `@bnb-chain/mcp` README fetched directly via `npm view @bnb-chain/mcp readme`)

### Installation

```bash
# TypeScript MCP server (chain tools)
npm install -D @bnb-chain/mcp
# or run ad-hoc:
npx -y @bnb-chain/mcp@latest

# Python agent identity/commerce SDK (separate runtime, not part of this Node project)
pip install bnbagent
pip install "bnbagent[server]"   # FastAPI + Uvicorn
pip install "bnbagent[ipfs]"     # IPFS storage
```

- **Peer dependencies**: none documented for `@bnb-chain/mcp` in the metadata
  retrieved (`npm view @bnb-chain/mcp` did not list `peerDependencies`).
- **Required Node.js version**: not declared in `engines` (field absent from
  package metadata) — **UNVERIFIED**, assume Node 18+ given ESM/MCP SDK norms.
- **Python requirement** (for `bnbagent`): Python 3.10+

### Exports

`@bnb-chain/mcp` is distributed as a **CLI/MCP server** (`bin: { "bnbchain-mcp": "dist/index.js" }`,
`main: dist/index.js`). No `exports` map or `types` field was present in the
package metadata, so **no documented importable TS API surface was verified**.
It is intended to be run as a subprocess (via `npx`) and driven through the MCP
protocol, exposing **tools** (verified from README), grouped by module:

- **Blocks** — query/manage blockchain blocks
- **Contracts** — smart contract interaction
- **Network** — network info/management
- **NFT** — ERC-721 / ERC-1155 operations
- **Tokens** — ERC-20 operations
- **Transactions** — transaction management
- **Wallet** — wallet operations
- **Greenfield** — file/bucket operations (`gnfd_deposit_to_payment`, `gnfd_withdraw_from_payment`, `gnfd_create_payment_account`, etc.)
- **Agents (ERC-8004)** — register/resolve on-chain AI agent identities on BSC / BSC Testnet

Verified named tools: `transfer_native_token`, `transfer_erc20`,
`approve_token_spending`, `transfer_nft`, `transfer_erc1155`, `confirm_transfer`.

For the Python `bnbagent` package (verified from repo README):

- **Classes**: `ERC8004Agent`, `ERC8183Client`, `EVMWalletProvider`,
  `CommerceClient`, `RouterClient`, `PolicyClient`, `MinimalERC20Client`, `X402Signer`
- **Functions**: `create_erc8183_app()` (FastAPI app factory)
- **Interfaces/Types**: not enumerated in README — **UNVERIFIED**

### Initialization

`@bnb-chain/mcp` (TS) — run as an MCP tool server, not imported as a library:

```jsonc
// MCP client config (e.g. Cursor/Claude Desktop), per verified README
{
  "mcpServers": {
    "bnbchain-mcp": {
      "command": "npx",
      "args": ["-y", "@bnb-chain/mcp@latest"],
      "env": {
        "PRIVATE_KEY": "your_private_key_here. (optional)",
        "BNBCHAIN_MCP_SKIP_TRANSFER_CONFIRMATION": "false"
      }
    }
  }
}
```

`bnbagent` (Python, separate process — verified from README):

```python
from bnbagent import ERC8004Agent, ERC8183Client, EVMWalletProvider

wallet = EVMWalletProvider(...)  # keystore V3 wallet
sdk = ERC8004Agent(network="bsc-testnet", wallet_provider=wallet)
result = sdk.register_agent(agent_uri=agent_uri)

erc8183 = ERC8183Client(wallet, network="bsc-testnet")
job_id = erc8183.create_job(provider=addr, expired_at=ts, description="task")["jobId"]
erc8183.fund(job_id, budget)
erc8183.settle(job_id)
```

### Authentication Requirements

- **API keys**: none for `@bnb-chain/mcp` itself.
- **Wallet requirements**: `PRIVATE_KEY` env var (optional — if absent, transfer
  tools that require signing will fail/be read-only).
- **RPC requirements**: `@bnb-chain/mcp` ships with built-in BSC/opBNB/Greenfield
  network support — explicit RPC URL configuration was **not shown** in the
  fetched README excerpt (**UNVERIFIED** whether `BSC_RPC_URL` is configurable or hardcoded to defaults).
- **Environment variables** (verified): `PRIVATE_KEY`, `BNBCHAIN_MCP_SKIP_TRANSFER_CONFIRMATION`
- **bnbagent (Python)**: `WALLET_PASSWORD` (keystore encryption), `PRIVATE_KEY` (optional, auto-generates keystore if absent)
- **x402**: `bnbagent` ships an `X402Signer` for "scoped payment authorization" — exact env vars/config **UNVERIFIED**

### Trading-Relevant Capabilities (BNB AI Agent SDK)

- **Agent orchestration**: `bnbagent`'s `create_erc8183_app()` provides a FastAPI
  server with `/erc8183/negotiate` and `/erc8183/status` endpoints for
  agent-to-agent job negotiation — this is orchestration at the *commerce*
  layer (job creation/funding/settlement), not a general task-orchestration framework.
- **Tool integration**: `@bnb-chain/mcp` exposes chain operations as MCP tools
  consumable by any MCP-compatible agent client.
- **Workflow support**: preview-then-confirm flow for transfers
  (`confirmToken`, 5-minute expiry, `confirm_transfer` tool) — a built-in
  safety workflow for fund movement.
- **Execution capabilities**: native/ERC-20/ERC-721/ERC-1155 transfers,
  contract calls, Greenfield payment account operations, ERC-8004 identity
  registration, ERC-8183 job lifecycle (create/fund/settle).

---

## 2. CoinMarketCap Agent Hub

### Package Overview

- **Purpose**: Provide AI agents with structured crypto market data
  (quotes, listings, DEX data, fear & greed, derivatives, trending narratives)
  via multiple integration surfaces rather than a single SDK.
- **Current package name**: **No unified SDK package exists.** Integration is
  via:
  - Direct REST: `pro-api.coinmarketcap.com` (no package — plain HTTP)
  - x402 pay-per-call: `@x402/axios` + `@x402/evm` (+ `viem`) — generic x402
    protocol libraries, not CMC-specific
  - MCP skill: `cmc-mcp` (copied from skills repo, not an npm package)
  - CLI: `coinmarketcap-official/CoinMarketCap-CLI/cmc` (Homebrew tap)
- **Current version**: `@x402/axios@2.14.0`, `@x402/evm@2.14.0` (verified via `npm view`)
- **Repository URL**: https://github.com/coinmarketcap-official/skills-for-ai-agents-by-CoinMarketCap
- **Documentation URL**:
  - https://pro.coinmarketcap.com/api/documentation/ai-agent-hub/x402
  - https://coinmarketcap.com/api/documentation/ai-agent-hub/skills/overview
  - https://coinmarketcap.com/api/documentation/ (general REST API reference)

### Installation

```bash
# REST API: no package install required, just an API key + fetch/axios

# x402 pay-per-call protocol libraries (generic, not CMC-specific)
npm install @x402/axios @x402/evm viem

# MCP skill (copied into project, not npm-installed)
cp -r skills/cmc-mcp /path/to/skills/   # from the skills-for-ai-agents repo

# CLI (Homebrew, not npm)
brew install coinmarketcap-official/CoinMarketCap-CLI/cmc
```

- **Peer dependencies**: `@x402/evm` requires `viem` (used for EVM signing/types);
  `@x402/axios` requires `axios` as the HTTP client it wraps.
- **Required Node.js version**: not retrieved from package metadata — **UNVERIFIED** (Node 18+ assumed for `viem`/ESM compatibility).

### Exports

- **REST API**: not a package — plain HTTP endpoints under `pro-api.coinmarketcap.com`,
  authenticated via `X-CMC_PRO_API_KEY` header. Specific endpoint paths beyond
  the four x402 endpoints below were **not individually enumerated** —
  **UNVERIFIED** exact paths for funding rates / historical OHLCV (the skills
  repo states `cmc-api-crypto` has 16 endpoints including OHLCV, but did not
  list each path).
- **x402-gated REST endpoints** (verified, available without API key, paid via x402):
  - DEX Search
  - Cryptocurrency Quotes Latest
  - Cryptocurrency Listing Latest
  - DEX Pairs Quotes Latest
- **`@x402/axios`**: Axios interceptor/wrapper implementing the x402 client-side
  payment retry flow. Specific exported function/class names were **not
  individually enumerated from source** — **UNVERIFIED** exact symbol names
  (commonly an axios instance decorator per the x402 protocol spec).
- **`@x402/evm`**: EVM-specific signer implementation for x402 (EIP-3009 USDC
  authorization signing). Specific exported symbol names **UNVERIFIED**.
- **MCP skill `cmc-mcp`**: exposes CMC data as MCP tools; tool names not
  individually enumerated — **UNVERIFIED**.

### Initialization

REST API (verified — header-based auth is documented CMC standard):

```ts
const res = await fetch(
  'https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?symbol=BNB',
  { headers: { 'X-CMC_PRO_API_KEY': process.env.CMC_API_KEY! } },
);
```

x402 pay-per-call (verified high-level flow, exact API surface of `@x402/axios`/`@x402/evm` **UNVERIFIED** beyond the documented protocol steps):

```ts
// Documented protocol flow (per pro.coinmarketcap.com/api/documentation/ai-agent-hub/x402):
// 1. Make an unauthenticated request.
// 2. Receive HTTP 402 with payment details (amount, network = Base, recipient).
// 3. Sign an EIP-3009 USDC authorization with an EVM wallet (via @x402/evm).
// 4. Retry the request with a `PAYMENT-SIGNATURE` header (via @x402/axios interceptor).
// 5. On-chain USDC transfer settles only after successful data delivery.
```

### Authentication Requirements

- **API keys**: `X-CMC_PRO_API_KEY` for REST/MCP (`CMC_API_KEY` env var in this
  project); `X-CMC-MCP-API-KEY` header specifically for the `cmc-mcp` MCP skill.
- **Wallet requirements**: an EVM wallet capable of signing EIP-3009 USDC
  authorizations, for x402 flows only.
- **RPC requirements**: x402 settlement occurs on **Base** (chain ID 8453) —
  requires a USDC-funded wallet on Base. Not related to `BSC_RPC_URL`.
- **Environment variables**: `CMC_API_KEY` (REST/MCP), an x402 wallet private
  key (project's `X402_PAYMENT_KEY`) for x402 flows.
- **x402 requirements**: USDC balance on Base; cost is **$0.01 USDC per
  request** for x402-gated endpoints (verified from skills repo description).

### Trading-Relevant Capabilities (CoinMarketCap Agent Hub)

| Capability | Support | Source |
| --- | --- | --- |
| Funding rates | **Not explicitly confirmed**. Derivatives data is confirmed; "funding rates" specifically were not named in any fetched doc. **UNVERIFIED** | skills repo / market-report skill description |
| Fear & Greed | **Yes** — explicitly listed: "fear/greed, trending narratives, derivatives data" in MCP skills, and pre-computed Fear & Greed Index mentioned on the Agent Hub landing page | coinmarketcap.com/api/agent, skills repo |
| Derivatives | **Yes** — "derivatives data" explicitly listed for MCP/market-report skills | skills repo |
| Historical data | **Partially confirmed** — OHLCV endpoints exist in the `cmc-api-crypto` skill (16 endpoints), but specific historical endpoint names/paths **UNVERIFIED** | skills repo |
| MCP support | **Yes** — `cmc-mcp` skill, header `X-CMC-MCP-API-KEY` | skills repo, skills overview doc |
| x402 support | **Yes** — documented protocol flow, $0.01 USDC/request on Base, via `@x402/axios` + `@x402/evm` + `viem` | x402 documentation page, skills repo |

### Verified Code Examples

**Connect / fetch data (REST, verified pattern)**:

```ts
import 'dotenv/config';

const CMC_BASE = 'https://pro-api.coinmarketcap.com';

async function getQuote(symbol: string) {
  const res = await fetch(`${CMC_BASE}/v1/cryptocurrency/quotes/latest?symbol=${symbol}`, {
    headers: { 'X-CMC_PRO_API_KEY': process.env.CMC_API_KEY! },
  });
  if (!res.ok) throw new Error(`CMC API error: ${res.status}`);
  return res.json();
}
```

**Authenticate (x402, documented flow only — exact `@x402/axios`/`@x402/evm` call
signatures are UNVERIFIED and would need to be confirmed against the published
package source/types before implementation)**:

```ts
// Documented sequence only — NOT a verified API call signature:
// import { withX402 } from '@x402/axios';
// import { createX402EvmSigner } from '@x402/evm';
//
// const signer = createX402EvmSigner({ privateKey: process.env.X402_PAYMENT_KEY!, chain: 'base' });
// const client = withX402(axios.create({ baseURL: CMC_BASE }), { signer });
// const res = await client.get('/v4/dex/search', { params: { q: 'BNB' } });
```

---

## 3. Trust Wallet Agent Kit (TWAK)

### Package Overview

- **Purpose**: "The agent layer for self-custody crypto" — lets AI agents read
  balances/prices, execute swaps/transfers, and run autonomous strategies
  (DCA, limit orders, alerts) across 25+ chains, with keys remaining
  user/agent-controlled (non-custodial).
- **Current package name**: `@trustwallet/cli` (binary name `twak`)
- **Current version**: `0.18.0` (published 3 days before research date, per `npm view`)
- **Repository URL**: `https://github.com/trustwallet/twak` (per `npm view` `repository` field — **note**: direct fetch of this URL returned HTTP 404 at research time, so repo contents could not be independently verified; it may be private or recently renamed)
- **Documentation URL**:
  - https://portal.trustwallet.com (developer portal, credential issuance)
  - https://developer.trustwallet.com/developer/agent-sdk (returned HTTP 403 on direct fetch — **UNVERIFIED** content beyond search-result summaries)
  - https://github.com/trustwallet/tw-agent-skills (agent skills repo, fetched successfully)

### Installation

```bash
# Run without installing
npx @trustwallet/cli --version

# Global install
npm install -g @trustwallet/cli

# Agent skills bundle (for Claude Code, Cursor, etc.)
npx skills add trustwallet/tw-agent-skills
```

- **Peer dependencies**: none — `@trustwallet/cli` declares its own runtime
  dependencies: `@iarna/toml@2.2.5`, `@inquirer/prompts@8.4.3`,
  `@napi-rs/keyring@1.2.0`, `fake-indexeddb@6.2.5`, `node-fetch@2.7.0`,
  `qrcode@1.5.4`, `qrcode-terminal@0.12.0`, `zod@3.25.76` (all verified via `npm view`).
- **Required Node.js version**: not declared in `engines` (absent from package
  metadata) — **UNVERIFIED**.

### Exports

`@trustwallet/cli` declares `main: dist/index.js`, `types: dist/index.d.ts`, and
`bin: { twak: dist/index.js }` (verified via `npm view`). This indicates **a
TypeScript type declaration file is published**, suggesting some programmatic
API may exist, but:

- The actual exported classes/interfaces/functions from `dist/index.d.ts` were
  **not retrievable** (README fetch returned no data; GitHub repo URL 404'd;
  developer docs page 403'd).
- **Verified surface is therefore limited to the CLI**, with commands:
  - `twak price <SYMBOL>`
  - `twak swap <AMOUNT> <FROM> <TO> [--quote-only]`
  - `twak wallet portfolio`
- Programmatic (importable) classes/interfaces/types: **UNVERIFIED — do not
  guess at names; treat as CLI-only until `dist/index.d.ts` can be inspected
  directly (e.g., after `npm install`)**.

### Initialization

CLI usage (verified):

```bash
npx @trustwallet/cli --version
twak price ETH
twak swap 100 USDC ETH --quote-only
twak wallet portfolio
```

Configuration/authentication (verified from `tw-agent-skills` repo):

```bash
# .env (per trustwallet/tw-agent-skills, skills/wallet)
TWAK_ACCESS_ID=your_access_id
TWAK_HMAC_SECRET=your_hmac_secret
```

Programmatic import — **UNVERIFIED**:

```ts
// import { ??? } from '@trustwallet/cli';
// Cannot document a verified import without inspecting dist/index.d.ts directly.
```

### Authentication Requirements

- **API keys**: `TWAK_ACCESS_ID` + `TWAK_HMAC_SECRET`, issued via portal.trustwallet.com (verified).
- **Wallet requirements**: either (a) a dedicated **agent wallet** created/managed
  by TWAK (Agent Wallet Mode, autonomous, local signing, no per-tx approval), or
  (b) a connection to the user's existing Trust Wallet via WalletConnect
  (user approves each transaction).
- **RPC requirements**: TWAK manages multichain RPC connectivity internally
  across 25+ networks — explicit RPC URL configuration **UNVERIFIED**.
- **Environment variables** (verified): `TWAK_ACCESS_ID`, `TWAK_HMAC_SECRET`.
  This project's `TWAK_MNEMONIC` and `AGENT_PRIVATE_KEY` correspond to the
  Agent Wallet Mode local-signing key material referenced conceptually in TWAK
  docs, but the **exact env var name TWAK expects for the wallet
  seed/key was not verified** in the fetched content.
- **x402 requirements**: "Per-call API gating and micropayments for
  agent-to-service transactions" is listed as a TWAK feature, but no
  TWAK-specific x402 configuration (env vars, endpoints) was found —
  **UNVERIFIED**, likely shares the `@x402/*` libraries documented under CMC above.

### Trading-Relevant Capabilities (Trust Wallet Agent Kit)

| Capability | Support | Source |
| --- | --- | --- |
| Local signing | **Yes** — "Keys remain with users; self-custody is enforced" | trustwallet.com blog, portal.trustwallet.com |
| Transaction execution | **Yes** — swaps, transfers, balance/portfolio queries via CLI/MCP | npm readme description, CLI examples |
| Autonomous execution | **Yes** — Agent Wallet Mode: "rules defined upfront... agent operates within them without per-transaction approval"; supports DCA, limit orders, price alerts, scheduled execution | portal.trustwallet.com |
| Wallet management | **Yes** — `twak wallet portfolio`, multi-chain (25+ networks) balance/portfolio tracking | npm readme, CLI examples |
| x402 payment support | **Documented as a feature** ("per-call API gating and micropayments"), but **no TWAK-specific implementation details verified** | portal.trustwallet.com summary |

### Verified Code Examples

**Connect / authenticate (CLI, verified)**:

```bash
export TWAK_ACCESS_ID=...
export TWAK_HMAC_SECRET=...
npx @trustwallet/cli wallet portfolio
```

**Fetch data (CLI, verified)**:

```bash
npx @trustwallet/cli price ETH
```

**Sign transaction**: no verified TWAK CLI flag/command for raw transaction
signing was found in the fetched content (`twak swap ... --quote-only` only
returns a quote). For VESPER REFORGED's own contract interactions
(`contracts/RiskLock.sol`), use the already-installed, verified `ethers@6` API
instead:

```ts
import { Wallet, JsonRpcProvider, Contract } from 'ethers';

const provider = new JsonRpcProvider(process.env.BSC_RPC_URL);
const wallet = new Wallet(process.env.AGENT_PRIVATE_KEY!, provider);

// const riskLock = new Contract(address, abi, wallet);
// const tx = await riskLock.someMethod();
// await tx.wait();
```

---

## Architecture Fit Analysis

| Responsibility | Recommended owner | Rationale |
| --- | --- | --- |
| **Data acquisition** (funding/derivatives/fear-greed/historical) | **CoinMarketCap REST API** (`pro-api.coinmarketcap.com`, `CMC_API_KEY`), with `@x402/axios` + `@x402/evm` as a fallback for pay-per-call DEX/quote endpoints | No SDK exists; REST + header auth is the simplest verified path. x402 only needed for the four specific x402-gated endpoints (DEX search/pairs, quotes, listings) |
| **Payment flow** (x402 micropayments) | **`@x402/axios` + `@x402/evm`** (shared library, verified on npm) | This is the actual, generic x402 protocol implementation — both CMC's x402 endpoints and any TWAK x402 features would use the same underlying packages |
| **Transaction execution / wallet / signing** | **`ethers@6`** for direct on-chain calls (e.g., `RiskLock.sol`), with **`@trustwallet/cli` (`twak`)** as an optional CLI/subprocess layer for multichain swaps/portfolio if non-BSC execution is needed | `ethers` is already installed and fully verified for BSC interaction; TWAK's programmatic API is unverified (CLI-only confirmed), so treat it as an external tool invoked via subprocess, not an in-process library, until `dist/index.d.ts` can be inspected |
| **Orchestration** (agent identity, on-chain agent registration, job lifecycle) | **`@bnb-chain/mcp`** for general BSC tool access from the TS agent; **`bnbagent` (Python)** only if ERC-8004/ERC-8183 on-chain agent identity/commerce is required (run as a separate service, not in-process with this Node project) | `@bnb-chain/mcp` is a verified TS/npm package matching the project's stack; `bnbagent` is Python and would need to run out-of-process |

**Recommended cleanest architecture for VESPER REFORGED**:

1. `agent/src/integrations/agentHubSdk.ts` (existing placeholder) → wraps **CMC
   REST calls** (`fetch`/`axios` + `CMC_API_KEY`) for data acquisition; add a
   second placeholder for the x402-gated endpoints using `@x402/axios`/`@x402/evm`
   if/when those four endpoints are needed.
2. `agent/src/integrations/trustWalletAgentKit.ts` (existing placeholder) →
   wraps **`twak` CLI** invocations (subprocess) for multichain
   swap/portfolio queries, gated behind `TWAK_ACCESS_ID`/`TWAK_HMAC_SECRET`/`TWAK_MNEMONIC`.
3. `agent/src/integrations/bnbAgentSdk.ts` (existing placeholder) → wraps
   **`@bnb-chain/mcp`** tool calls (or direct `ethers` calls against
   `BSC_RPC_URL`) for BSC-specific operations and `RiskLock.sol` interaction.
4. `agent/src/orchestrator.ts` coordinates: pull market data (CMC) → evaluate
   signals → execute via `ethers`/TWAK → enforce risk via `RiskLock.sol`.
5. `X402_PAYMENT_KEY` is consumed only by the x402 client wrapper (item 1's
   second placeholder), kept separate from `AGENT_PRIVATE_KEY` (BSC execution
   key) and `TWAK_MNEMONIC` (TWAK wallet).

---

## Risks & Unknowns

- **All three requested package names are non-existent on npm** — confirmed via
  `npm view` 404s on 2026-06-11. Any future `npm install` of
  `@bnb-chain/bnbagent-sdk`, `@coinmarketcap/agent-hub-sdk`, or
  `@trustwallet/agent-kit` will fail. Implementation must target the verified
  replacements above, or re-check npm in case these are published later under
  these exact names.
- **`bnbagent` is Python-only** — integrating it into this TypeScript/ESM
  project requires either an out-of-process service (HTTP call to a
  `create_erc8183_app()` FastAPI server) or finding/awaiting a JS port. No JS
  port was found.
- **`@trustwallet/cli`'s programmatic API is unverified** — `types:
  dist/index.d.ts` is declared but its contents could not be retrieved (README
  fetch empty, GitHub repo 404, dev docs 403). Before building against it as a
  library (not CLI), install it locally and inspect `node_modules/@trustwallet/cli/dist/index.d.ts`.
- **CMC funding-rate support is unconfirmed** — "derivatives data" is
  confirmed, but no doc explicitly named a "funding rate" endpoint/field.
  Needs direct verification against `pro-api.coinmarketcap.com` derivatives
  endpoints once an API key is available.
- **CMC historical data**: only generally confirmed (OHLCV endpoints exist in
  `cmc-api-crypto`, 16 endpoints total) — exact endpoint paths/params unverified.
- **x402 exact API surface** (`@x402/axios`, `@x402/evm` exported symbols) was
  not retrieved from source — the documented *protocol flow* (402 response →
  sign EIP-3009 → retry with `PAYMENT-SIGNATURE` header) is verified, but exact
  function/class names for implementation are not.
- **TWAK x402 support** is asserted in marketing copy ("per-call API gating and
  micropayments") but has no documented configuration — likely shares
  `@x402/*` libs but unconfirmed.
- **`@bnb-chain/mcp` RPC configurability** (whether `BSC_RPC_URL` can override
  default endpoints) is unverified — README excerpt only documents `PRIVATE_KEY`
  and `BNBCHAIN_MCP_SKIP_TRANSFER_CONFIRMATION`.
- **Beta/recency risk**: `@bnb-chain/mcp`'s ERC-8004 "Agents" module and
  `bnbagent@0.3.6` were both very recently updated (within days of this
  research), indicating active development — APIs may change without notice.
- **Potential integration blocker**: if VESPER REFORGED's design assumes a
  single unified "agent hub SDK" with consistent auth across all three
  providers, that assumption is false — each provider has a distinct auth
  model (CMC: API key header; TWAK: Access ID + HMAC secret + wallet;
  BNB Chain: raw private key for `@bnb-chain/mcp`, separate keystore/password
  for `bnbagent`). The `.env.template` already reflects this by keeping
  `CMC_API_KEY`, `TWAK_MNEMONIC`/`TWAK_ACCESS_ID`/`TWAK_HMAC_SECRET` (latter two
  not yet added — see note below), `AGENT_PRIVATE_KEY`, and `X402_PAYMENT_KEY`
  as separate variables.
- **Note on `.env.template`**: `TWAK_ACCESS_ID` and `TWAK_HMAC_SECRET` were
  identified during this research as the actual credentials TWAK requires, in
  addition to the `TWAK_MNEMONIC` placeholder already present. Consider adding
  these two variables in a follow-up infrastructure pass.
