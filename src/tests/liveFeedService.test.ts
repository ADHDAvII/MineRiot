import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanHardwareName,
  compactHardwareSpec,
  normalizeBackendSnapshot,
  parseProfitabilityValue,
  sortHardwareByProfitability,
} from '../services/liveFeedService.js';

describe('unified MINERIOT live telemetry parser', () => {
  it('formats minimal card labels cleanly', () => {
    assert.equal(cleanHardwareName('Bitmain Antminer Z15 Pro Jun 2023'), 'Antminer Z15 Pro');
    assert.equal(cleanHardwareName('GeForce RTX 5090 (*) Jan 2025'), 'RTX 5090');
    assert.equal(compactHardwareSpec('840.00 kh/s @ 2560W Equihash'), '840.00 kh/s · 2560W');
  });

  it('sorts hardware by numeric profit, falls back to revenue, and leaves unpriced models last', () => {
    const cards = [
      { model: 'B', hashrate: '', efficiency: '', revenue: '$25.00', profit: '$20.00', top_coin: '' },
      { model: 'C', hashrate: '', efficiency: '', revenue: '$40.00', profit: '—', top_coin: '' },
      { model: 'A', hashrate: '', efficiency: '', revenue: '$10.00', profit: '$30.00', top_coin: '' },
      { model: 'D', hashrate: '', efficiency: '', revenue: '—', profit: '—', top_coin: '' },
    ];

    assert.deepEqual(sortHardwareByProfitability(cards).map(card => card.model), ['C', 'A', 'B', 'D']);
    assert.equal(parseProfitabilityValue('₹1.25 L / day'), 125_000);
    assert.equal(parseProfitabilityValue('-$0.47'), -0.47);
    assert.equal(parseProfitabilityValue('—'), null);
  });

  it('normalizes markets, ASICs, GPUs, and custom endpoints without duplicating MINERIOT node', () => {
    const out = normalizeBackendSnapshot({
      interval_seconds: 60,
      is_refreshing: false,
      next_refresh_in_sec: 42,
      sites: [
        {
          name: 'Crypto Markets (ZEC / Popular / Volatile)',
          ok: true,
          parsed_markets: { coins: [{ symbol: 'ZEC', name: 'Zcash', price: '$726', change: '+1.20%' }] },
        },
        {
          name: 'WhatToMine ASICs (Z15 Pro / Z15 / X9 / L9)',
          ok: true,
          parsed_asics: {
            asics: [{
              model: 'Bitmain Antminer Z15 Pro Jun 2023',
              hashrate: '840.00 kh/s @ 2560W Equihash',
              efficiency: '3.05 W/kh',
              revenue: '$26.03',
              profit: '$26.03',
              top_coin: 'ZEC Equihash $23.73',
            }],
          },
        },
        {
          name: 'WhatToMine Top GPUs',
          ok: true,
          parsed_gpus: {
            gpus: [{
              model: 'GeForce RTX 5090 (*) Jan 2025',
              hashrate: '415.00 Th/s Pearl · 560W',
              efficiency: '1.35 W/Th',
              revenue: '$5.59',
              profit: '$5.59',
              top_coin: 'PRL Pearl $5.59',
            }],
          },
        },
        {
          name: 'MINERIOT Live Node',
          ok: true,
          parsed_mineriot: { facility: 'Tiwaripur' },
        },
        {
          name: 'My Pool',
          url: 'https://pool.example.com',
          ok: true,
          data: { workers: 2 },
        },
      ],
    });

    assert.equal(out.markets[0].symbol, 'ZEC');
    assert.equal(out.asics.length, 1);
    assert.equal(out.gpus.length, 1);
    assert.equal(out.customSites.length, 1);
    assert.equal(out.customSites[0].name, 'My Pool');
  });
});
