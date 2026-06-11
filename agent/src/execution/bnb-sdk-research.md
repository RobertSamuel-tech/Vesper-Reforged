# BNB Chain Developer Tooling — Research

Research date: 2026-06-11
Method: inspected the real published `@bnb-chain/mcp@1.5.1` tarball
(`npm pack @bnb-chain/mcp`, extracted `package.json`, `dist/index.js`,
`README.md`), checked PyPI/GitHub for `bnbagent` / `bnb-chain/bnbagent-sdk`
(carried over from prior research session, re-confirmed package name/version),
and verified package existence/metadata via `npm view`.

This supersedes the BNB Chain section of `docs/sdk-analysis.md` with deeper
verification of points 1–4 below.

---

## 1. Does a TypeScript SDK exist?

**No — `@bnb-chain/mcp` is a TypeScript-*authored*, CJS-*bundled* MCP
server/CLI, not an importable SDK.**

Verified from `package.json` (real, downloaded via `npm pack`):

```json
{
  "name": "@bnb-chain/mcp",
  "version": "1.5.1",
  "main": "dist/index.js",
  "bin": { "bnbchain-mcp": "./dist/index.js" },
  "files": ["dist"],
  "build": "bun build src/*.ts --outdir dist --target node --format cjs"
}
```

- **No `"types"` field** and **no `"exports"` map** — no published `.d.ts`
  declarations.
- `dist/index.js` (the only file shipped) starts with `#!/usr/bin/env node`
  and ends with a self-invoking `main()` that starts either an SSE server or a
  stdio MCP server based on `process.argv` — it is **a CLI/server entrypoint,
  not a library**. Source is written in TypeScript (`src/*.ts`, per the build
  script and devDependency on `typescript`), but **only the bundled,
  type-stripped CJS output is published**.
- Dependencies confirm it's an MCP server build: `@modelcontextprotocol/sdk`,
  `express`, `cors`, `viem` (EVM interaction), `@bnb-chain/greenfield-js-sdk`,
  `@bnb-chain/reed-solomon`, `zod`.

**Conclusion**: There is **no TypeScript SDK** to `import` for BNB Chain
agent functionality. `@bnb-chain/mcp` is consumed by **running it** (via
`npx @bnb-chain/mcp@latest` or `bnbchain-mcp` binary) and talking to it over
the **MCP protocol** (stdio or SSE/HTTP). VESPER REFORGED would integrate with
it as an **external MCP server process**, not as an in-process module.

---

## 2. Does the MCP server expose agent lifecycle APIs?

**Yes — confirmed "ERC-8004 Agent tools" section, verified directly from
`README.md` inside the downloaded tarball:**

| Tool | Description (verbatim) |
| --- | --- |
| `register_erc8004_agent` | Register an agent on the ERC-8004 Identity Registry; returns agent ID |
| `set_erc8004_agent_uri` | Update the metadata URI for an existing ERC-8004 agent (owner only) |
| `get_erc8004_agent` | Get agent info (owner and tokenURI) from the Identity Registry |
| `get_erc8004_agent_wallet` | Get the verified payment wallet for an agent (for x402 / payments) |

Additional verified details:

- A dedicated **prompt** also exists: `how_to_register_mcp_as_erc8004_agent` —
  "Get guidance on registering an MCP server as an ERC-8004 agent."
- **Supported networks for ERC-8004 registration** (verbatim from README):
  "BSC (56), BSC Testnet (97), Ethereum (1), Sepolia (11155111), Base (8453),
  Base Sepolia (84532), Polygon (137), Polygon Amoy (80002), Arbitrum (42161),
  Arbitrum Sepolia (421614)" — i.e. **multi-chain**, not BSC-only, wherever the
  official ERC-8004 registry contract (`github.com/erc-8004/erc-8004-contracts`)
  is deployed.
- `agentURI` must point to a JSON metadata file following the **Agent Metadata
  Profile** (name, description, image, `services` incl. MCP endpoint) per
  `best-practices.8004scan.io`.
- Private key usage is scoped: "Private key is used only to sign the
  registration or update transaction and is not stored or logged."

**Conclusion**: agent lifecycle (register / read / update identity, resolve
payment wallet for x402) is a **first-class, documented MCP tool group** in
`@bnb-chain/mcp`. This directly complements `get_erc8004_agent_wallet`'s
explicit mention of x402 — i.e. this MCP server is designed to interoperate
with x402-paying counterparties (e.g. CoinMarketCap's x402 endpoints, see
`agent/src/signal/cmc-research.md`).

---

## 3. Are BSC transaction APIs exposed?

**Yes — extensive, confirmed tool list (verbatim names/descriptions from
README table)**:

**Read-only / chain queries**:
`get_block_by_hash`, `get_block_by_number`, `get_latest_block`,
`get_transaction`, `get_transaction_receipt`, `estimate_gas`,
`get_chain_info`, `get_supported_networks`, `resolve_ens`, `is_contract`,
`read_contract`, `get_erc20_token_info`, `get_native_balance`,
`get_erc20_balance`, `get_nft_info`, `check_nft_ownership`,
`get_erc1155_token_metadata`, `get_nft_balance`, `get_erc1155_balance`,
`get_address_from_private_key`

**State-changing (transaction execution)**:
`transfer_native_token`, `transfer_erc20`, `transfer_nft`,
`transfer_erc1155`, `approve_token_spending`, `write_contract`,
`confirm_transfer`

**Safety mechanism (verified, verbatim)**: transfer/payment tools use a
**preview-then-confirm** flow:
1. Calling e.g. `transfer_native_token` (without `skipConfirmation`) returns
   `{ preview: { toAddress, amount, network }, confirmToken, message }` and
   sends nothing.
