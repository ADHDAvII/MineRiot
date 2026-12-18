import { CryptoPriceData } from '../types/mineriot';
import { MAJOR_COINS } from '../data/asicCatalog';

const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,zcash,ethereum-classic,litecoin,dogecoin,kaspa,dash,bitcoin-cash,ravencoin,kadena,alephium,monero,ethereum,solana&vs_currencies=usd,inr&include_24hr_change=true';

// Fallback initial baseline price dictionary
export const getInitialCryptoPrices = (): Record<string, CryptoPriceData> => {
  const initial: Record<string, CryptoPriceData> = {};
  const now = new Date().toLocaleTimeString('en-IN');

  MAJOR_COINS.forEach(c => {
    initial[c.id] = {
      id: c.id,
      symbol: c.symbol,
      name: c.name,
      priceUsd: c.defaultPriceUsd,
      priceInr: c.defaultPriceInr,
      change24h: 0.0,
      algorithm: c.algorithm,
      isMineable: c.isMineable,
      networkHashrateDisplay: c.networkHashrateDisplay,
      lastUpdated: now
    };
  });

  return initial;
};

export interface FetchPricesResult {
  prices: Record<string, CryptoPriceData>;
  usdToInr: number;
  lastUpdated: string;
  source: 'COINGECKO_LIVE' | 'CACHE' | 'FALLBACK';
}

let lastCachedResult: FetchPricesResult | null = null;
let lastFetchTimestamp = 0;
const CACHE_TTL_MS = 25000; // 25 seconds cache to avoid CoinGecko rate limiting

const normalizeNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};

export async function fetchLiveCryptoPrices(): Promise<FetchPricesResult> {
  const now = Date.now();
  if (lastCachedResult && now - lastFetchTimestamp < CACHE_TTL_MS) {
    return {
      ...lastCachedResult,
      source: 'CACHE'
    };
  }

  try {
    const response = await fetch(COINGECKO_URL, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`CoinGecko HTTP status: ${response.status}`);
    }

    const data = await response.json();
    const updatedPrices: Record<string, CryptoPriceData> = {};
    const timeString = new Date().toLocaleTimeString('en-IN');
    let computedUsdToInr = 86.45;

    // Check if we got valid price data
    if (data && typeof data === 'object') {
      const bitcoinUsd = normalizeNumber((data as Record<string, any>).bitcoin?.usd);
      const bitcoinInr = normalizeNumber((data as Record<string, any>).bitcoin?.inr);
      const zcashUsd = normalizeNumber((data as Record<string, any>).zcash?.usd);
      const zcashInr = normalizeNumber((data as Record<string, any>).zcash?.inr);

      // Calculate USD to INR from Bitcoin or ZEC
      if (bitcoinUsd && bitcoinInr) {
        computedUsdToInr = Number((bitcoinInr / bitcoinUsd).toFixed(2));
      } else if (zcashUsd && zcashInr) {
        computedUsdToInr = Number((zcashInr / zcashUsd).toFixed(2));
      }

      MAJOR_COINS.forEach(c => {
        const coinData = (data as Record<string, any>)[c.id];
        const usd = normalizeNumber(coinData?.usd);

        if (coinData && usd !== undefined) {
          const inr = normalizeNumber(coinData.inr) ?? Number((usd * computedUsdToInr).toFixed(2));
          const change24h = normalizeNumber(coinData.usd_24h_change) ?? 0;

          updatedPrices[c.id] = {
            id: c.id,
            symbol: c.symbol,
            name: c.name,
            priceUsd: usd,
            priceInr: inr,
            change24h: Number(change24h.toFixed(2)),
            algorithm: c.algorithm,
            isMineable: c.isMineable,
            networkHashrateDisplay: c.networkHashrateDisplay,
            lastUpdated: timeString
          };
        } else {
          // Keep default if specific coin not returned
          updatedPrices[c.id] = {
            id: c.id,
            symbol: c.symbol,
            name: c.name,
            priceUsd: c.defaultPriceUsd,
            priceInr: c.defaultPriceInr,
            change24h: 0,
            algorithm: c.algorithm,
            isMineable: c.isMineable,
            networkHashrateDisplay: c.networkHashrateDisplay,
            lastUpdated: timeString
          };
        }
      });

      const result: FetchPricesResult = {
        prices: updatedPrices,
        usdToInr: computedUsdToInr,
        lastUpdated: timeString,
        source: 'COINGECKO_LIVE'
      };

      lastCachedResult = result;
      lastFetchTimestamp = now;
      return result;
    }

    throw new Error('Invalid data payload from CoinGecko');
  } catch (err) {
    console.warn('Failed to fetch live prices from CoinGecko, using fallback baseline:', err);
    
    // If we have an earlier cached result, use it
    if (lastCachedResult) {
      return {
        ...lastCachedResult,
        source: 'FALLBACK'
      };
    }

    const fallbackResult: FetchPricesResult = {
      prices: getInitialCryptoPrices(),
      usdToInr: 86.45,
      lastUpdated: new Date().toLocaleTimeString('en-IN'),
      source: 'FALLBACK'
    };

    return fallbackResult;
  }
}
