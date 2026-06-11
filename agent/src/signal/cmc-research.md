# CoinMarketCap API — Funding Rate & x402 Research

Research date: 2026-06-11
Method: fetched `coinmarketcap.com/api/`, the Pro API reference
endpoint-overview, and the **Derivatives** and **Fear & Greed** reference
pages directly; verified `@x402/axios`, `@x402/evm`, `@x402/core` package
metadata via `npm view`.

This supersedes the "funding rates UNVERIFIED" / "x402 exact API surface
UNVERIFIED" notes in `docs/sdk-analysis.md` for the specific questions below.

---

## 1. Is funding rate data available via REST?

**Yes — confirmed, with exact endpoint paths**, from the
**Derivatives** category of the Pro API reference
(`coinmarketcap.com/api/documentation/pro-api-reference/derivatives`):

| Endpoint | Method | Description (verbatim) | Funding rate? |
| --- | --- | --- | --- |
| `/v5/exchange/derivatives/list` | GET | "Returns the list of derivatives exchanges CoinMarketCap tracks, sorted by 24-hour derivative volume in descending order" | Includes open interest + derivative volume, not per-pair funding rate |
| `/v5/exchange/derivatives/market-pairs/list/latest` | GET | "Returns all active derivative market pairs that CoinMarketCap tracks for a given exchange" | **Yes** — "funding rate, open interest, and index basis included" |
| `/v5/cryptocurrency/derivatives/market-pairs/list/latest` | GET | "Returns all active derivative market pairs that CoinMarketCap tracks for a given cryptocurrency, across exchanges" | **Yes** — "funding rate and open interest data provided" |

**Plan tier**: all three endpoints are stated to be **"available across all
API plan tiers (Free through Enterprise) with 60-second cache updates"** —
i.e. funding rate data does **not** require a paid plan.

