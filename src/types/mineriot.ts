/**
 * MINERIOT - Type Definitions
 * Industrial Private Mining Infrastructure & Telemetry
 */

export type MinerStatus = 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE' | 'RESTARTING';

export type SimulationScenario = 
  | 'nominal' 
  | 'overheat' 
  | 'high_rejection' 
  | 'pool_disconnect' 
  | 'network_jitter' 
  | 'miner_offline';

export interface HashboardTelemetry {
  boardId: number;
  chipCount: number;
  hashrateKSol: number;
  inletTempC: number;
  outletTempC: number;
  voltageV: number;
  hwErrors: number;
  status: 'NOMINAL' | 'WARNING' | 'CRITICAL';
}

export interface FanTelemetry {
  fanId: number;
  location: 'INLET' | 'OUTLET';
  rpm: number;
  dutyCyclePct: number;
  status: 'NOMINAL' | 'FAULT';
}

export interface PoolConfig {
  primaryUrl: string;
  workerName: string;
  workerPassword?: string;
  fallbackUrl: string;
  fallbackWorker: string;
}

export interface MinerZ15 {
  id: string; // e.g. "MINER-Z15PRO-001"
  name: string; // e.g. "Z15-Pro-Alpha"
  model: string;
  algorithm: string;
  ipAddress: string;
  macAddress: string;
  vlan: string;
  firmwareVersion: string;
  serialNumber: string;
  status: MinerStatus;
  uptimeSeconds: number;

  // Real-time telemetry
  hashrateKSol: number; // e.g. 840.0 kSol/s (Z15 Pro)
  targetHashrateKSol: number; // 840.0 kSol/s
  powerWatts: number; // ~2560 W (Z15 Pro) / ~1510 W (Z15)
  powerMode: 'NORMAL' | 'ECO' | 'PERFORMANCE';
  efficiencySolW: number; // Sol/s per Watt

  avgTempC: number;
  maxChipTempC: number;

  hashboards: HashboardTelemetry[];
  fans: FanTelemetry[];

  acceptedShares: number;
  rejectedShares: number;
  staleShares: number;
  lastShareTime: string;

  poolConfig: PoolConfig;
  pingMs: number;
  isLiveIpDevice?: boolean;
  rawHashrateDisplay?: string;
  connectionError?: string | null;
  protocol?: string;
  port?: number;
}

export interface PoolServerInfo {
  name: string;
  url: string;
  connected: boolean;
  stratumVersion: string;
  poolHashrateMSol: number;
  currentDifficulty: string;
  networkBlockHeight: number;
  latencyMs: number;
  lastBlockFoundTime: string;
  shares1m: number;
  shares1h: number;
  usingFallback?: boolean;
  primaryConnected?: boolean;
}

export interface ShareEvent {
  id: string;
  timestamp: string;
  minerId: string;
  worker: string;
  difficulty: number;
  status: 'ACCEPTED' | 'REJECTED' | 'STALE';
  reason?: string;
  latencyMs: number;
}

export interface ChipReading {
  id: string;
  temperatureC: number;
  hashrateSol: number;
  status: 'NOMINAL' | 'WARNING' | 'FAULT';
}

export interface LiveTelemetrySample {
  timestamp: number;
  hashrateKSol: number;
  powerWatts: number;
  temperatureC: number;
}

export interface SimulationTick {
  miners: MinerZ15[];
  share: ShareEvent | null;
  pool: PoolServerInfo;
}

export interface HistoricalTelemetryPoint {
  time: string; // "14:00"
  totalHashrateKSol: number;
  targetHashrateKSol: number;
  powerDrawWatts: number;
  avgTempC: number;
  ambientTempC: number;
  acceptedRate: number;
  rejectedRate: number;
}

export interface MiningReward {
  id: string;
  timestamp: string;
  asset: 'ZEC';
  amount: number;
  fiatValueUsd: number;
  fiatValueInr: number;
  payoutTxId: string;
  blockHeight: number;
  minerOrigin: string;
  status: 'CONFIRMED' | 'PENDING' | 'SIMULATED';
}

export interface WalletRecord {
  id: string;
  label: string;
  asset: string;
  network: string;
  addressType: 'Transparent (t-addr)' | 'Shielded (z-addr)';
  address: string;
  balance?: number;
  unconfirmedBalance?: number;
  lastUpdated?: string;
  explorerUrl: string;
}

export interface ElectricityConfig {
  provider: string; // "UPPCL (Uttar Pradesh Power Corporation Ltd)"
  tariffPerKwhInr: number; // ₹8.25
  fixedMonthlyChargesInr: number; // ₹1450
  dutyTaxPct: number; // 5%
  facilityLocation: string; // "Tiwaripur, Prayagraj, UP, India"
  meterReadingKwh: number;
  meterLastRecorded: string;
}

export interface OperatingExpense {
  id: string;
  date: string;
  category: 'ELECTRICITY' | 'HARDWARE' | 'COOLING_VENTILATION' | 'INTERNET_NETWORK' | 'FACILITY_MAINTENANCE';
  title: string;
  amountInr: number;
  vendor: string;
  invoiceRef: string;
  notes: string;
}

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  metric: string;
  condition: '>' | '<' | '==';
  threshold: number;
  unit: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  enabled: boolean;
}

export interface AlertIncident {
  id: string;
  ruleId: string;
  timestamp: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  minerId?: string;
  title: string;
  message: string;
  acknowledged: boolean;
  resolved: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  category: 'CONFIG' | 'AUTH' | 'HARDWARE' | 'FINANCIAL' | 'SYSTEM';
  details: string;
  ipAddress: string;
}

export interface SystemServiceStatus {
  name: string;
  identifier: string;
  status: 'HEALTHY' | 'DEGRADED' | 'DOWN';
  uptimePct: number;
  latencyMs: number;
  lastCheck: string;
}

export interface CryptoPriceData {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  priceInr: number;
  change24h: number;
  algorithm?: string;
  isMineable?: boolean;
  networkHashrateDisplay?: string;
  lastUpdated: string;
}

export interface AsicModel {
  id: string;
  name: string;
  manufacturer: 'Bitmain' | 'MicroBT' | 'IceRiver' | 'Jasminer' | 'Goldshell' | 'Canaan' | 'Innosilicon';
  coinSymbol: string;
  coinId: string;
  coinName: string;
  algorithm: string;
  hashrate: number;
  hashrateUnit: 'TH/s' | 'GH/s' | 'MH/s' | 'kSol/s';
  hashrateDisplay: string;
  powerWatts: number;
  efficiency: string;
  cooling: string;
  releaseYear: number;
  retailPriceUsd: number;
  retailPriceInr: number;
  dailyYieldEstimate: number; // Daily primary coin reward
  dualCoinYieldEstimate?: {
    coinSymbol: string;
    coinId: string;
    coinName: string;
    dailyYield: number;
  };
  description?: string;
}
