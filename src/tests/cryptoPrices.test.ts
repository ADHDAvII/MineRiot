import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchLiveCryptoPrices } from '../services/cryptoPrices.js';
import { MAJOR_COINS } from '../data/asicCatalog.js';

const realDateNow = Date.now.bind(Date);
let clockNow = realDateNow();
let originalFetch: typeof fetch;
let originalWarn: typeof console.warn;

const setFetchResponse = (payload: unknown, status = 200) => {
  globalThis.fetch = async () => new Response(JSON.stringify(payload), { status });
};

const assertFinitePrices = (prices: Awaited<ReturnType<typeof fetchLiveCryptoPrices>>) => {
  assert.ok(Number.isFinite(prices.usdToInr));
  for (const price of Object.values(prices.prices)) {
    assert.ok(Number.isFinite(price.priceUsd), `${price.id} USD price must be finite`);
    assert.ok(Number.isFinite(price.priceInr), `${price.id} INR price must be finite`);
  }
};

describe('Crypto Prices Service', () => {
  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalWarn = console.warn;
    // Keep service-level cache state from a prior test outside its 25-second TTL.
    clockNow = Math.max(clockNow, realDateNow()) + 60_000;
    Date.now = () => clockNow;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    Date.now = realDateNow;
  });

  it('parses live prices and uses baseline prices for coins missing from the response', async () => {
    setFetchResponse({
      bitcoin: { usd: '50000', inr: 4_150_000, usd_24h_change: '2.345' },
      zcash: { usd: 42, inr: 3486 }
    });

    const result = await fetchLiveCryptoPrices();

    assert.equal(result.source, 'COINGECKO_LIVE');
    assert.equal(result.prices.bitcoin.priceUsd, 50_000);
    assert.equal(result.prices.bitcoin.priceInr, 4_150_000);
    assert.equal(result.prices.bitcoin.change24h, 2.35);
    assert.equal(result.prices.zcash.priceUsd, 42);
    assert.equal(result.usdToInr, 83);

    const missingCoin = MAJOR_COINS.find(coin => coin.id === 'ethereum-classic');
    assert.ok(missingCoin);
    assert.equal(result.prices[missingCoin.id].priceUsd, missingCoin.defaultPriceUsd);
    assert.equal(result.prices[missingCoin.id].priceInr, missingCoin.defaultPriceInr);
    assertFinitePrices(result);
  });

  it('serves cached data within the TTL and fetches again once the TTL expires', async () => {
    let requestCount = 0;
    globalThis.fetch = async () => {
      requestCount += 1;
      return new Response(JSON.stringify({
        bitcoin: { usd: 100 + requestCount, inr: 8300 + requestCount * 83 }
      }));
    };

    const live = await fetchLiveCryptoPrices();
    assert.equal(live.source, 'COINGECKO_LIVE');
    assert.equal(requestCount, 1);

    clockNow += 24_999;
    const cached = await fetchLiveCryptoPrices();
    assert.equal(cached.source, 'CACHE');
    assert.equal(cached.prices.bitcoin.priceUsd, live.prices.bitcoin.priceUsd);
    assert.equal(requestCount, 1);

    clockNow += 1;
    const refreshed = await fetchLiveCryptoPrices();
    assert.equal(refreshed.source, 'COINGECKO_LIVE');
    assert.equal(refreshed.prices.bitcoin.priceUsd, 102);
    assert.equal(requestCount, 2);
  });

  it('falls back to the last cached prices when the HTTP request fails', async () => {
    setFetchResponse({ bitcoin: { usd: 123, inr: 10_209 } });
    const seeded = await fetchLiveCryptoPrices();
    assert.equal(seeded.source, 'COINGECKO_LIVE');

    clockNow += 25_000;
    setFetchResponse({}, 503);
    console.warn = () => {};

    const result = await fetchLiveCryptoPrices();

    assert.equal(result.source, 'FALLBACK');
    assert.equal(result.prices.bitcoin.priceUsd, 123);
    assertFinitePrices(result);
  });

  it('falls back when the response payload is malformed', async () => {
    setFetchResponse(null);
    console.warn = () => {};

    const result = await fetchLiveCryptoPrices();

    assert.equal(result.source, 'FALLBACK');
    assertFinitePrices(result);
  });

  it('keeps USD, INR, and the exchange rate finite when live fields are invalid', async () => {
    setFetchResponse({
      bitcoin: { usd: 100, inr: Infinity, usd_24h_change: Infinity },
      zcash: { usd: 20, inr: 2000 },
      ethereum: { usd: NaN, inr: Infinity }
    });

    const result = await fetchLiveCryptoPrices();

    assert.equal(result.source, 'COINGECKO_LIVE');
    assert.equal(result.usdToInr, 100);
    assert.equal(result.prices.bitcoin.priceInr, 10_000);
    assert.equal(result.prices.bitcoin.change24h, 0);
    assertFinitePrices(result);
  });
});
