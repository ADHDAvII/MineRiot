import type { FanTelemetry, HashboardTelemetry, MinerStatus, MinerZ15 } from '../types/mineriot.js';

export interface LiveMinerDevice {
  id: string;
  name: string;
  ip: string;
  port: number;
  protocol: string;
  target: string;
  model: string;
  owner_id?: string | null;
  owner_email?: string | null;
  enabled?: boolean;
  checked_at?: string;
  online: boolean;
  status: string;
  detected_model?: string | null;
  hashrate: number | null;
  hashrate_display: string;
  hashrate_unit: string;
  temps_c: number[];
  temp_max_c: number | null;
  temp_avg_c: number | null;
  fans_rpm: number[];
  fan_avg_rpm: number | null;
  power_w: number | null;
  accepted_shares: number | null;
  rejected_shares: number | null;
  hw_errors: number | null;
  uptime_sec: number | null;
  pool_url?: string | null;
  pool_worker?: string | null;
  latency_ms?: number | null;
  extranonce1?: string | null;
  stratum_difficulty?: number | null;
  error?: string | null;
}

export type MinerProtocol = 'cgminer' | 'stratum' | 'stratum+ssl' | 'nicehash' | 'http';

export interface AddMinerRequest {
  name?: string;
  target: string;
  port?: number;
  protocol?: MinerProtocol;
  model?: string;
  worker?: string;
  password?: string;
}

export interface MinerDiagnosticCheck {
  step: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface MinerDiagnosticReport {
  ok?: boolean;
  healthy: boolean;
  checks: MinerDiagnosticCheck[];
  diagnosis: string;
  recommendation?: string;
  miner?: LiveMinerDevice | null;
}

export interface MinerApiResponse {
  ok?: boolean;
  error?: string;
  miner?: LiveMinerDevice;
  miners: LiveMinerDevice[];
  polled_at?: string | null;
}

function toKSolEquivalent(device: LiveMinerDevice): number {
  if (!device.online || device.hashrate === null || !Number.isFinite(device.hashrate)) {
    return 0;
  }
  const unit = (device.hashrate_unit || '').toLowerCase();
  if (unit === 'sol/s') {
    return Number((device.hashrate / 1000).toFixed(3));
  }
  return Number(device.hashrate.toFixed(2));
}

function mapStatus(device: LiveMinerDevice): MinerStatus {
  if (!device.online) return 'OFFLINE';
  const maxTemp = device.temp_max_c ?? 0;
  if (maxTemp >= 85) return 'CRITICAL';
  if (maxTemp >= 78) return 'WARNING';
  return 'ONLINE';
}

export function mapLiveMinerToMinerZ15(device: LiveMinerDevice): MinerZ15 {
  const ksol = toKSolEquivalent(device);
  const powerWatts = device.online && device.power_w !== null ? Math.round(device.power_w) : 0;
  const maxTemp = device.online && device.temp_max_c !== null ? device.temp_max_c : 0;
  const avgTemp = device.online && device.temp_avg_c !== null ? device.temp_avg_c : maxTemp;
  const boardTemps = Array.isArray(device.temps_c) ? device.temps_c : [];
  const boardCount = boardTemps.length;
  const perBoardRate = boardCount > 0 ? Number((ksol / boardCount).toFixed(2)) : 0;

  const hashboards: HashboardTelemetry[] = device.online
    ? boardTemps.map((tempC, idx) => ({
        boardId: idx + 1,
        chipCount: 0,
        hashrateKSol: perBoardRate,
        inletTempC: Math.max(0, Number((tempC - 4).toFixed(1))),
        outletTempC: tempC,
        voltageV: 0,
        hwErrors: idx === 0 ? (device.hw_errors ?? 0) : 0,
        status: tempC >= 85 ? 'CRITICAL' : tempC >= 78 ? 'WARNING' : 'NOMINAL',
      }))
    : [];

  const fans: FanTelemetry[] = device.online
    ? (Array.isArray(device.fans_rpm) ? device.fans_rpm : []).map((rpm, idx) => ({
        fanId: idx + 1,
        location: idx % 2 === 0 ? 'INLET' : 'OUTLET',
        rpm,
        dutyCyclePct: Math.min(100, Math.round((rpm / 6500) * 100)),
        status: rpm > 0 ? 'NOMINAL' : 'FAULT',
      }))
    : [];

  return {
    id: device.id,
    name: device.name || device.ip,
    model: device.model || device.detected_model || 'Antminer / ASIC',
    algorithm: device.protocol === 'cgminer' ? 'CGMiner RPC (:4028)' : `HTTP JSON (${device.protocol})`,
    ipAddress: device.ip,
    macAddress: 'LIVE-LAN',
    vlan: `PORT-${device.port}`,
    firmwareVersion: device.protocol.toUpperCase(),
    serialNumber: device.id,
    status: mapStatus(device),
    uptimeSeconds: device.uptime_sec ?? 0,
    hashrateKSol: ksol,
    targetHashrateKSol: ksol,
    powerWatts,
    powerMode: 'NORMAL',
    efficiencySolW: powerWatts > 0 && ksol > 0 ? Number(((ksol * 1000) / powerWatts).toFixed(2)) : 0,
    avgTempC: avgTemp,
    maxChipTempC: maxTemp,
    hashboards,
    fans,
    acceptedShares: device.accepted_shares ?? 0,
    rejectedShares: device.rejected_shares ?? 0,
    staleShares: 0,
    lastShareTime: device.checked_at || '—',
    poolConfig: {
      primaryUrl: device.pool_url || 'Unreported',
      workerName: device.pool_worker || device.name || device.ip,
      fallbackUrl: '—',
      fallbackWorker: '—',
    },
    pingMs: device.online ? 1 : 0,
    isLiveIpDevice: true,
    rawHashrateDisplay: device.hashrate_display || (device.online ? '0' : '—'),
    connectionError: device.error ?? null,
    protocol: device.protocol,
    port: device.port,
  };
}

export function mapLiveMinersToMinerZ15(devices: LiveMinerDevice[]): MinerZ15[] {
  return devices.map(mapLiveMinerToMinerZ15);
}

export async function fetchLiveMiners(): Promise<MinerApiResponse | null> {
  try {
    const res = await fetch('/api/miners', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as MinerApiResponse;
    return Array.isArray(data?.miners) ? data : null;
  } catch {
    return null;
  }
}

async function parseMinerJson<T extends { error?: string }>(res: Response, fallbackMsg: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`${fallbackMsg} (${res.status})`);
  }
  const data = (await res.json()) as T;
  if (!res.ok) {
    throw new Error(data.error || `${fallbackMsg} (${res.status})`);
  }
  return data;
}

