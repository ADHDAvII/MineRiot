import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_MINERS, INITIAL_POOL_INFO } from '../data/mockData.js';
import { createChipReadings, simulateTelemetryTick } from '../services/telemetrySimulator.js';
import type { MinerZ15 } from '../types/mineriot.js';

describe('deterministic telemetry simulator', () => {
  it('produces identical output for identical input and nominal tick', () => {
    const first = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'nominal', 12);
    const second = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'nominal', 12);

    assert.deepEqual(first, second);
    assert.ok(first.miners.every(miner => miner.hashrateKSol > 835 && miner.hashrateKSol < 845));
    const powerWatts = first.miners.reduce((sum, miner) => sum + miner.powerWatts, 0);
    assert.ok(powerWatts >= 5100 && powerWatts <= 5140);
  });

  it('raises simulated thermal readings and drives fans above nominal during overheat', () => {
    const result = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'overheat', 8);
    const miner = result.miners[0];

    assert.equal(miner.status, 'CRITICAL');
    assert.ok(miner.avgTempC > 84);
    assert.ok(miner.maxChipTempC > 85);
    assert.ok(miner.fans.every(fan => fan.rpm >= 6200 && fan.dutyCyclePct === 100));
    assert.ok(miner.hashrateKSol > 0);
  });

  it('selects the configured fallback pool without stopping simulated hashrate', () => {
    const result = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'pool_disconnect', 3);

    assert.equal(result.pool.usingFallback, true);
    assert.equal(result.pool.primaryConnected, false);
    assert.equal(result.pool.url, INITIAL_MINERS[0].poolConfig.fallbackUrl);
    assert.ok(result.miners.every(miner => miner.hashrateKSol > 0));
  });

  it('sets offline hardware power and hashrate to zero and avoids division by zero', () => {
    const result = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'miner_offline', 3);
    const offline = result.miners[1];

    assert.equal(offline.status, 'OFFLINE');
    assert.equal(offline.powerWatts, 0);
    assert.equal(offline.hashrateKSol, 0);
    assert.equal(offline.efficiencySolW, 0);
    assert.ok(offline.fans.every(fan => fan.rpm === 0));
  });

  it('restores a scenario-offline miner but respects an operator-offline override', () => {
    const minerId = INITIAL_MINERS[1].id;
    const simulatedOffline = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'miner_offline', 3);
    const restored = simulateTelemetryTick(simulatedOffline.miners, INITIAL_POOL_INFO, 'nominal', 4);
    const operatorOffline = simulateTelemetryTick(
      INITIAL_MINERS,
      INITIAL_POOL_INFO,
      'nominal',
      4,
      new Set([minerId]),
    );

    assert.equal(restored.miners[1].status, 'ONLINE');
    assert.equal(operatorOffline.miners[1].status, 'OFFLINE');
    assert.equal(operatorOffline.miners[1].powerWatts, 0);
  });

  it('models a low nominal rejection rate near 99.8 percent acceptance', () => {
    let miners: MinerZ15[] = INITIAL_MINERS;
    let rejectedOrStale = 0;
    let submitted = 0;
    for (let tick = 1; tick <= 1000; tick += 1) {
      const result = simulateTelemetryTick(miners, INITIAL_POOL_INFO, 'nominal', tick);
      miners = result.miners;
      if (result.share) {
        submitted += 1;
        if (result.share.status !== 'ACCEPTED') rejectedOrStale += 1;
      }
    }

    assert.equal(submitted, 500);
    assert.equal(rejectedOrStale, 1);
    assert.equal((submitted - rejectedOrStale) / submitted * 100, 99.8);
  });

  it('keeps simulated high-rejection share quality above the configured alert threshold', () => {
    let miners: MinerZ15[] = INITIAL_MINERS;
    const events = [];
    for (let tick = 1; tick <= 100; tick += 1) {
      const result = simulateTelemetryTick(miners, INITIAL_POOL_INFO, 'high_rejection', tick);
      miners = result.miners;
      if (result.share) events.push(result.share);
    }

    const nonAccepted = events.filter(event => event.status !== 'ACCEPTED').length;
    assert.ok(events.length > 10);
    assert.ok(nonAccepted / events.length > 0.05);
    const initialNonAccepted = INITIAL_MINERS.reduce(
      (sum, miner) => sum + miner.rejectedShares + miner.staleShares,
      0,
    );
    const finalNonAccepted = miners.reduce(
      (sum, miner) => sum + miner.rejectedShares + miner.staleShares,
      0,
    );
    assert.equal(finalNonAccepted - initialNonAccepted, nonAccepted);
  });

  it('returns 72 deterministic chip readings per board with bounded nonnegative hashrate', () => {
    const board = simulateTelemetryTick(INITIAL_MINERS, INITIAL_POOL_INFO, 'overheat', 10).miners[0].hashboards[0];
    const first = createChipReadings(board, 'overheat', 0, 10);
    const second = createChipReadings(board, 'overheat', 0, 10);

    assert.equal(first.length, 72);
    assert.deepEqual(first, second);
    assert.equal(first[0].id, `HB${board.boardId}-ASIC01`);
    assert.ok(first.every(chip => chip.temperatureC > 85 && chip.hashrateSol >= 0));
  });
});
