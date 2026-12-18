import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mapLiveMinerToMinerZ15,
  mapLiveMinersToMinerZ15,
  type LiveMinerDevice,
} from '../services/minerIpClient.js';

describe('real miner IP client mapping', () => {
  it('maps an online CGMiner LAN device with real sensor fields', () => {
    const onlineDevice: LiveMinerDevice = {
      id: '192.168.1.50:4028',
      name: 'Z15-Pro-Rig1',
      ip: '192.168.1.50',
      port: 4028,
      protocol: 'cgminer',
      target: '192.168.1.50',
      model: 'Bitmain Antminer Z15 Pro',
      checked_at: '2026-12-08T02:55:00',
      online: true,
      status: 'ONLINE',
      hashrate: 842.5,
      hashrate_display: '842.50 kSol/s',
      hashrate_unit: 'kSol/s',
      temps_c: [64.0, 66.5, 65.0],
      temp_max_c: 66.5,
      temp_avg_c: 65.2,
      fans_rpm: [5100, 5250],
      fan_avg_rpm: 5175,
      power_w: 2580,
      accepted_shares: 940,
      rejected_shares: 3,
      hw_errors: 0,
      uptime_sec: 7200,
      pool_url: 'stratum+tcp://zec.example:3333',
      pool_worker: 'node1.z15pro',
      error: null,
    };

    const mapped = mapLiveMinerToMinerZ15(onlineDevice);
    assert.equal(mapped.status, 'ONLINE');
    assert.equal(mapped.hashrateKSol, 842.5);
    assert.equal(mapped.powerWatts, 2580);
    assert.equal(mapped.maxChipTempC, 66.5);
    assert.equal(mapped.hashboards.length, 3);
    assert.equal(mapped.fans.length, 2);
    assert.equal(mapped.rawHashrateDisplay, '842.50 kSol/s');
    assert.equal(mapped.isLiveIpDevice, true);
  });

  it('never fabricates telemetry when a real miner IP is unreachable', () => {
    const offlineDevice: LiveMinerDevice = {
      id: '192.168.1.99:4028',
      name: 'Offline-Miner',
      ip: '192.168.1.99',
      port: 4028,
      protocol: 'cgminer',
      target: '192.168.1.99',
      model: 'Bitmain Antminer Z15 Pro',
      online: false,
      status: 'OFFLINE',
      hashrate: null,
      hashrate_display: '—',
      hashrate_unit: '',
      temps_c: [],
      temp_max_c: null,
      temp_avg_c: null,
      fans_rpm: [],
      fan_avg_rpm: null,
      power_w: null,
      accepted_shares: null,
      rejected_shares: null,
      hw_errors: null,
      uptime_sec: null,
      error: 'timed out',
    };

    const [mapped] = mapLiveMinersToMinerZ15([offlineDevice]);
    assert.equal(mapped.status, 'OFFLINE');
    assert.equal(mapped.hashrateKSol, 0);
    assert.equal(mapped.powerWatts, 0);
    assert.equal(mapped.maxChipTempC, 0);
    assert.equal(mapped.hashboards.length, 0);
    assert.equal(mapped.fans.length, 0);
    assert.equal(mapped.connectionError, 'timed out');
  });
});
