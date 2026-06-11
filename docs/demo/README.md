# Demo Scenarios

VESPER's Demo Mode replays recorded scenarios end-to-end through the same dashboard and pipeline used in Shadow and Live mode. Scenarios are defined in [`agent/src/demo/recorder.ts`](../../agent/src/demo/recorder.ts) and driven through [`agent/src/demo/player.ts`](../../agent/src/demo/player.ts).

| ID | Name | What it shows |
|---|---|---|
| A | CAKE Funding Flip +2.8% | The full happy-path lifecycle: signal → x402 purchase → TWAK signing → execution → take-profit exit |
| B | x402 Payment Failure | What happens when the premium intelligence purchase fails — the agent halts rather than trading blind |
| C | Risk Engine Halt at 15% DD | The Survival Risk Engine enforcing its drawdown ceiling and halting the agent |
| D | TWAK Signing Animation | A close-up of the local EIP-712 signing flow via the Trust Wallet Agent Kit |
| E | BscScan Verification | On-chain verification of an executed trade |

## Judge Demo Narrative

The dashboard's **⚡ Autonomous Trade** button drives a 90-second scripted narrative ([`ui/src/judgeNarrative.ts`](../../ui/src/judgeNarrative.ts)) through six scenes — survival requirements, x402 data purchase, TWAK signing and execution, activity maintenance, autonomous profit-taking, and a final survival report. The screenshots in [`../screenshots`](../screenshots) were captured live from this narrative.