export async function addMinerIp(payload: AddMinerRequest): Promise<MinerApiResponse> {
  const res = await fetch('/api/miners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  return parseMinerJson<MinerApiResponse>(res, 'Failed to add miner');
}

export async function toggleMinerEnabled(id: string, enabled: boolean): Promise<MinerApiResponse> {
  const res = await fetch('/api/miners/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ id, enabled }),
  });
  return parseMinerJson<MinerApiResponse>(res, 'Failed to toggle miner');
}

export async function removeMinerIp(idOrIp: string): Promise<LiveMinerDevice[]> {
  const res = await fetch('/api/miners/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ id: idOrIp }),
  });
  const data = await parseMinerJson<MinerApiResponse>(res, 'Failed to remove miner');
  return Array.isArray(data.miners) ? data.miners : [];
}

export async function pollMinersNow(): Promise<LiveMinerDevice[] | null> {
  try {
    const res = await fetch('/api/miners/poll', {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as MinerApiResponse;
    return Array.isArray(data.miners) ? data.miners : null;
  } catch {
    return null;
  }
}

export async function diagnoseMinerIp(payload: {
  target: string;
  port?: number;
  protocol?: MinerProtocol;
  worker?: string;
  name?: string;
}): Promise<MinerDiagnosticReport> {
  const res = await fetch('/api/miners/diagnose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  return parseMinerJson<MinerDiagnosticReport & { error?: string }>(res, 'Diagnostics probe failed');
}
