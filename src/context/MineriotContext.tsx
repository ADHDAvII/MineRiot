import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import {
  MinerZ15,
  PoolServerInfo,
  HistoricalTelemetryPoint,
  MiningReward,
  WalletRecord,
  ElectricityConfig,
  OperatingExpense,
  AlertRule,
  AlertIncident,
  AuditLogEntry,
  SystemServiceStatus,
  SimulationScenario,
  PoolConfig,
  ShareEvent,
  CryptoPriceData
} from '../types/mineriot';
import {
  fetchLiveCryptoPrices,
  getInitialCryptoPrices
} from '../services/cryptoPrices';
import {
  INITIAL_POOL_INFO,
  INITIAL_REWARDS,
  INITIAL_WALLETS,
  INITIAL_ELECTRICITY_CONFIG,
  INITIAL_EXPENSES,
  INITIAL_ALERT_RULES,
  INITIAL_AUDIT_LOGS,
  INITIAL_SERVICES,
} from '../data/mockData';
import {
  createExpenseInFirestore,
  createWalletInFirestore,
  deleteWalletFromFirestore,
  saveElectricityConfigToFirestore,
  subscribeToAuditLogs,
  subscribeToElectricityConfig,
  subscribeToExpenses,
  subscribeToIncidents,
  subscribeToWallets,
  updateIncidentInFirestore,
} from '../firebase/firestoreService';
import { useAuth } from './AuthContext';
import { isFirebaseConfigured } from '../firebase/config';
import {
  calculateDailyElectricityCostInr,
  calculateFleetPowerWatts,
} from '../services/electricityCosts';
import { simulateTelemetryTick } from '../services/telemetrySimulator';

type PersistenceStatus = {
  state: 'loading' | 'ready' | 'error' | 'local' | 'unauthenticated';
  message: string;
};

const EMPTY_ELECTRICITY_CONFIG: ElectricityConfig = {
  provider: 'Not configured',
  tariffPerKwhInr: 0,
  fixedMonthlyChargesInr: 0,
  dutyTaxPct: 0,
  facilityLocation: '',
  meterReadingKwh: 0,
  meterLastRecorded: '',
};

interface MineriotContextType {
  persistenceStatus: PersistenceStatus;
  miners: MinerZ15[];
  selectedMinerId: string;
  setSelectedMinerId: (id: string) => void;
  selectedMiner: MinerZ15 | undefined;
  poolInfo: PoolServerInfo;
  historicalData: HistoricalTelemetryPoint[];
  recentShares: ShareEvent[];
  rewards: MiningReward[];
  wallets: WalletRecord[];
  electricityConfig: ElectricityConfig;
  expenses: OperatingExpense[];
  alertRules: AlertRule[];
  incidents: AlertIncident[];
  auditLogs: AuditLogEntry[];
  services: SystemServiceStatus[];
  
  // Real-time & Simulation state
  isMockMinerMode: boolean;
  setIsMockMinerMode: (val: boolean) => void;
  simulationScenario: SimulationScenario;
  setSimulationScenario: (scenario: SimulationScenario) => void;
  isLiveTickerActive: boolean;
  setIsLiveTickerActive: (val: boolean) => void;
  lastTickTimestamp: string;
  
  // Computed Fleet KPIs
  totalHashrateKSol: number;
  totalPowerWatts: number;
  fleetEfficiencySolW: number;
  onlineMinersCount: number;
  totalAcceptedShares: number;
  totalRejectedShares: number;
  shareAcceptanceRate: number;
  estimatedDailyZec: number;
  estimatedDailyInr: number;
  dailyElectricityCostInr: number;
  estimatedDailyNetProfitInr: number;
  
  // Real-time Crypto Prices & Market Intelligence
  cryptoPrices: Record<string, CryptoPriceData>;
  usdToInrRate: number;
  isPricesLoading: boolean;
  lastPriceFetchTime: string;
  cryptoPriceSource: string;
  refreshCryptoPrices: () => Promise<void>;
  currentZecPriceUsd: number;
  currentZecPriceInr: number;

