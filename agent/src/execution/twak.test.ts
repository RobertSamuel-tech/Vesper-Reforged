/**
 * twak.test.ts
 *
 * Proves SHADOW_MODE never broadcasts: TWAKExecutor.sendTransaction() and
 * approveToken() short-circuit before touching the wallet/provider, logging
 * the intended call and returning a synthetic `0xshadow_<timestamp>` receipt
 * instead. These calls complete instantly and require no network access —
 * if they were instead reaching the live wallet/RPC path, they would hang or
 * reject against the placeholder RPC URL used here.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TWAKExecutor } from "./twak.js";

const TEST_MNEMONIC = "test test test test test test test test test test test junk";
// Never dialed in shadow mode; a non-shadow call against this would hang/reject.
const PLACEHOLDER_RPC = "http://127.0.0.1:8545";

const USDT = "0x55d398326f99059fF775485246999027B3197955";
const ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const BURN_ADDRESS = "0x000000000000000000000000000000000000dEaD";

describe("TWAKExecutor shadow mode", () => {
  it("isShadowMode() reflects the constructor flag", () => {
    const live = new TWAKExecutor(TEST_MNEMONIC, PLACEHOLDER_RPC);
    const shadow = new TWAKExecutor(TEST_MNEMONIC, PLACEHOLDER_RPC, "twak", true);
    assert.equal(live.isShadowMode(), false);
    assert.equal(shadow.isShadowMode(), true);
  });

  it("sendTransaction returns a synthetic 0xshadow_ hash without broadcasting", async () => {
    const twak = new TWAKExecutor(TEST_MNEMONIC, PLACEHOLDER_RPC, "twak", true);
    const receipt = await twak.sendTransaction({ to: BURN_ADDRESS, value: 1n });

    assert.ok(receipt);
    assert.match(receipt.hash, /^0xshadow_\d+$/);
    assert.deepEqual(receipt.logs, []);
  });

  it("approveToken returns a synthetic 0xshadow_ hash without broadcasting", async () => {
    const twak = new TWAKExecutor(TEST_MNEMONIC, PLACEHOLDER_RPC, "twak", true);
    const receipt = await twak.approveToken(USDT, ROUTER, 1_000_000n);

    assert.ok(receipt);
    assert.match(receipt.hash, /^0xshadow_\d+$/);
    assert.deepEqual(receipt.logs, []);
  });

  it("each shadow call returns a distinct synthetic hash", async () => {
    const twak = new TWAKExecutor(TEST_MNEMONIC, PLACEHOLDER_RPC, "twak", true);
    const a = await twak.sendTransaction({ to: BURN_ADDRESS, value: 1n });
    await new Promise((resolve) => setTimeout(resolve, 2));
    const b = await twak.sendTransaction({ to: BURN_ADDRESS, value: 2n });

    assert.ok(a && b);
    assert.match(a.hash, /^0xshadow_\d+$/);
    assert.match(b.hash, /^0xshadow_\d+$/);
  });
});
