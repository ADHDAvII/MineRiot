import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Mineriot Fleet Telemetry & FinOps Engine', () => {
  interface MockMiner {
    id: string;
    status: 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE' | 'RESTARTING';
    hashrateKSol: number;
    powerWatts: number;
    acceptedShares: number;
    rejectedShares: number;
    staleShares: number;
  }

  const sampleMiners: MockMiner[] = [
    {
      id: 'MINER-Z15-001',
      status: 'ONLINE',
      hashrateKSol: 420.5,
      powerWatts: 1510,
      acceptedShares: 14200,
      rejectedShares: 8,
      staleShares: 22,
    },
    {
      id: 'MINER-Z15-002',
      status: 'ONLINE',
      hashrateKSol: 419.8,
      powerWatts: 1505,
      acceptedShares: 14150,
      rejectedShares: 5,
      staleShares: 19,
    }
  ];

  it('should compute fleet total hashrate correctly for active miners', () => {
    const totalHashrate = Number(
      sampleMiners
        .reduce((acc, m) => acc + (m.status === 'ONLINE' || m.status === 'WARNING' || m.status === 'CRITICAL' ? m.hashrateKSol : 0), 0)
        .toFixed(1)
    );

    assert.equal(totalHashrate, 840.3);
  });

  it('should exclude offline or restarting miners from total hashrate', () => {
    const minersWithOffline: MockMiner[] = [
      ...sampleMiners,
      {
        id: 'MINER-Z15-003',
        status: 'OFFLINE',
        hashrateKSol: 0,
        powerWatts: 15,
        acceptedShares: 0,
        rejectedShares: 0,
        staleShares: 0,
      },
      {
        id: 'MINER-Z15-004',
        status: 'RESTARTING',
        hashrateKSol: 420.0, // should not be counted during restart
        powerWatts: 1510,
        acceptedShares: 0,
        rejectedShares: 0,
        staleShares: 0,
      }
    ];

    const activeHashrate = Number(
      minersWithOffline
        .reduce((acc, m) => acc + (m.status === 'ONLINE' || m.status === 'WARNING' || m.status === 'CRITICAL' ? m.hashrateKSol : 0), 0)
        .toFixed(1)
    );

    assert.equal(activeHashrate, 840.3);
  });

  it('should include rack ventilation overhead in fleet power consumption', () => {
    const rackVentilationOverheadWatts = 180;
    const totalFleetPower = sampleMiners.reduce((acc, m) => acc + m.powerWatts, 0) + rackVentilationOverheadWatts;

    // 1510 + 1505 + 180 = 3195 W
    assert.equal(totalFleetPower, 3195);
  });

  it('should count critical miners as active in fleet availability metrics', () => {
    const minersWithCritical: MockMiner[] = [
      ...sampleMiners,
      {
        id: 'MINER-Z15-003',
        status: 'CRITICAL',
        hashrateKSol: 390.4,
        powerWatts: 1520,
        acceptedShares: 1000,
        rejectedShares: 5,
        staleShares: 3,
      }
    ];

    const activeCount = minersWithCritical.filter(m => m.status === 'ONLINE' || m.status === 'WARNING' || m.status === 'CRITICAL').length;
    const activeHashrate = Number(
      minersWithCritical
        .reduce((acc, m) => acc + (m.status === 'ONLINE' || m.status === 'WARNING' || m.status === 'CRITICAL' ? m.hashrateKSol : 0), 0)
        .toFixed(1)
    );

    assert.equal(activeCount, 3);
    assert.equal(activeHashrate, 1230.7);
  });

  it('should accurately calculate share acceptance rate percentage', () => {
    const totalAccepted = sampleMiners.reduce((acc, m) => acc + m.acceptedShares, 0);
    const totalRejected = sampleMiners.reduce((acc, m) => acc + m.rejectedShares + m.staleShares, 0);
    const acceptanceRate = Number(((totalAccepted / (totalAccepted + totalRejected)) * 100).toFixed(2));

    // Accepted = 28350, Rejected = 54 -> 28350 / 28404 ≈ 99.81%
    assert.ok(acceptanceRate >= 99.7 && acceptanceRate <= 99.9, `Rate out of range: ${acceptanceRate}`);
  });

  it('should compute valid 4-hour settlement window countdown format', () => {
    function computePayoutRemaining(date: Date): string {
      const currentHours = date.getHours();
      const currentMins = date.getMinutes();
      const currentSecs = date.getSeconds();
      
      const nextWindow = (Math.floor(currentHours / 4) + 1) * 4;
      const hoursLeft = (nextWindow - currentHours - 1 + 24) % 24;
      const minsLeft = 59 - currentMins;
      const secsLeft = 59 - currentSecs;
      
      return `${String(hoursLeft).padStart(2, '0')}h ${String(minsLeft).padStart(2, '0')}m ${String(secsLeft).padStart(2, '0')}s`;
    }

    const testTime = new Date('2026-10-13T01:15:30Z');
    const countdown = computePayoutRemaining(testTime);

    assert.match(countdown, /^\d{2}h \d{2}m \d{2}s$/);
    const [h, m, s] = countdown.split(' ').map(part => parseInt(part));
    assert.ok(h >= 0 && h < 4, `Hours remaining should be 0..3: ${h}`);
    assert.ok(m >= 0 && m < 60, `Minutes remaining should be 0..59: ${m}`);
    assert.ok(s >= 0 && s < 60, `Seconds remaining should be 0..59: ${s}`);
  });
});
