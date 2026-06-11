# TWAK (`@trustwallet/cli`) Command Matrix — v0.18.0

Verification date: 2026-06-11
Method: `npx --yes @trustwallet/cli@0.18.0 <command> [subcommand] --help`,
run directly against the real published CLI binary (not static `.d.ts`
inspection). Supersedes the "UNVERIFIED" flags/schema notes for `x402` and
`erc8004` in `agent/src/execution/twak-research.md`.

All commands below accept `--json` (verified per-command from `--help`
output, not assumed globally) for machine-readable output.

---

## Architecture note (read first)

**The `twak` CLI operates on its own internally-managed wallet** (created via
`twak wallet create`, encrypted with `--password` / `TWAK_WALLET_PASSWORD`,
optionally stored in the OS keychain). No command in the surface below
accepts a `--mnemonic` or `--private-key` flag, and `wallet` has no `import`
subcommand.

This means: `TWAKExecutor`'s **ethers-direct methods** (`getBalance`,
`approveToken`, transaction signing) operate on the wallet derived from the
`mnemonic` passed to the constructor, while the **CLI-wrapper methods**
(`x402*`, `erc8004*`) operate on whatever wallet the installed `twak` binary
is separately configured with. **These are two independent key materials
unless the operator deliberately configures both to the same key.** This is
documented as a risk below and in `twak.ts`.

---

## Verified commands

### `twak x402 quote <url> [options]` — VERIFIED

```
Options:
  --method <method>  HTTP method (default: "GET")
  --body <json>      Request body (JSON string)
  --json             JSON output
```
Read-only, no wallet required. Previews payment options for an x402-gated
endpoint without signing.

### `twak x402 request <url> [options]` — VERIFIED

```
Options:
  --method <method>                 HTTP method (default: "GET")
  --body <json>                     Request body (JSON string)
  --max-payment <atomic>            Max payment to auto-approve (atomic units)
  --prefer-network <network>        Restrict route to a chain (e.g. "base", "bsc", "eip155:8453")
  --prefer-method <method>          "eip3009" or "permit2-exact"
  --prefer-asset <address-or-name>  Restrict route to this asset
  --yes                             Skip confirmation, auto-approve up to --max-payment
  --auto-approve                    For Permit2: skip approval prompt, broadcast approve(Permit2, MAX)
  --password <password>             Wallet password (falls back to keychain / TWAK_WALLET_PASSWORD)
  --json                            JSON output
```
Signs and submits an x402 payment authorization (EIP-3009 or Permit2)
against the **CLI's own configured wallet**, then makes the HTTP request.

### `twak x402 info [options]` — VERIFIED

```
Options:
  --json   (not shown in help, but top-level x402 commands all support it; treat as UNVERIFIED for this specific subcommand)
```
Actual verified output: `Usage: twak x402 info [options]` with only
`-h, --help` listed — **`--json` flag NOT confirmed for `x402 info`**
(unlike `quote`/`request`, its `--help` output does not list `--json`).
Shows client info/usage only — not used by `TWAKExecutor`.

### `twak erc8004 register [options]` — VERIFIED

```
Options:
  --uri <url>             Agent registration URI (https://, ipfs://, or data: inline)
  --metadata <key=value>  Metadata entry, repeatable; value is 0x-hex or UTF-8 string (default: [])
  --chain <key>           EVM chain key ("bsc"/"bsctestnet" have known deployments;
                          else set ERC8004_REGISTRY_ADDRESS) (default: "bsc")
  --password <password>   Wallet password (falls back to keychain / TWAK_WALLET_PASSWORD)
  --json                  JSON output
```
Mints an ERC-8004 agent identity NFT for the **CLI's own configured wallet**.

### `twak erc8004 show <agentId> [options]` — VERIFIED

```
Options:
  --chain <key>  EVM chain key (default: "bsc")
  --json         JSON output
```
Read-only on-chain lookup — no wallet required.

