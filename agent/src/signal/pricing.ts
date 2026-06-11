/**
 * pricing.ts
 *
 * PriceProvider: fetches token price/market-cap/volume data, primarily from
 * the CoinMarketCap Pro API, falling back to DexScreener (no API key
 * required) when CMC is unavailable or unconfigured. Results are cached
 * per-token for 30 seconds to limit API usage.
 */

const CACHE_TTL_MS = 30_000;
const CMC_QUOTES_URL = "https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest";
const DEXSCREENER_TOKENS_URL = "https://api.dexscreener.com/latest/dex/tokens";

export type PriceSource = "coinmarketcap" | "dexscreener";

export interface PriceData {
  priceUsd: number;
  marketCapUsd: number | null;
  volume24hUsd: number;
  source: PriceSource;
  fetchedAt: number;
}

interface CmcQuoteUsd {
  price: number;
  market_cap: number | null;
  volume_24h: number;
}

interface CmcQuoteEntry {
  quote: { USD: CmcQuoteUsd };
}

interface CmcQuotesLatestResponse {
  data?: Record<string, CmcQuoteEntry>;
}

interface DexScreenerPair {
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

interface DexScreenerTokensResponse {
  pairs?: DexScreenerPair[] | null;
}

interface CacheEntry {
  data: PriceData;
  expiresAt: number;
}

/**
 * Provides token price/market-cap/24h-volume data with a CMC-primary,
 * DexScreener-fallback strategy and a 30s per-token cache.
 */
export class PriceProvider {
  private readonly cmcApiKey: string | undefined;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(cmcApiKey: string | undefined = process.env.CMC_API_KEY) {
    this.cmcApiKey = cmcApiKey;
  }

  /** Returns the current USD price of `tokenAddress`. */
  async getPrice(tokenAddress: string): Promise<number> {
    return (await this.getData(tokenAddress)).priceUsd;
  }

  /** Returns the current USD market cap of `tokenAddress`, or null if unavailable. */
  async getMarketCap(tokenAddress: string): Promise<number | null> {
    return (await this.getData(tokenAddress)).marketCapUsd;
  }

  /** Returns the trailing 24h USD trading volume of `tokenAddress`. */
  async getVolume24h(tokenAddress: string): Promise<number> {
    return (await this.getData(tokenAddress)).volume24hUsd;
  }

  /** Returns cached or freshly-fetched price data for `tokenAddress`. */
  private async getData(tokenAddress: string): Promise<PriceData> {
    const key = tokenAddress.toLowerCase();
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const data = (await this.fetchFromCmc(tokenAddress)) ?? (await this.fetchFromDexScreener(tokenAddress));
    this.cache.set(key, { data, expiresAt: now + CACHE_TTL_MS });
    return data;
  }

  /** Fetches price data from the CoinMarketCap Pro API. Returns null on failure or missing API key. */
  private async fetchFromCmc(tokenAddress: string): Promise<PriceData | null> {
    if (!this.cmcApiKey) return null;

    try {
      const url = `${CMC_QUOTES_URL}?address=${encodeURIComponent(tokenAddress)}`;
      const res = await fetch(url, {
        headers: { "X-CMC_PRO_API_KEY": this.cmcApiKey },
      });
      if (!res.ok) return null;

      const json = (await res.json()) as CmcQuotesLatestResponse;
      const entry = Object.values(json.data ?? {})[0];
      if (!entry) return null;

      const usd = entry.quote.USD;
      return {
        priceUsd: usd.price,
        marketCapUsd: usd.market_cap ?? null,
        volume24hUsd: usd.volume_24h,
        source: "coinmarketcap",
        fetchedAt: Date.now(),
      };
    } catch {
      return null;
    }
  }

  /** Fetches price data from DexScreener (no API key required), using the most liquid pair. */
  private async fetchFromDexScreener(tokenAddress: string): Promise<PriceData> {
    const url = `${DEXSCREENER_TOKENS_URL}/${encodeURIComponent(tokenAddress)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`DexScreener request failed for ${tokenAddress}: ${res.status}`);
    }

    const json = (await res.json()) as DexScreenerTokensResponse;
    const pairs = json.pairs ?? [];
    if (pairs.length === 0) {
      throw new Error(`DexScreener returned no pairs for ${tokenAddress}`);
    }

    const best = pairs.reduce((a, b) => ((b.liquidity?.usd ?? 0) > (a.liquidity?.usd ?? 0) ? b : a));
    return {
      priceUsd: Number(best.priceUsd ?? 0),
      marketCapUsd: best.marketCap ?? best.fdv ?? null,
      volume24hUsd: best.volume?.h24 ?? 0,
      source: "dexscreener",
      fetchedAt: Date.now(),
    };
  }
}