**Authentication**: standard CMC Pro API — `X-CMC_PRO_API_KEY` header against
`https://pro-api.coinmarketcap.com` (this project's `CMC_API_KEY` env var).

**Example (verified endpoint shape, illustrative request only)**:

```ts
const res = await fetch(
  'https://pro-api.coinmarketcap.com/v5/cryptocurrency/derivatives/market-pairs/list/latest?symbol=BTC',
  { headers: { 'X-CMC_PRO_API_KEY': process.env.CMC_API_KEY! } },
);
// response includes funding_rate and open_interest fields per market pair
// (exact JSON field names/shape NOT individually enumerated from a live
// response — UNVERIFIED field-level schema; path and "funding rate included"
// claim are verified from the doc page itself)
```

---

## 2. Is x402 required for funding rate access?

**No.** The funding-rate-bearing derivatives endpoints
(`/v5/exchange/derivatives/market-pairs/list/latest` and
`/v5/cryptocurrency/derivatives/market-pairs/list/latest`) are part of the
**standard Pro API**, gated only by `X-CMC_PRO_API_KEY`, and explicitly
**"available across all API plan tiers (Free through Enterprise)"**.

x402 (pay-per-call via USDC on Base) is a **separate, optional access path**
documented at
`pro.coinmarketcap.com/api/documentation/ai-agent-hub/x402`, and — per prior
research — is scoped to **only four specific endpoints**:

- DEX Search
- Cryptocurrency Quotes Latest
- Cryptocurrency Listing Latest
- DEX Pairs Quotes Latest

**None of these four x402-gated endpoints are the derivatives/funding-rate
endpoints.** Funding rate data is reachable with a normal (even free-tier) API
key via standard header authentication.

**Fear & Greed Index** (related market-intelligence data, for completeness):
confirmed endpoints `GET /v3/fear-and-greed/latest` and
`GET /v3/fear-and-greed/historical` (the historical endpoint documented as
available on "Basic, Startup, Hobbyist, Standard, Professional, and
Enterprise" — **note: "Free" tier was not listed for this endpoint**, unlike
the derivatives endpoints — **UNVERIFIED** whether Free tier can access Fear &
Greed). Both require `X-CMC_PRO_API_KEY`. This is **not** an x402 endpoint
either.

**Conclusion**: for VESPER REFORGED's funding-rate signal acquisition, **plain
REST + `CMC_API_KEY`** is sufficient. `@x402/axios`/`@x402/evm` are only
needed if the agent later consumes the four x402-gated endpoints listed above
(DEX search/quotes/listings) — not for funding rates.

---

## 3. Exact `@x402` package(s) for EVM payments

Verified via `npm view` (real, published packages):

| Package | Version | Description | Role |
| --- | --- | --- | --- |
| `@x402/core` | 2.14.0 | (base library — shared by both below) | Core x402 protocol types/logic |
| `@x402/axios` | 2.14.0 | "x402 Payment Protocol" | Axios client wrapper implementing the 402→pay→retry flow |
| `@x402/evm` | 2.14.0 | "x402 Payment Protocol EVM Implementation" | **EVM-specific signer** for x402 (EIP-3009/Permit2-style payment authorization) |

**Dependency graph (verified via `npm view <pkg> dependencies
peerDependencies`)**:

```jsonc
// @x402/axios
{
  "dependencies": { "@x402/core": "~2.14.0" },
  "peerDependencies": { "axios": "^1.7.9" }
}

// @x402/evm
{
  "dependencies": { "viem": "^2.48.11", "zod": "^3.24.2", "@x402/core": "~2.14.0" }
}
```

**Exact package for EVM payments**: **`@x402/evm`** (handles signing the
payment authorization on an EVM chain — Base, per CMC's x402 docs), used
together with **`@x402/axios`** (handles the HTTP 402 retry flow) and their
shared **`@x402/core`** dependency. `@x402/evm` itself depends on `viem`
(^2.48.11) for EVM primitives.

**Install command** (verified from prior research, consistent with dependency
graph above):

```bash
npm install @x402/axios @x402/evm viem
```

(`axios` itself is a peer dependency of `@x402/axios` and would also need to
be present — `axios@^1.7.9`.)

**Specific exported symbols** (e.g. a `createX402EvmSigner`-style function or
an axios interceptor factory) were **not retrieved from source** in this
research pass — **UNVERIFIED** exact function/class names. Confirming these
would require `npm pack @x402/axios @x402/evm` and inspecting their
`dist/**/*.d.ts`, analogous to the `twak` research in
`agent/src/execution/twak-research.md`.

---

## Summary Table

| Question | Answer | Confidence |
| --- | --- | --- |
| Funding rate via REST? | **Yes** — `/v5/exchange/derivatives/market-pairs/list/latest`, `/v5/cryptocurrency/derivatives/market-pairs/list/latest` | Verified (doc page) |
| Free tier access to funding rate endpoints? | **Yes** — "Free through Enterprise" | Verified (doc page) |
| x402 required for funding rates? | **No** | Verified (scope of x402 is 4 unrelated endpoints) |
| EVM x402 package | **`@x402/evm`** (+ `@x402/axios`, `@x402/core`, `viem`) | Verified (`npm view`) |
| Exact `@x402/*` exported symbols | UNVERIFIED | Needs tarball inspection |
| Fear & Greed Free-tier access | UNVERIFIED | Doc lists tiers excluding "Free" |

---

## Risks & Unknowns

- **Field-level JSON schema** of the derivatives endpoints (exact key names
  for funding rate, e.g. `funding_rate` vs `fundingRate`, units, interval) was
  **not verified against a live response** — only the doc page's prose claims
  were confirmed.
- **`@x402/axios` / `@x402/evm` exported API surface** is unverified beyond
  package metadata (deps/peerDeps) — symbol names for building a payment
  client are not yet confirmed.
- **Fear & Greed Free-tier availability** is ambiguous — the historical
  endpoint's plan list omitted "Free" while the derivatives endpoints
  explicitly included it; this could mean Fear & Greed requires a paid plan,
  or simply that the doc page is incomplete.
- **Rate limits / cache freshness**: derivatives endpoints are cached for 60
  seconds — acceptable for funding-rate-flip signal scanning at typical
  funding-interval timescales (funding rates usually update every 1–8 hours on
  most exchanges), but worth confirming against the actual update cadence of
  CMC's derivatives data versus the underlying exchanges' funding intervals.
