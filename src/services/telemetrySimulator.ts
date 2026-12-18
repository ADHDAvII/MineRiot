import type {
  HashboardTelemetry,
  ChipReading,
  MinerZ15,
  PoolServerInfo,
  ShareEvent,
  SimulationTick,
  SimulationScenario,
} from '../types/mineriot';

const round = (value: number, precision = 1): number =>
  Number.isFinite(value) ? Number(value.toFixed(precision)) : 0;

const bounded = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

function isOnlineStatus(status: MinerZ15['status']): boolean {
  return status === 'ONLINE' || status === 'WARNING' || status === 'CRITICAL';
}

function getModeTargets(
  mode: MinerZ15['powerMode'],
  model: MinerZ15['model'] = 'Bitmain Antminer Z15 Pro',
): {
  hashrate: number;
  power: number;
  temperature: number;
} {
  if (model === 'Bitmain Antminer Z15') {
    if (mode === 'ECO') return { hashrate: 360, power: 1280, temperature: 56 };
    if (mode === 'PERFORMANCE') return { hashrate: 438, power: 1640, temperature: 67 };
    return { hashrate: 420, power: 1510, temperature: 62 };
  }
  if (mode === 'ECO') return { hashrate: 720, power: 2200, temperature: 56 };
  if (mode === 'PERFORMANCE') return { hashrate: 880, power: 2750, temperature: 67 };
  return { hashrate: 840, power: 2560, temperature: 62 };
}

function updateBoards(
  miner: MinerZ15,
  hashrate: number,
  averageTemp: number,
  online: boolean,
  overheated: boolean,
  tick: number,
): HashboardTelemetry[] {
  return miner.hashboards.map((board, index) => {
    const boardTempOffset = index * 0.8;
    const wave = Math.sin((tick + index * 7) / 8) * 0.25;
    const inletTempC = online ? round(averageTemp - 6 + boardTempOffset + wave) : 26;
    const outletTempC = online
      ? round(averageTemp + 4.5 + boardTempOffset * 1.5 + wave)
      : 28;
    const boardHashrate = online
      ? round(hashrate / miner.hashboards.length + Math.sin((tick + index * 11) / 6) * 0.25)
      : 0;

    return {
      ...board,
      hashrateKSol: boardHashrate,
      inletTempC,
      outletTempC,
      voltageV: online ? round(12.05 + Math.sin((tick + index) / 9) * 0.04, 2) : 0,
      status: overheated && index === 0
        ? 'CRITICAL'
        : outletTempC > 80
          ? 'CRITICAL'
          : outletTempC > 75
            ? 'WARNING'
            : 'NOMINAL',
    };
  });
}

function createShare(
  miners: readonly MinerZ15[],
  scenario: SimulationScenario,
  tick: number,
): ShareEvent | null {
  if (tick % 2 !== 0 || scenario === 'miner_offline' && !miners.some(miner => isOnlineStatus(miner.status))) {
    return null;
  }
  const eligibleMiners = miners.filter(miner => isOnlineStatus(miner.status));
  if (eligibleMiners.length === 0) return null;
  const miner = eligibleMiners[Math.floor(tick / 2) % eligibleMiners.length];
  const highRejection = scenario === 'high_rejection';
  const status: ShareEvent['status'] = highRejection
    ? tick % 20 === 0 ? 'STALE' : tick % 20 === 2 ? 'REJECTED' : 'ACCEPTED'
    : tick % 1000 === 0 ? 'REJECTED' : 'ACCEPTED';

  return {
    id: `SIM-SH-${tick}`,
    timestamp: `SIM+${String(tick).padStart(6, '0')}s`,
    minerId: miner.id,
    worker: miner.poolConfig.workerName.split('.')[1] || miner.name,
    difficulty: 131072,
    status,
    ...(status !== 'ACCEPTED' ? { reason: highRejection ? 'Simulated network share quality event' : 'Simulated share event' } : {}),
    latencyMs: scenario === 'network_jitter' ? 140 + (tick % 9) : 28 + (tick % 5),
  };
}