  // Hardware Actions
  restartMiner: (minerId: string) => Promise<boolean>;
  updateMinerPoolConfig: (minerId: string, config: PoolConfig) => void;
  setMinerPowerMode: (minerId: string, mode: 'NORMAL' | 'ECO' | 'PERFORMANCE') => void;
  runMinerDiagnostics: (minerId: string) => Promise<{ success: boolean; details: string }>;
  toggleMinerPowerState: (minerId: string) => void;
  
  // FinOps Actions
  nextPayoutCountdown: string;
  addWallet: (wallet: Omit<WalletRecord, 'id' | 'lastUpdated'>) => Promise<void>;
  deleteWallet: (walletId: string) => Promise<void>;
  addExpense: (expense: Omit<OperatingExpense, 'id'>) => Promise<void>;
  updateElectricityConfig: (config: Partial<ElectricityConfig>) => Promise<void>;
  recordRewardPayout: (amount: number, txId: string) => Promise<void>;
  
  // Alert Actions
  acknowledgeIncident: (incidentId: string) => Promise<void>;
  resolveIncident: (incidentId: string) => Promise<void>;
  toggleAlertRule: (ruleId: string) => void;
  triggerTestAlert: (severity?: 'CRITICAL' | 'WARNING' | 'INFO') => Promise<void>;
  
  // System Actions
  addAuditLog: (action: string, category: AuditLogEntry['category'], details: string) => void;
}

const MineriotContext = createContext<MineriotContextType | undefined>(undefined);

