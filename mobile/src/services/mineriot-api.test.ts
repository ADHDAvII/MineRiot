import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFiatValue, normalizeFeedResponse } from './mineriot-api';

test('normalizeFeedResponse extracts markets, ASICs, GPUs, and live miners cleanly', () => {
  const payload = normalizeFeedResponse({
    updated_at: '2026-12-18T08:00:00',
    usd_inr_rate: 86.5,
    sites: [
      {
        name: 'Markets',
        parsed_markets: {
          coins: [{ symbol: 'ZEC', name: 'Zcash', price: '$655.00', change: '+2.4%' }],
        },
      },
      {
        name: 'ASICs',
        parsed_asics: {
          asics: [{ model: 'Antminer Z15 Pro', hashrate: '840 kSol/s', efficiency: '3.0 J/kSol', revenue: '$18.00', profit: '$14.20' }],
        },
      },
      {
        name: 'GPUs',
        parsed_gpus: {
          gpus: [{ model: 'RTX 5090', hashrate: '120 MH/s', efficiency: '450W', revenue: '$3.10', profit: '$1.80' }],
        },
      },
    ],
    live_miners: [
      { id: 'm1', name: 'Rack Z15', ip: '192.168.1.40', model: 'Z15 Pro', status: 'ONLINE', online: true, hashrate_display: '840 kSol/s' },
    ],
  });

  assert.equal(payload.markets.length, 1);
  assert.equal(payload.markets[0].symbol, 'ZEC');
  assert.equal(payload.asics.length, 1);
  assert.equal(payload.gpus.length, 1);
  assert.equal(payload.liveMiners.length, 1);
  assert.equal(payload.usdInrRate, 86.5);
});

test('formatFiatValue converts USD prices cleanly to INR when selected', () => {
  assert.equal(formatFiatValue('$10.00', 'USD', 86.5), '$10.00');
  assert.equal(formatFiatValue('$10.00', 'INR', 86.5), '₹865');
  assert.equal(formatFiatValue('-$1.00', 'INR', 86.5), '-₹86.5');
});
