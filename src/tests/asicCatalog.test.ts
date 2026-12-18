import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAJOR_ASIC_CATALOG, MAJOR_COINS } from '../data/asicCatalog.js';
import { AsicModel } from '../types/mineriot.js';

describe('ASIC Catalog & Mining Hardware Specifications', () => {
  it('should contain at least 24 industrial ASIC models', () => {
    assert.ok(MAJOR_ASIC_CATALOG.length >= 24, `Expected at least 24 ASICs, found ${MAJOR_ASIC_CATALOG.length}`);
  });

  it('should have valid non-empty fields and positive metrics for every ASIC', () => {
    const coinIds = new Set(MAJOR_COINS.map(c => c.id));

    MAJOR_ASIC_CATALOG.forEach(asic => {
      assert.ok(asic.id && asic.id.trim().length > 0, `ASIC missing id: ${JSON.stringify(asic)}`);
      assert.ok(asic.name && asic.name.trim().length > 0, `ASIC missing name: ${asic.id}`);
      assert.ok(asic.manufacturer && asic.manufacturer.trim().length > 0, `ASIC missing manufacturer: ${asic.id}`);
      assert.ok(asic.algorithm && asic.algorithm.trim().length > 0, `ASIC missing algorithm: ${asic.id}`);
      assert.ok(asic.hashrate > 0, `ASIC hashrate must be > 0: ${asic.id} (${asic.hashrate})`);
      assert.ok(asic.hashrateUnit && asic.hashrateUnit.trim().length > 0, `ASIC missing hashrateUnit: ${asic.id}`);
      assert.ok(asic.powerWatts > 0, `ASIC powerWatts must be > 0: ${asic.id} (${asic.powerWatts})`);
      assert.ok(asic.efficiency && asic.efficiency.trim().length > 0, `ASIC missing efficiency: ${asic.id}`);
      assert.ok(asic.retailPriceUsd > 0, `ASIC retailPriceUsd must be > 0: ${asic.id} (${asic.retailPriceUsd})`);
      assert.ok(asic.dailyYieldEstimate > 0, `ASIC dailyYieldEstimate must be > 0: ${asic.id} (${asic.dailyYieldEstimate})`);
      assert.ok(coinIds.has(asic.coinId), `ASIC coinId "${asic.coinId}" must exist in MAJOR_COINS catalog: ${asic.id}`);
    });
  });

  it('should correctly configure dual-merge mining yields for Scrypt miners', () => {
    const scryptMiners = MAJOR_ASIC_CATALOG.filter(a => a.algorithm.toLowerCase().includes('scrypt'));
    assert.ok(scryptMiners.length > 0, 'Must have at least one Scrypt ASIC');

    scryptMiners.forEach(miner => {
      assert.ok(miner.dualCoinYieldEstimate, `Scrypt miner ${miner.id} should have dual merged mining yield`);
      if (miner.dualCoinYieldEstimate) {
        assert.equal(miner.dualCoinYieldEstimate.coinId, 'dogecoin');
        assert.equal(miner.dualCoinYieldEstimate.coinSymbol, 'DOGE');
        assert.ok(miner.dualCoinYieldEstimate.dailyYield > 0, `DOGE yield must be > 0 for ${miner.id}`);
      }
    });
  });

  it('should include all required major manufacturers in the catalog', () => {
    const manufacturers = new Set(MAJOR_ASIC_CATALOG.map(a => a.manufacturer));
    const expected: AsicModel['manufacturer'][] = ['Bitmain', 'MicroBT', 'IceRiver', 'Jasminer', 'Goldshell', 'Canaan'];
    expected.forEach(m => {
      assert.ok(manufacturers.has(m), `Expected catalog to feature hardware from ${m}`);
    });
  });
});

describe('Major Coins Catalog', () => {
  it('should contain all 14 supported mining and benchmark coins', () => {
    assert.ok(MAJOR_COINS.length >= 14, `Expected at least 14 coins, found ${MAJOR_COINS.length}`);
    const expectedSymbols = ['BTC', 'ZEC', 'KAS', 'LTC', 'DOGE', 'ETC', 'KDA', 'DASH', 'ALPH', 'BCH', 'RVN', 'ETH', 'SOL', 'XMR'];
    const actualSymbols = new Set(MAJOR_COINS.map(c => c.symbol));
    expectedSymbols.forEach(sym => {
      assert.ok(actualSymbols.has(sym), `Missing coin symbol ${sym}`);
    });
  });

  it('should have valid default USD and INR prices with positive ratios', () => {
    MAJOR_COINS.forEach(coin => {
      assert.ok(coin.defaultPriceUsd > 0, `defaultPriceUsd must be positive for ${coin.id}`);
      assert.ok(coin.defaultPriceInr > 0, `defaultPriceInr must be positive for ${coin.id}`);
      const derivedRatio = coin.defaultPriceInr / coin.defaultPriceUsd;
      assert.ok(derivedRatio >= 80 && derivedRatio <= 100, `Derived USD/INR ratio out of expected range for ${coin.id}: ${derivedRatio}`);
    });
  });
});