### `twak balance [options]` — VERIFIED

```
Options:
  --address <address>  Wallet address
  --coin <coinId>      SLIP44 coin ID (for native token)
  --chain <key>        Chain key (e.g., ethereum, bsc)
  --token <address>    Token contract address (for ERC-20)
  --json               JSON output
```
Read-only; takes an explicit `--address`, so it can query **any** address
(including the ethers-derived `mnemonic` wallet's address), not just the
CLI's own wallet.

### `twak erc20 approve [options]` / `twak erc20 allowance [options]` — VERIFIED (not used; ethers-direct preferred per spec)

```
approve:   --token, --spender, --amount, --chain, --password, --confirm-unlimited, --json
allowance: --token, --owner, --spender, --chain, --json
```

### `twak wallet sign-message [options]` / `twak wallet create [options]` / `twak wallet status [options]` — VERIFIED

All operate on the **CLI's own configured wallet** (`create` generates a new
one; `sign-message`/`status` use the existing one). Not wired into
`TWAKExecutor` — out of scope per spec (ethers handles signing for the
mnemonic-derived wallet).

### `twak compete register [options]` / `twak compete status [options]` — VERIFIED (syntax), FLAGGED (relevance)

```
register: --password, --json
```
Syntax is verified, but this is a hackathon-specific (BNB HACK) feature —
flagged in prior research as a possible future-deprecation risk. Implemented
as a documented stub per spec's conservative posture toward `compete`.

---

## Methods implemented in `twak.ts`

| Method | Implementation | Status |
| --- | --- | --- |
| `constructor()` | ethers `Wallet.fromPhrase` + `JsonRpcProvider` | ethers-direct |
| `initialize()` | `provider.getNetwork()` connectivity check | ethers-direct |
| `getBalance(tokenAddress?)` | `provider.getBalance` / ERC-20 `balanceOf` | ethers-direct |
| `approveToken(token, spender, amount)` | ERC-20 `approve` via `wallet`-connected `Contract` | ethers-direct |
| `x402Quote(url, opts)` | `twak x402 quote <url> --json [...]` | CLI wrapper, VERIFIED |
| `x402Request(url, opts)` | `twak x402 request <url> --json [...]` | CLI wrapper, VERIFIED |
| `erc8004Register(opts)` | `twak erc8004 register --json [...]` | CLI wrapper, VERIFIED |
| `erc8004Show(agentId, opts)` | `twak erc8004 show <agentId> --json [...]` | CLI wrapper, VERIFIED |
| `registerCompetition()` | `twak compete register --json` | CLI wrapper, VERIFIED syntax / FLAGGED relevance |

No method throws `NotImplementedError` — every command in the originally
"assumed" set (`x402 quote`, `x402 request`, `erc8004 register`) was
verified directly from `--help` output above.

---

## Risks & Unknowns (carried forward / new)

- **Dual-wallet split** (see Architecture note above) — CLI-wrapper methods
  act on the `twak` CLI's own configured wallet, not the constructor
  `mnemonic`. Operators must run `twak wallet create`/configure
  `TWAK_WALLET_PASSWORD` separately if they want the two to match, or accept
  that CLI-driven actions (x402 payments, ERC-8004 registration) use a
  different address than ethers-driven actions (balance checks, approvals).
- **`x402 info --json`** — `--json` flag not listed in this subcommand's
  `--help`; not used.
- **JSON output schemas** (field names/types of the JSON emitted by
  `--json`) were **not captured from a live invocation** (commands require a
  configured wallet/network and would perform real network calls); only the
  CLI's own `--help` text was inspected. `runTwak()` returns raw stdout
  (parsed as JSON when `--json` is passed) — callers must treat the parsed
  shape as `unknown` until a live response is captured.
- **`compete`** — hackathon-specific command group; syntax verified but may
  be removed in a future `@trustwallet/cli` release.
