import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchBackendSnapshot,
  fetchPublicFeed,
  postBackendJson,
  type UnifiedTelemetrySnapshot,
  type ZipProjectSummary,
} from '../services/liveFeedService';
import {
  addMinerIp,
  fetchLiveMiners,
  mapLiveMinersToMinerZ15,
  pollMinersNow,
  removeMinerIp,
  toggleMinerEnabled,
  type AddMinerRequest,
  type LiveMinerDevice,
} from '../services/minerIpClient';
import { useAuth } from './AuthContext';
import { useMineriot } from './MineriotContext';

export type ThemeMode = 'amoled' | 'dim-slate' | 'frosted' | 'light';
export type ThemeAccent = 'mint' | 'ocean' | 'violet' | 'amber' | 'rose';

export interface UiThemeSettings {
  mode: ThemeMode;
  accent: ThemeAccent;
  glassOpacity: number;
  glassEnabled: boolean;
}

const THEME_STORAGE_KEY = 'mineriot_ui_theme_v3';
const LEGACY_THEME_STORAGE_KEY = 'mineriot_ui_theme_v2';
const DEFAULT_THEME: UiThemeSettings = {
  mode: 'amoled',
  accent: 'ocean',
  glassOpacity: 0.72,
  glassEnabled: false,
};

function readStoredTheme(): UiThemeSettings {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    const isLegacy = raw === null;
    const stored = raw ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (!stored) return DEFAULT_THEME;
    const parsed = JSON.parse(stored) as {
      mode?: string;
      accent?: string;
      glassOpacity?: unknown;
      glassEnabled?: unknown;
    };
    const mode: ThemeMode = isLegacy
      ? parsed.mode === 'glass'
        ? 'frosted'
        : parsed.mode === 'amoled'
          ? 'amoled'
          : 'dim-slate'
      : parsed.mode && ['amoled', 'dim-slate', 'frosted', 'light'].includes(parsed.mode)
        ? parsed.mode as ThemeMode
        : DEFAULT_THEME.mode;
    const accent: ThemeAccent = isLegacy
      ? parsed.accent === 'ocean'
        ? 'ocean'
        : parsed.accent === 'violet'
          ? 'violet'
          : parsed.accent === 'sunset'
            ? 'amber'
            : 'mint'
      : parsed.accent && ['mint', 'ocean', 'violet', 'amber', 'rose'].includes(parsed.accent)
        ? parsed.accent as ThemeAccent
        : DEFAULT_THEME.accent;
    return {
      mode,
      accent,
      glassOpacity: typeof parsed.glassOpacity === 'number' ? Math.min(0.95, Math.max(0.35, parsed.glassOpacity)) : 0.72,
      glassEnabled: typeof parsed.glassEnabled === 'boolean' ? parsed.glassEnabled : isLegacy && parsed.mode === 'glass',
    };
  } catch {
    return DEFAULT_THEME;
  }
}

export function detectIsIosPlatform(): boolean {
  if (typeof document !== 'undefined' && document.body?.dataset?.platform === 'ios') {
    return true;
  }
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
  }
  return false;
}

interface LiveTelemetryContextValue {
  backendConnected: boolean;
  isPollingMiners: boolean;
  isRefreshingBackend: boolean;
  liveFeed: UnifiedTelemetrySnapshot | null;
  configuredMiners: LiveMinerDevice[];
  isIosPlatform: boolean;
  themeSettings: UiThemeSettings;
  setThemeMode: (mode: ThemeMode) => void;
  setThemeAccent: (accent: ThemeAccent) => void;
  setGlassOpacity: (opacity: number) => void;
  setGlassEnabled: (enabled: boolean) => void;
  addLiveMiner: (req: AddMinerRequest) => Promise<LiveMinerDevice | undefined>;
  toggleLiveMiner: (id: string, enabled: boolean) => Promise<LiveMinerDevice | undefined>;
  removeLiveMiner: (idOrIp: string) => Promise<void>;
  pollLiveMiners: () => Promise<void>;
  refreshLiveBackend: () => Promise<void>;
  setBackendInterval: (seconds: number) => Promise<boolean>;
  addCustomSite: (name: string, url: string, selector?: string) => Promise<boolean>;
  deleteCustomSite: (name: string) => Promise<boolean>;
  uploadZipProject: (filename: string, dataB64: string) => Promise<ZipProjectSummary | null>;
  clearZipProject: () => Promise<boolean>;
}