export function simulateTelemetryTick(
  miners: readonly MinerZ15[],
  pool: PoolServerInfo,
  scenario: SimulationScenario,
  tick: number,
  manuallyOfflineMinerIds: ReadonlySet<string> = new Set(),
): SimulationTick {
  const nextMiners = miners.map((miner, index) => {
    const targets = getModeTargets(miner.powerMode, miner.model);
    const wave = Math.sin((tick + index * 13) / 5);
    const offlineByScenario = scenario === 'miner_offline' && index === 1;
    const manuallyOffline = manuallyOfflineMinerIds.has(miner.id);
    const restarting = miner.status === 'RESTARTING';
    const online = !offlineByScenario && !manuallyOffline && !restarting;
    const overheated = scenario === 'overheat' && index === 0;
    const hashrate = online
      ? round(Math.max(0, targets.hashrate + wave * 1.5 - (overheated ? 30 : 0)))
      : 0;
    const powerWatts = online ? Math.round(targets.power + wave * 6) : 0;
    const avgTempC = online
      ? round(targets.temperature + wave * 0.35 + (overheated ? 22.8 : 0))
      : 28;
    const maxChipTempC = online
      ? round(avgTempC + (overheated ? 4.5 : 6.2) + Math.abs(wave) * 0.4)
      : 28;
    const status: MinerZ15['status'] = offlineByScenario
      ? 'OFFLINE'
      : manuallyOffline
        ? 'OFFLINE'
        : restarting
        ? 'RESTARTING'
        : overheated
          ? 'CRITICAL'
          : miner.status === 'OFFLINE' && scenario === 'miner_offline'
            ? 'OFFLINE'
            : 'ONLINE';
    const fanRpm = online
      ? overheated ? 6350 + ((tick + index) % 4) * 15 : 5800 + ((tick + index) % 9) * 35
      : 0;

    return {
      ...miner,
      status,
      hashrateKSol: hashrate,
      powerWatts,
      avgTempC,
      maxChipTempC,
      efficiencySolW: powerWatts > 0 ? round(hashrate / powerWatts, 3) : 0,
      uptimeSeconds: online ? miner.uptimeSeconds + 1 : miner.uptimeSeconds,
      acceptedShares: miner.acceptedShares,
      rejectedShares: miner.rejectedShares,
      staleShares: miner.staleShares,
      lastShareTime: miner.lastShareTime,
      hashboards: updateBoards(miner, hashrate, avgTempC, online, overheated, tick),
      fans: miner.fans.map((fan, fanIndex) => ({
        ...fan,
        rpm: fanRpm === 0 ? 0 : fanRpm + fanIndex * 35,
        dutyCyclePct: online ? overheated ? 100 : bounded(Math.round(fanRpm / 64), 0, 100) : 0,
        status: online ? 'NOMINAL' as const : 'FAULT' as const,
      })),
      pingMs: scenario === 'network_jitter' ? 140 + ((tick + index) % 9) : 28 + ((tick + index) % 5),
    };
  });

  const primaryConfig = nextMiners[0]?.poolConfig;
  const usingFallback = scenario === 'pool_disconnect';
  const nextPool: PoolServerInfo = {
    ...pool,
    name: usingFallback ? 'Simulated fallback pool' : '2Miners ZEC Equihash Pool',
    url: usingFallback ? primaryConfig?.fallbackUrl ?? pool.url : primaryConfig?.primaryUrl ?? pool.url,
    connected: true,
    usingFallback,
    primaryConnected: !usingFallback,
    latencyMs: scenario === 'network_jitter' ? 140 + (tick % 9) : 28 + (tick % 5),
  };
  const share = createShare(nextMiners, scenario, tick);
  if (share) {
    const minerIndex = nextMiners.findIndex(miner => miner.id === share.minerId);
    const miner = nextMiners[minerIndex];
    nextMiners[minerIndex] = {
      ...miner,
      acceptedShares: miner.acceptedShares + (share.status === 'ACCEPTED' ? 1 : 0),
      rejectedShares: miner.rejectedShares + (share.status === 'REJECTED' ? 1 : 0),
      staleShares: miner.staleShares + (share.status === 'STALE' ? 1 : 0),
      lastShareTime: 'Just now',
    };
  }

  return {
    miners: nextMiners,
    share,
    pool: nextPool,
  };
}

export function createChipReadings(
  board: HashboardTelemetry,
  scenario: SimulationScenario,
  minerIndex: number,
  tick: number,
): ChipReading[] {
  return Array.from({ length: 72 }, (_, index) => {
    const overheatOffset = scenario === 'overheat' && minerIndex === 0
      ? index % 12 === 0 ? 4.5 : index % 5 === 0 ? 2 : 0
      : 0;
    const variation = ((index * 7 + board.boardId * 3 + tick) % 13) / 10 - 0.6;
    const temperatureC = round(board.outletTempC + variation + overheatOffset);
    return {
      id: `HB${board.boardId}-ASIC${String(index + 1).padStart(2, '0')}`,
      temperatureC,
      hashrateSol: round((board.hashrateKSol * 1000 / 72) * (temperatureC > 85 ? 0.72 : 1), 2),
      status: temperatureC > 85 ? 'FAULT' : temperatureC >= 75 ? 'WARNING' : 'NOMINAL',
    };
  });
}