2. Caller reviews, then calls `confirm_transfer` with `confirmToken` +
   `privateKey` to actually broadcast. `confirmToken` expires after 5 minutes.
3. Per-call bypass: pass `skipConfirmation: true`.
4. Server-wide bypass: set env var `BNBCHAIN_MCP_SKIP_TRANSFER_CONFIRMATION=true`.

**Networks**: "Supports BSC, opBNB, Greenfield, Ethereum, and other major
EVM-compatible networks" — exact list defined in `src/evm/chains.ts` (not
inspected; source file not included in the published npm tarball, which only
ships `dist/index.js`).

**Greenfield-specific tools** (file/object/payment-account management on BNB
Greenfield, verified from README table): `gnfd_get_bucket_info`,
`gnfd_list_buckets`, `gnfd_create_bucket`, `gnfd_delete_bucket`,
`gnfd_get_object_info`, `gnfd_list_objects`, `gnfd_upload_object`,
`gnfd_download_object`, `gnfd_delete_object`, `gnfd_create_folder`,
`gnfd_get_account_balance`, `gnfd_deposit_to_payment`,
`gnfd_withdraw_from_payment`, `gnfd_disable_refund`,
`gnfd_get_payment_accounts`, `gnfd_get_payment_account_info`,
`gnfd_create_payment`, `gnfd_get_payment_balance`.

**Conclusion**: full read + write BSC (and other EVM chain) transaction
support is exposed as MCP tools, with a built-in confirm-token safety flow for
fund-moving operations. **Configuration env vars** (verified): `PRIVATE_KEY`
(optional, signing key), `BNBCHAIN_MCP_SKIP_TRANSFER_CONFIRMATION`,
`LOG_LEVEL`, `PORT` (default 3001, for SSE mode). **`BSC_RPC_URL`-style RPC
override was not found** in the inspected files — **UNVERIFIED** whether RPC
endpoints are configurable vs. built-in defaults per network.

---

## 4. Is the Python `bnbagent` tool relevant?

**Potentially relevant for ERC-8004/ERC-8183, but architecturally separate
from this Node/TypeScript project.**

Re-confirmed from prior research (GitHub `bnb-chain/bnbagent-sdk`):

- **Package**: `bnbagent` on PyPI, v0.3.6, Python 3.10+, MIT license.
- **Purpose**: ERC-8004 agent identity registration (`ERC8004Agent`) and
  ERC-8183 agentic commerce (`ERC8183Client`, job create/fund/settle), plus
  `EVMWalletProvider` (keystore V3 wallet management) and `create_erc8183_app()`
  (FastAPI server factory).
- **No TypeScript/JavaScript code or `package.json`** exists in that
  repository — confirmed 100% Python.

**Relevance assessment**:

- `@bnb-chain/mcp`'s `register_erc8004_agent`/`get_erc8004_agent`/etc. tools
  **already cover the same ERC-8004 identity registry functionality** that
  `bnbagent`'s `ERC8004Agent` provides — and `@bnb-chain/mcp` is in the
  project's own stack (TS/MCP) rather than a separate Python runtime.
- `bnbagent`'s **ERC-8183 agentic commerce** (job escrow: create/fund/settle,
  `CommerceClient`, `RouterClient`, `PolicyClient`, `X402Signer`) has **no
  equivalent found in `@bnb-chain/mcp`** — if VESPER REFORGED needs on-chain
  job-escrow-style agent commerce (vs. simple x402 micropayments), `bnbagent`
  would need to run as a **separate Python service** (e.g. via
  `create_erc8183_app()` FastAPI server) that the Node agent calls over HTTP.
- **Recommendation**: treat `bnbagent` as **optional/out-of-scope** unless
  ERC-8183 job-escrow commerce is a hard requirement. For agent identity
  (ERC-8004) and all BSC transaction execution, `@bnb-chain/mcp` (already in
  the project's TS/MCP ecosystem) is sufficient and verified.

---

## Verified Imports / Usage Summary

```jsonc
// No "import" statement is verified — @bnb-chain/mcp has no library exports.
// Verified usage is via MCP client config (from README, verbatim):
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

```bash
# SSE/HTTP mode (verified flag from README)
npx -y @bnb-chain/mcp@latest --sse
# binds to PORT (default 3001), exposes /sse endpoint
```

---

## Risks & Unknowns

- **No published TypeScript types** for `@bnb-chain/mcp` — any in-process
  integration would require treating it as an opaque subprocess/MCP peer, not
  a typed library.
- **`src/evm/chains.ts`** (referenced for the supported-network list and
  presumably RPC endpoint configuration) is **not included in the published
  npm package** — only `dist/index.js` ships. Whether `BSC_RPC_URL` or similar
  env vars can override default RPC endpoints is **UNVERIFIED**.
- **SSE mode has no authentication** (explicitly warned in README) — if
  VESPER REFORGED runs `@bnb-chain/mcp` in SSE mode, it must add its own auth
  layer or keep it bound to localhost.
- **`get_erc8004_agent_wallet` ↔ x402 linkage** is named but its exact
  interaction with `@x402/evm`/`@x402/axios` (used for CMC, see
  `cmc-research.md`) was not demonstrated with a code example —
  **UNVERIFIED** end-to-end flow.
- **`bnbagent` (Python) ERC-8183 features have no TS equivalent** — if needed,
  introduces a second runtime/language into the project (out of scope for
  "do not modify application code" — flagged for future architecture decision
  only).