const LiveTelemetryContext = createContext<LiveTelemetryContextValue | undefined>(undefined);

export const LiveTelemetryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isMockMinerMode } = useMineriot();
  const { iamEnabled, iamUser } = useAuth();
  const [liveFeed, setLiveFeed] = useState<UnifiedTelemetrySnapshot | null>(null);
  const [configuredMiners, setConfiguredMiners] = useState<LiveMinerDevice[]>([]);
  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [isPollingMiners, setIsPollingMiners] = useState<boolean>(false);
  const [isRefreshingBackend, setIsRefreshingBackend] = useState<boolean>(false);
  const [themeSettings, setThemeSettings] = useState<UiThemeSettings>(readStoredTheme);
  const syncSeqRef = useRef(0);

  const isIosPlatform = useMemo(() => detectIsIosPlatform(), []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', themeSettings.mode);
    root.setAttribute('data-accent', themeSettings.accent);
    root.setAttribute('data-glass', String(themeSettings.glassEnabled));
    root.style.setProperty('--glass-opacity', String(themeSettings.glassOpacity));
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(themeSettings));
    } catch {
      // ignore storage quota errors
    }
  }, [themeSettings]);

  const publishMinersToFleet = useCallback((devices: LiveMinerDevice[]) => {
    setConfiguredMiners(devices);
    if (!isMockMinerMode && typeof window !== 'undefined') {
      const mapped = mapLiveMinersToMinerZ15(devices);
      window.dispatchEvent(new CustomEvent('mineriot:live-miners', { detail: mapped }));
    }
  }, [isMockMinerMode]);

  const syncFromBackend = useCallback(async () => {
    const reqId = ++syncSeqRef.current;
    if (iamEnabled && !iamUser) {
      publishMinersToFleet([]);
      const publicSnap = await fetchPublicFeed();
      if (syncSeqRef.current !== reqId) return;
      if (publicSnap) {
        setLiveFeed(publicSnap);
        setBackendConnected(true);
      } else {
        setLiveFeed(null);
        setBackendConnected(false);
      }
      return;
    }
    const [snap, minersRes] = await Promise.all([fetchBackendSnapshot(), fetchLiveMiners()]);
    if (syncSeqRef.current !== reqId) return;
    if (snap) {
      setLiveFeed(snap);
      setBackendConnected(true);
      if (minersRes?.miners) {
        publishMinersToFleet(minersRes.miners);
      } else if (Array.isArray(snap.live_miners)) {
        publishMinersToFleet(snap.live_miners);
      }
    } else if (minersRes?.miners) {
      setBackendConnected(true);
      publishMinersToFleet(minersRes.miners);
    } else {
      setBackendConnected(false);
    }
  }, [iamEnabled, iamUser, publishMinersToFleet]);

  useEffect(() => {
    void syncFromBackend();
    const id = window.setInterval(() => {
      void syncFromBackend();
    }, 5000);
    return () => window.clearInterval(id);
  }, [syncFromBackend]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeSettings(prev => ({
      ...prev,
      mode,
      glassEnabled: mode === 'amoled' ? false : mode === 'frosted' ? true : prev.glassEnabled,
    }));
  }, []);

  const setThemeAccent = useCallback((accent: ThemeAccent) => {
    setThemeSettings(prev => ({ ...prev, accent }));
  }, []);

  const setGlassOpacity = useCallback((glassOpacity: number) => {
    setThemeSettings(prev => ({ ...prev, glassOpacity: Math.min(0.95, Math.max(0.35, glassOpacity)) }));
  }, []);

  const setGlassEnabled = useCallback((glassEnabled: boolean) => {
    setThemeSettings(prev => ({ ...prev, glassEnabled }));
  }, []);

  const addLiveMiner = useCallback(async (req: AddMinerRequest) => {
    setIsPollingMiners(true);
    try {
      const res = await addMinerIp(req);
      publishMinersToFleet(res.miners);
      setBackendConnected(true);
      return res.miner;
    } finally {
      setIsPollingMiners(false);
    }
  }, [publishMinersToFleet]);

  const removeLiveMiner = useCallback(async (idOrIp: string) => {
    const next = await removeMinerIp(idOrIp);
    publishMinersToFleet(next);
  }, [publishMinersToFleet]);

  const toggleLiveMiner = useCallback(async (id: string, enabled: boolean) => {
    setIsPollingMiners(true);
    try {
      const res = await toggleMinerEnabled(id, enabled);
      publishMinersToFleet(res.miners);
      return res.miner;
    } finally {
      setIsPollingMiners(false);
    }
  }, [publishMinersToFleet]);

  const pollLiveMiners = useCallback(async () => {
    setIsPollingMiners(true);
    try {
      const next = await pollMinersNow();
      if (next) {
        publishMinersToFleet(next);
        setBackendConnected(true);
      }
    } finally {
      setIsPollingMiners(false);
    }
  }, [publishMinersToFleet]);

  const refreshLiveBackend = useCallback(async () => {
    setIsRefreshingBackend(true);
    try {
      await postBackendJson('/api/refresh');
      await pollLiveMiners();
      await syncFromBackend();
    } finally {
      setIsRefreshingBackend(false);
    }
  }, [pollLiveMiners, syncFromBackend]);

  const setBackendInterval = useCallback(async (seconds: number) => {
    const ok = await postBackendJson('/api/interval', { interval_seconds: seconds });
    if (ok) await syncFromBackend();
    return ok;
  }, [syncFromBackend]);

  const addCustomSite = useCallback(async (name: string, url: string, selector = '') => {
    const ok = await postBackendJson('/api/sites', { name, url, selector });
    if (ok) {
      await syncFromBackend();
    }
    return ok;
  }, [syncFromBackend]);

  const deleteCustomSite = useCallback(async (name: string) => {
    const ok = await postBackendJson('/api/sites/delete', { name });
    if (ok) {
      await syncFromBackend();
    }
    return ok;
  }, [syncFromBackend]);

  const uploadZipProject = useCallback(async (filename: string, dataB64: string): Promise<ZipProjectSummary | null> => {
    try {
      const res = await fetch('/api/upload-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, data_b64: dataB64 }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { zip_project?: ZipProjectSummary };
      await syncFromBackend();
      return data.zip_project ?? null;
    } catch {
      return null;
    }
  }, [syncFromBackend]);

  const clearZipProject = useCallback(async () => {
    const ok = await postBackendJson('/api/zip/clear');
    if (ok) await syncFromBackend();
    return ok;
  }, [syncFromBackend]);

  return (
    <LiveTelemetryContext.Provider
      value={{
        backendConnected,
        isPollingMiners,
        isRefreshingBackend,
        liveFeed,
        configuredMiners,
        isIosPlatform,
        themeSettings,
        setThemeMode,
        setThemeAccent,
        setGlassOpacity,
        setGlassEnabled,
        addLiveMiner,
        toggleLiveMiner,
        removeLiveMiner,
        pollLiveMiners,
        refreshLiveBackend,
        setBackendInterval,
        addCustomSite,
        deleteCustomSite,
        uploadZipProject,
        clearZipProject,
      }}
    >
      {children}
    </LiveTelemetryContext.Provider>
  );
};

export function useLiveTelemetry(): LiveTelemetryContextValue {
  const ctx = useContext(LiveTelemetryContext);
  if (!ctx) {
    throw new Error('useLiveTelemetry must be used inside LiveTelemetryProvider');
  }
  return ctx;
}
