/**
 * pricing.test.ts
 *
 * Verifies PriceProvider's CMC-primary/DexScreener-fallback selection and
 * 30s caching, using a mocked global.fetch (no real network calls).
 */

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { PriceProvider } from "./pricing.js";

const TOKEN = "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

function mockFetch(handler: (url: string) => Response): void {
  global.fetch = ((url: string | URL) => Promise.resolve(handler(url.toString()))) as typeof fetch;
}

describe("PriceProvider", () => {
  it("uses CoinMarketCap when an API key is configured and the request succeeds", async () => {
    let calls = 0;
    mockFetch((url) => {
      calls += 1;
      assert.match(url, /pro-api\.coinmarketcap\.com/);
      return new Response(
        JSON.stringify({
          data: {
            "1": {
              quote: { USD: { price: 1.5, market_cap: 1000, volume_24h: 500 } },
            },
          },
        }),
        { status: 200 },
      );
    });

    const provider = new PriceProvider("fake-key");
    assert.equal(await provider.getPrice(TOKEN), 1.5);
    assert.equal(await provider.getMarketCap(TOKEN), 1000);
    assert.equal(await provider.getVolume24h(TOKEN), 500);
    assert.equal(calls, 1, "subsequent calls should be served from cache");
  });

  it("falls back to DexScreener when no CMC API key is configured", async () => {
    mockFetch((url) => {
      assert.match(url, /api\.dexscreener\.com/);
      return new Response(
        JSON.stringify({
          pairs: [
            {
              priceUsd: "0.5",
              liquidity: { usd: 100 },
              marketCap: 200,
              volume: { h24: 50 },
            },
            {
              priceUsd: "1.31",
              liquidity: { usd: 750000 },
              marketCap: 425392783,
              volume: { h24: 1374955.6 },
            },
          ],
        }),
        { status: 200 },
      );
    });

    const provider = new PriceProvider(undefined);
    assert.equal(await provider.getPrice(TOKEN), 1.31);
    assert.equal(await provider.getMarketCap(TOKEN), 425392783);
    assert.equal(await provider.getVolume24h(TOKEN), 1374955.6);
  });

  it("caches results for 30s without re-fetching", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return new Response(JSON.stringify({ pairs: [{ priceUsd: "2", liquidity: { usd: 1 } }] }), {
        status: 200,
      });
    });

    const provider = new PriceProvider(undefined);
    await provider.getPrice(TOKEN);
    await provider.getMarketCap(TOKEN);
    await provider.getVolume24h(TOKEN);
    assert.equal(calls, 1);
  });
});