export const MineriotProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>({
    state: isFirebaseConfigured ? 'loading' : 'local',
    message: isFirebaseConfigured
      ? 'Waiting for authenticated Firestore subscriptions.'
      : 'Local LAN real-time telemetry mode active.',
  });
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(false);
  const [miners, setMiners] = useState<MinerZ15[]>([]);
  const [selectedMinerId, setSelectedMinerId] = useState<string>('');
  const [poolInfo, setPoolInfo] = useState<PoolServerInfo>({
    ...INITIAL_POOL_INFO,
    name: 'Configured Miner Pools',
    url: '—',
    connected: false,
    poolHashrateMSol: 0,
    shares1m: 0,
    shares1h: 0,
    primaryConnected: false,
  });
  const [historicalData, setHistoricalData] = useState<HistoricalTelemetryPoint[]>([]);
  const [recentShares, setRecentShares] = useState<ShareEvent[]>([]);
  const [rewards, setRewards] = useState<MiningReward[]>(isFirebaseConfigured ? [] : INITIAL_REWARDS);
  const [wallets, setWallets] = useState<WalletRecord[]>(isFirebaseConfigured ? [] : INITIAL_WALLETS);
  const [electricityConfig, setElectricityConfig] = useState<ElectricityConfig>(
    isFirebaseConfigured ? EMPTY_ELECTRICITY_CONFIG : INITIAL_ELECTRICITY_CONFIG,
  );
  const [expenses, setExpenses] = useState<OperatingExpense[]>(isFirebaseConfigured ? [] : INITIAL_EXPENSES);
  const [alertRules, setAlertRules] = useState<AlertRule[]>(INITIAL_ALERT_RULES);
  const [incidents, setIncidents] = useState<AlertIncident[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(isFirebaseConfigured ? [] : INITIAL_AUDIT_LOGS);
  const [services, setServices] = useState<SystemServiceStatus[]>(INITIAL_SERVICES);

  const [isMockMinerMode, setIsMockMinerMode] = useState<boolean>(false);
  const [simulationScenario, setSimulationScenario] = useState<SimulationScenario>('nominal');
  const [isLiveTickerActive, setIsLiveTickerActive] = useState<boolean>(true);
  const [lastTickTimestamp, setLastTickTimestamp] = useState<string>(new Date().toLocaleTimeString('en-IN'));

  // Live Crypto Prices State
  const [cryptoPrices, setCryptoPrices] = useState<Record<string, CryptoPriceData>>(getInitialCryptoPrices);
  const [usdToInrRate, setUsdToInrRate] = useState<number>(86.45);
  const [isPricesLoading, setIsPricesLoading] = useState<boolean>(false);
  const [lastPriceFetchTime, setLastPriceFetchTime] = useState<string>(new Date().toLocaleTimeString('en-IN'));
  const [cryptoPriceSource, setCryptoPriceSource] = useState<string>('INIT');
  const simulationTickRef = useRef(0);
  const minersRef = useRef(miners);
  const poolInfoRef = useRef(poolInfo);
  const scenarioRef = useRef(simulationScenario);
  const manuallyOfflineMinerIdsRef = useRef(new Set<string>());
  minersRef.current = miners;
  poolInfoRef.current = poolInfo;
  scenarioRef.current = simulationScenario;

  const refreshCryptoPrices = useCallback(async () => {
    setIsPricesLoading(true);
    try {
      const res = await fetchLiveCryptoPrices();
      setCryptoPrices(res.prices);
      setUsdToInrRate(res.usdToInr);
      setLastPriceFetchTime(res.lastUpdated);
      setCryptoPriceSource(res.source);
    } catch (e) {
      console.error('Error refreshing prices:', e);
    } finally {
      setIsPricesLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCryptoPrices();
    const priceInterval = setInterval(() => {
      refreshCryptoPrices();
    }, 45000); // refresh every 45s
    return () => clearInterval(priceInterval);
  }, [refreshCryptoPrices]);

  // Synchronized dynamic 4-hour settlement countdown ticker
  const [nextPayoutCountdown, setNextPayoutCountdown] = useState<string>('01h 42m');

  useEffect(() => {
    const calcRemaining = () => {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMins = now.getMinutes();
      const currentSecs = now.getSeconds();
      
      const nextWindow = (Math.floor(currentHours / 4) + 1) * 4;
      const hoursLeft = (nextWindow - currentHours - 1 + 24) % 24;
      const minsLeft = 59 - currentMins;
      const secsLeft = 59 - currentSecs;
      
      return `${String(hoursLeft).padStart(2, '0')}h ${String(minsLeft).padStart(2, '0')}m ${String(secsLeft).padStart(2, '0')}s`;
    };

    setNextPayoutCountdown(calcRemaining());
    const countdownInterval = setInterval(() => {
      setNextPayoutCountdown(calcRemaining());
    }, 1000);

    return () => clearInterval(countdownInterval);
  }, []);

  const createAuditEntry = useCallback((
    action: string,
    category: AuditLogEntry['category'],
    details: string,
  ): AuditLogEntry => ({
    id: `AUD-${Date.now()}-${crypto.randomUUID()}`,
    timestamp: new Date().toISOString(),
    actor: (user?.displayName || user?.email || (isFirebaseConfigured ? 'Authenticated operator' : 'Demo operator')).slice(0, 100),
    action,
    category,
    details,
    ipAddress: 'not-collected',
  }), [user]);

  const appendAuditEntry = useCallback((entry: AuditLogEntry) => {
    setAuditLogs(prev => [entry, ...prev].slice(0, 50));
  }, []);

  const requireAuthenticatedUid = () => {
    if (!user?.uid) throw new Error('An authenticated user is required for Firestore persistence.');
    return user.uid;
  };

  const persistOrThrow = async (label: string, operation: () => Promise<void>): Promise<void> => {
    try {
      await operation();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setPersistenceStatus({ state: 'error', message: `Could not save ${label}: ${detail}` });
      throw error;
    }
  };

  const addAuditLog = useCallback((action: string, category: AuditLogEntry['category'], details: string) => {
    appendAuditEntry(createAuditEntry(action, category, details));
  }, [appendAuditEntry, createAuditEntry]);

  // Durable business records are read from Firestore only for an authenticated,
  // configured session. Simulation telemetry and miner state remain local.
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setPersistenceStatus({
        state: 'local',
        message: 'Local LAN mode active (miner IPs persist in miners.json; optional Firebase cloud sync disabled).',
      });
      return;
    }
    if (!user?.uid) {
      setRewards([]);
      setWallets([]);
      setExpenses([]);
      setIncidents([]);
      setAuditLogs([]);
      setElectricityConfig(EMPTY_ELECTRICITY_CONFIG);
      setPersistenceStatus(isAuthLoading
        ? { state: 'loading', message: 'Waiting for Firebase Authentication.' }
        : { state: 'unauthenticated', message: 'Sign in to load saved Firestore data.' });
      return;
    }

    setPersistenceStatus({ state: 'loading', message: 'Loading saved Firestore data.' });
    setRewards([]);
    setWallets([]);
    setExpenses([]);
    setIncidents([]);
    setAuditLogs([]);
    setElectricityConfig(EMPTY_ELECTRICITY_CONFIG);

    const pending = new Set([
      'wallets',
      'expenses',
      'incidents',
      'audit logs',
      'electricity config',
    ]);
    let active = true;
    let hasSubscriptionError = false;
    const markReady = (name: string) => {
      pending.delete(name);
      if (active && pending.size === 0 && !hasSubscriptionError) {
        setPersistenceStatus({ state: 'ready', message: 'Firestore subscriptions are connected.' });
      }
    };
    const markError = (name: string, error: Error) => {
      pending.delete(name);
      hasSubscriptionError = true;
      const code = 'code' in error && typeof error.code === 'string' ? ` (${error.code})` : '';
      if (active) {
        setPersistenceStatus({
          state: 'error',
          message: `Could not load ${name}${code}; persisted data is unavailable for that collection.`,
        });
      }
    };
    const acceptCollection = <T,>(name: string, setter: React.Dispatch<React.SetStateAction<T[]>>) =>
      (items: T[]) => {
        if (!active) return;
        setter(items);
        markReady(name);
      };

    const unsubscribers = [
      subscribeToWallets(acceptCollection('wallets', setWallets), error => markError('wallets', error)),
      subscribeToExpenses(acceptCollection('expenses', setExpenses), error => markError('expenses', error)),
      subscribeToIncidents(acceptCollection('incidents', setIncidents), error => markError('incidents', error)),
      subscribeToAuditLogs(acceptCollection('audit logs', setAuditLogs), error => markError('audit logs', error)),
      subscribeToElectricityConfig((config) => {
        if (!active) return;
        setElectricityConfig(config ?? EMPTY_ELECTRICITY_CONFIG);
        markReady('electricity config');
      }, error => markError('electricity config', error)),
    ];
    return () => {
      active = false;
      unsubscribers.forEach(unsubscribe => unsubscribe());
    };
  }, [isAuthLoading, user?.uid]);

  useEffect(() => {
    if (simulationScenario !== 'high_rejection') return;
    const resetMiners = minersRef.current.map(miner => ({
      ...miner,
      acceptedShares: 0,
      rejectedShares: 0,
      staleShares: 0,
    }));
    minersRef.current = resetMiners;
    setMiners(resetMiners);
    setRecentShares([]);
  }, [simulationScenario]);

  // Receive live LAN miner telemetry pushed from LiveTelemetryContext when not in simulation mode.
  useEffect(() => {
    const handler = (event: Event) => {
      if (isMockMinerMode) return;
      const custom = event as CustomEvent<MinerZ15[]>;
      const nextMiners = Array.isArray(custom.detail) ? custom.detail : [];
      minersRef.current = nextMiners;
      setMiners(nextMiners);
      setSelectedMinerId(prev => (
        nextMiners.some(m => m.id === prev) ? prev : (nextMiners[0]?.id || '')
      ));
      const onlineMiners = nextMiners.filter(m => m.status !== 'OFFLINE');
      const firstPoolUrl = onlineMiners[0]?.poolConfig.primaryUrl || nextMiners[0]?.poolConfig.primaryUrl || '—';
      setPoolInfo(prev => ({
        ...prev,
        url: firstPoolUrl,
        connected: onlineMiners.length > 0,
        primaryConnected: onlineMiners.length > 0,
        shares1m: onlineMiners.reduce((sum, m) => sum + m.acceptedShares, 0),
      }));
    };
    window.addEventListener('mineriot:live-miners', handler);
    return () => window.removeEventListener('mineriot:live-miners', handler);
  }, [isMockMinerMode]);

  // Optional simulation-only telemetry engine (disabled by default for real IP mode).
  useEffect(() => {
    if (!isLiveTickerActive || !isMockMinerMode) return;

    const interval = setInterval(() => {
      const now = new Date();
      setLastTickTimestamp(now.toLocaleTimeString('en-IN'));
      const nextTick = simulationTickRef.current + 1;
      simulationTickRef.current = nextTick;
      const activeScenario = scenarioRef.current;
      const result = simulateTelemetryTick(
        minersRef.current,
        poolInfoRef.current,
        activeScenario,
        nextTick,
        manuallyOfflineMinerIdsRef.current,
      );
      minersRef.current = result.miners;
      setMiners(result.miners);
      setPoolInfo(result.pool);
      const newShare = result.share;
      if (newShare) {
        setRecentShares(prev => [newShare, ...prev.slice(0, 14)]);
      }

      const scenario = scenarioRef.current;
      if (scenario !== 'nominal') {
        const alertDetails: Partial<Record<SimulationScenario, {
          title: string;
          message: string;
          severity: AlertIncident['severity'];
          ruleId: string;
        }>> = {
          overheat: {
            title: '[SIMULATION] PCB temperature exceeded 80°C',
            message: 'Simulated Miner #1 entered a thermal warning state; no physical sensor data was received.',
            severity: 'CRITICAL',
            ruleId: 'RULE-02',
          },
          high_rejection: {
            title: '[SIMULATION] Elevated rejected and stale shares',
            message: 'Simulated share quality is degraded; no pool connection was made.',
            severity: 'WARNING',
            ruleId: 'RULE-SHARE-QUALITY',
          },
          pool_disconnect: {
            title: '[SIMULATION] Primary Stratum endpoint failed over',
            message: 'The simulated primary endpoint is marked down and the configured fallback is selected.',
            severity: 'WARNING',
            ruleId: 'RULE-POOL-FAILOVER',
          },
          network_jitter: {
            title: '[SIMULATION] Elevated network latency',
            message: 'Simulated round-trip latency exceeded the nominal range; no network probe was sent.',
            severity: 'WARNING',
            ruleId: 'RULE-NETWORK-JITTER',
          },
          miner_offline: {
            title: '[SIMULATION] Miner #2 offline',
            message: 'Simulated Miner #2 has zero power and hashrate.',
            severity: 'CRITICAL',
            ruleId: 'RULE-MINER-OFFLINE',
          },
        };
        const alert = alertDetails[scenario];
        if (alert) {
          setIncidents(prev => {
            if (prev.some(incident => !incident.resolved && incident.ruleId === alert.ruleId)) return prev;
            return [{
              id: `INC-SIM-${scenario}-${Date.now()}`,
              timestamp: new Date().toLocaleTimeString('en-IN') + ' IST',
              acknowledged: false,
              resolved: false,
              ...alert,
            }, ...prev];
          });
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isLiveTickerActive, isMockMinerMode]);

  // Selected miner object
  const selectedMiner = miners.find(m => m.id === selectedMinerId) || miners[0];

  // Computed KPIs
  const isActiveMinerStatus = (status: MinerZ15['status']) => status === 'ONLINE' || status === 'WARNING' || status === 'CRITICAL';

  const totalHashrateKSol = Number(miners.reduce((acc, m) => acc + (isActiveMinerStatus(m.status) ? m.hashrateKSol : 0), 0).toFixed(1));
  const totalPowerWatts = calculateFleetPowerWatts(miners.map(miner => miner.powerWatts));
  const fleetEfficiencySolW = totalPowerWatts > 0 ? Number((totalHashrateKSol / totalPowerWatts).toFixed(3)) : 0;
  const onlineMinersCount = miners.filter(m => isActiveMinerStatus(m.status)).length;
  const totalAcceptedShares = miners.reduce((acc, m) => acc + m.acceptedShares, 0);
  const totalRejectedShares = miners.reduce((acc, m) => acc + m.rejectedShares + m.staleShares, 0);
  const shareAcceptanceRate = totalAcceptedShares + totalRejectedShares > 0 
    ? Number(((totalAcceptedShares / (totalAcceptedShares + totalRejectedShares)) * 100).toFixed(2))
    : 100;

  // Real-time ZEC Spot Price & Live Economics (Equihash 840 kSol/s benchmark)
  const currentZecPriceUsd = cryptoPrices['zcash']?.priceUsd || 1212.0;
  const currentZecPriceInr = cryptoPrices['zcash']?.priceInr || Number((currentZecPriceUsd * usdToInrRate).toFixed(2));
  
  // 1 kSol/s yields approx 0.000355 ZEC/day at current network diff
  const estimatedDailyZec = Number(((totalHashrateKSol / 1000) * 0.355).toFixed(4));
  const estimatedDailyInr = Number((estimatedDailyZec * currentZecPriceInr).toFixed(2));
  
  const dailyElectricityCostInr = calculateDailyElectricityCostInr(totalPowerWatts, electricityConfig);
  const estimatedDailyNetProfitInr = Number((estimatedDailyInr - dailyElectricityCostInr).toFixed(2));

  // Miner Control Operations
  const restartMiner = async (minerId: string): Promise<boolean> => {
    manuallyOfflineMinerIdsRef.current.delete(minerId);
    addAuditLog('SIMULATED_MINER_RESTART_TRIGGERED', 'HARDWARE', `Simulated soft-reboot sequence for ASIC ${minerId}`);
    
    setMiners(prev => prev.map(m => m.id === minerId ? { ...m, status: 'RESTARTING' as const, hashrateKSol: 0 } : m));
    
    return new Promise(resolve => {
      setTimeout(() => {
        setMiners(prev => prev.map(m => {
          if (m.id !== minerId) return m;
          const updated = { 
            ...m, 
            status: 'ONLINE' as const, 
            hashrateKSol: m.targetHashrateKSol || 840.0, 
            uptimeSeconds: 12 
          };
          return updated;
        }));
        addAuditLog('SIMULATED_MINER_RESTART_COMPLETED', 'HARDWARE', `ASIC ${minerId} returned to simulated nominal state.`);
        resolve(true);
      }, 4000);
    });
  };

  const updateMinerPoolConfig = (minerId: string, config: PoolConfig) => {
    setMiners(prev => prev.map(m => {
      if (m.id !== minerId) return m;
      return { ...m, poolConfig: config };
    }));
    addAuditLog('SIMULATED_STRATUM_POOL_CONFIG_UPDATED', 'CONFIG', `Updated simulated Stratum target for ${minerId} to ${config.primaryUrl}`);
  };

  const setMinerPowerMode = (minerId: string, mode: 'NORMAL' | 'ECO' | 'PERFORMANCE') => {
    setMiners(prev => prev.map(m => {
      if (m.id !== minerId) return m;
      return { ...m, powerMode: mode };
    }));
    addAuditLog('SIMULATED_POWER_PROFILE_SWITCH', 'HARDWARE', `Adjusted simulated power envelope for ${minerId} to ${mode}`);
  };

  const runMinerDiagnostics = async (minerId: string): Promise<{ success: boolean; details: string }> => {
    addAuditLog('SIMULATED_DIAGNOSTICS_RUN', 'HARDWARE', `Ran simulated BMZ15 diagnostics for ${minerId}`);
    await new Promise(r => setTimeout(r, 1200));
    return {
      success: true,
      details: 'SIMULATION ONLY: No physical ASIC was contacted and no hardware diagnostics were run.',
    };
  };

  const toggleMinerPowerState = (minerId: string) => {
    const miner = minersRef.current.find(current => current.id === minerId);
    if (!miner) return;
    const willBeOffline = miner.status !== 'OFFLINE';
    if (willBeOffline) manuallyOfflineMinerIdsRef.current.add(minerId);
    else manuallyOfflineMinerIdsRef.current.delete(minerId);
    setMiners(prev => prev.map(m => {
      if (m.id !== minerId) return m;
      addAuditLog(
        willBeOffline ? 'SIMULATED_MINER_SHUTDOWN' : 'SIMULATED_MINER_BOOT',
        'HARDWARE',
        `Simulated power toggle on ${minerId}`,
      );
      const updated = {
        ...m,
        status: (willBeOffline ? 'OFFLINE' : 'ONLINE') as MinerZ15['status'],
        hashrateKSol: willBeOffline ? 0 : (m.targetHashrateKSol || 840.0),
      };
      return updated;
    }));
  };

  // FinOps Management
  const addExpense = async (expense: Omit<OperatingExpense, 'id'>): Promise<void> => {
    const newExp: OperatingExpense = {
      ...expense,
      id: `EXP-${Date.now()}-${crypto.randomUUID()}`,
    };
    const auditEntry = createAuditEntry(
      'EXPENSE_RECORDED',
      'FINANCIAL',
      `Logged expense: ${expense.title} (₹${expense.amountInr.toLocaleString('en-IN')})`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow('expense', () => createExpenseInFirestore(newExp, requireAuthenticatedUid(), auditEntry));
      return;
    }
    setExpenses(prev => [newExp, ...prev]);
    appendAuditEntry(auditEntry);
  };

  const updateElectricityConfig = async (config: Partial<ElectricityConfig>): Promise<void> => {
    const updated = { ...electricityConfig, ...config };
    const auditEntry = createAuditEntry(
      'TARIFF_RATES_UPDATED',
      'FINANCIAL',
      `Updated electricity rate to ₹${updated.tariffPerKwhInr}/kWh`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow(
        'electricity config',
        () => saveElectricityConfigToFirestore(updated, requireAuthenticatedUid(), auditEntry),
      );
      return;
    }
    setElectricityConfig(updated);
    appendAuditEntry(auditEntry);
  };

  const recordRewardPayout = async (amount: number, txId: string): Promise<void> => {
    const newReward: MiningReward = {
      id: `REW-${Date.now()}-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      asset: 'ZEC',
      amount,
      fiatValueUsd: Number((amount * currentZecPriceUsd).toFixed(2)),
      fiatValueInr: Number((amount * currentZecPriceInr).toFixed(2)),
      payoutTxId: txId.trim(),
      blockHeight: 0,
      minerOrigin: 'Local simulation',
      status: 'SIMULATED',
    };
    setRewards(prev => [newReward, ...prev]);
    appendAuditEntry(createAuditEntry(
      'SIMULATED_PAYOUT_RECORDED_LOCAL_ONLY',
      'FINANCIAL',
      `Recorded simulated payout of ${amount} ZEC locally (TX: ${txId.slice(0, 12)}...). No payout source was verified.`,
    ));
  };

  const addWallet = async (walletData: Omit<WalletRecord, 'id' | 'lastUpdated'>): Promise<void> => {
    const newRecord: WalletRecord = {
      ...walletData,
      id: `WAL-${Date.now()}-${crypto.randomUUID()}`,
      lastUpdated: 'Just now',
    };
    const auditEntry = createAuditEntry(
      'WALLET_ADDRESS_METADATA_ADDED',
      'FINANCIAL',
      `Added shared address metadata for ${newRecord.label} (${newRecord.address.slice(0, 12)}...). Balance is not monitored.`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow('wallet metadata', () => createWalletInFirestore(newRecord, requireAuthenticatedUid(), auditEntry));
      return;
    }
    setWallets(prev => [newRecord, ...prev]);
    appendAuditEntry(auditEntry);
  };

  const deleteWallet = async (walletId: string): Promise<void> => {
    const target = wallets.find(w => w.id === walletId);
    if (!target) return;
    const auditEntry = createAuditEntry(
      'WALLET_ADDRESS_METADATA_REMOVED',
      'FINANCIAL',
      `Removed shared address metadata for ${target.label}`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow(
        'wallet deletion',
        () => deleteWalletFromFirestore(walletId, requireAuthenticatedUid(), auditEntry),
      );
      return;
    }
    setWallets(prev => prev.filter(w => w.id !== walletId));
    appendAuditEntry(auditEntry);
  };

  // Alert Management
  const acknowledgeIncident = async (incidentId: string): Promise<void> => {
    const incident = incidents.find(item => item.id === incidentId);
    if (!incident) return;
    const auditEntry = createAuditEntry(
      'INCIDENT_ACKNOWLEDGED',
      'SYSTEM',
      `Operator acknowledged incident ${incidentId}`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow('incident acknowledgement', () => updateIncidentInFirestore(
          incidentId,
          { acknowledged: true, resolved: incident.resolved },
          requireAuthenticatedUid(),
          auditEntry,
        ));
      return;
    }
    setIncidents(prev => prev.map(inc => inc.id === incidentId ? { ...inc, acknowledged: true } : inc));
    appendAuditEntry(auditEntry);
  };

  const resolveIncident = async (incidentId: string): Promise<void> => {
    const auditEntry = createAuditEntry(
      'INCIDENT_RESOLVED',
      'SYSTEM',
      `Incident ${incidentId} marked as resolved`,
    );
    if (isFirebaseConfigured) {
      await persistOrThrow('incident resolution', () => updateIncidentInFirestore(
          incidentId,
          { acknowledged: true, resolved: true },
          requireAuthenticatedUid(),
          auditEntry,
        ));
      return;
    }
    setIncidents(prev => prev.map(inc => inc.id === incidentId ? { ...inc, resolved: true, acknowledged: true } : inc));
    appendAuditEntry(auditEntry);
  };

  const toggleAlertRule = (ruleId: string) => {
    setAlertRules(prev => prev.map(r => r.id === ruleId ? { ...r, enabled: !r.enabled } : r));
  };

  const triggerTestAlert = async (severity: 'CRITICAL' | 'WARNING' | 'INFO' = 'WARNING'): Promise<void> => {
    const testInc: AlertIncident = {
      id: `INC-${Date.now()}-${crypto.randomUUID()}`,
      ruleId: 'RULE-MANUAL-TEST',
      timestamp: new Date().toLocaleTimeString('en-IN') + ' IST',
      severity,
      minerId: 'MINER-Z15-001',
      title: 'Simulation Test Alert',
      message: 'Operator-triggered simulated alert. No physical miner event or notification dispatch occurred.',
      acknowledged: false,
      resolved: false,
    };
    setIncidents(prev => [testInc, ...prev]);
    appendAuditEntry(createAuditEntry(
      'SIMULATION_TEST_ALERT_LOCAL_ONLY',
      'SYSTEM',
      `Displayed simulated test alert with severity ${severity}. No physical alert source was received.`,
    ));
  };

  return (
    <MineriotContext.Provider
      value={{
        persistenceStatus,
        miners,
        selectedMinerId,
        setSelectedMinerId,
        selectedMiner,
        poolInfo,
        historicalData,
        recentShares,
        rewards,
        wallets,
        electricityConfig,
        expenses,
        alertRules,
        incidents,
        auditLogs,
        services,
        
        isMockMinerMode,
        setIsMockMinerMode,
        simulationScenario,
        setSimulationScenario,
        isLiveTickerActive,
        setIsLiveTickerActive,
        lastTickTimestamp,
        
        totalHashrateKSol,
        totalPowerWatts,
        fleetEfficiencySolW,
        onlineMinersCount,
        totalAcceptedShares,
        totalRejectedShares,
        shareAcceptanceRate,
        estimatedDailyZec,
        estimatedDailyInr,
        dailyElectricityCostInr,
        estimatedDailyNetProfitInr,

        cryptoPrices,
        usdToInrRate,
        isPricesLoading,
        lastPriceFetchTime,
        cryptoPriceSource,
        refreshCryptoPrices,
        currentZecPriceUsd,
        currentZecPriceInr,
        
        restartMiner,
        updateMinerPoolConfig,
        setMinerPowerMode,
        runMinerDiagnostics,
        toggleMinerPowerState,
        
        nextPayoutCountdown,
        addWallet,
        deleteWallet,
        addExpense,
        updateElectricityConfig,
        recordRewardPayout,
        
        acknowledgeIncident,
        resolveIncident,
        toggleAlertRule,
        triggerTestAlert,
        
        addAuditLog,
      }}
    >
      {(persistenceStatus.state === 'error' || persistenceStatus.state === 'unauthenticated') && !isBannerDismissed && (
        <div
          role={persistenceStatus.state === 'error' ? 'alert' : 'status'}
          aria-live={persistenceStatus.state === 'error' ? 'assertive' : 'polite'}
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            persistenceStatus.state === 'error'
              ? 'border-red-500/40 bg-red-950/80 text-red-200'
              : 'border-amber-500/40 bg-amber-950/70 text-amber-100'
          }`}
          data-persistence-state={persistenceStatus.state}
        >
          <span>
            <strong className="mr-2 uppercase">{persistenceStatus.state}:</strong>
            {persistenceStatus.message}
          </span>
          <button
            type="button"
            onClick={() => setIsBannerDismissed(true)}
            aria-label="Dismiss status notice"
            className="ml-4 rounded border border-current/30 px-1.5 py-0.5 text-[10px] opacity-80 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}
      {children}
    </MineriotContext.Provider>
  );
};

export const useMineriot = () => {
  const context = useContext(MineriotContext);
  if (!context) {
    throw new Error('useMineriot must be used within a MineriotProvider');
  }
  return context;
};
