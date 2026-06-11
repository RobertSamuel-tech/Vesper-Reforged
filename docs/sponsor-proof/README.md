# Sponsor Integration Proof

Evidence that each sponsor technology is load-bearing — not a superficial integration.

## x402 — Premium Intelligence Gateway

- **Code**: [`agent/src/execution/twak.ts`](../../agent/src/execution/twak.ts) — `x402Quote` and `x402Request` wrap `twak x402 quote` / `twak x402 request`, the CLI's native x402 payment flow
- **Behavior**: a funding signal is never acted on until the corresponding x402 purchase has settled — see the "x402 Data Purchase ... SETTLED" event in [`../screenshots/x402-purchase.png`](../screenshots/x402-purchase.png)
- **Dashboard**: the X402 Marketplace panel renders `service`, `provider`, `costUsd`, `receiptHash`, and `settled` live from the agent's status feed

## Trust Wallet Agent Kit (TWAK) — Security Boundary

- **Code**: [`agent/src/execution/twak.ts`](../../agent/src/execution/twak.ts) — `TWAKExecutor.sendTransaction` signs and broadcasts via the Trust Wallet CLI; the agent process never sees a raw private key
- **Behavior**: every transaction is preceded by a "TWAK Local Signing" event with a verified local signature — see [`../screenshots/twak-signing.png`](../screenshots/twak-signing.png)
- **Registration**: [`agent/src/register.ts`](../../agent/src/register.ts) registers and verifies the agent's wallet against the competition contract (`0x212c61b9b72c95d95bf29cf032f5e5635629aed5`) on-chain

## BNB Chain — Settlement Layer

- **Code**: [`agent/src/execution/dex.ts`](../../agent/src/execution/dex.ts) — PancakeSwap V2 swap construction and execution
- **Behavior**: every executed trade carries a transaction hash, shown in the Event Stream and on the Funding Rate Timeline — see [`../screenshots/execution.png`](../screenshots/execution.png) and [`../screenshots/timeline-proof.png`](../screenshots/timeline-proof.png)
- **Verification**: in Live Mode, every transaction hash is independently checkable on BscScan; in Shadow Mode, the same pipeline runs with broadcast suppressed and synthetic `0xshadow_*` hashes for safe verification of the full flow
