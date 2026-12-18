import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  acceptInviteCode,
  AuthStatusResponse,
  createMobileCheckoutSession,
  fetchAuthStatus,
  fetchStripeBilling,
  fetchTelemetryFeed,
  getDefaultApiBaseUrl,
  loginWithCredentials,
  logoutSession,
  registerUserAccount,
  StripeConfigPayload,
  StripeSubscriptionPayload,
  TelemetryFeedPayload,
  connectLanMiner,
  diagnoseMinerEndpoint,
  type MinerDiagReport,
  type MinerProtocol,
} from '@/services/mineriot-api';

interface MineriotMobileContextValue {
  apiBaseUrl: string;
  setApiBaseUrl: (nextUrl: string) => void;
  currency: 'USD' | 'INR';
  setCurrency: (next: 'USD' | 'INR') => void;
  feed: TelemetryFeedPayload | null;
  feedLoading: boolean;
  feedError: string | null;
  authStatus: AuthStatusResponse | null;
  stripeConfig: StripeConfigPayload | null;
  subscription: StripeSubscriptionPayload | null;
  refreshAll: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  signUp: (displayName: string, email: string, password: string) => Promise<void>;
  acceptInvite: (inviteToken: string, displayName: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  addMiner: (target: string, name: string, opts?: { protocol?: MinerProtocol; worker?: string; model?: string }) => Promise<void>;
  diagnoseMiner: (target: string, opts?: { protocol?: MinerProtocol; worker?: string; name?: string }) => Promise<MinerDiagReport>;
  startCheckout: (planId: string) => Promise<{ sessionId: string; clientSecret: string; url?: string; planName: string }>;
}

const MineriotMobileContext = createContext<MineriotMobileContextValue | null>(null);

export function MineriotMobileProvider({ children }: { children: React.ReactNode }) {
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(() => getDefaultApiBaseUrl());
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [feed, setFeed] = useState<TelemetryFeedPayload | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [stripeConfig, setStripeConfig] = useState<StripeConfigPayload | null>(null);
  const [subscription, setSubscription] = useState<StripeSubscriptionPayload | null>(null);

  const setApiBaseUrl = useCallback((nextUrl: string) => {
    const clean = nextUrl.trim().replace(/\/+$/, '');
    if (clean) setApiBaseUrlState(clean);
  }, []);

  const refreshAll = useCallback(async () => {
    setFeedLoading(true);
    setFeedError(null);
    try {
      const [nextFeed, nextAuth, billing] = await Promise.all([
        fetchTelemetryFeed(apiBaseUrl),
        fetchAuthStatus(apiBaseUrl).catch(() => null),
        fetchStripeBilling(apiBaseUrl).catch(() => null),
      ]);
      setFeed(nextFeed);
      if (nextAuth) setAuthStatus(nextAuth);
      if (billing) {
        setStripeConfig(billing.config);
        setSubscription(billing.subscription);
      }
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Unable to reach MINERIOT telemetry backend');
    } finally {
      setFeedLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    await loginWithCredentials(apiBaseUrl, identifier, password);
    await refreshAll();
  }, [apiBaseUrl, refreshAll]);

  const signUp = useCallback(async (displayName: string, email: string, password: string) => {
    await registerUserAccount(apiBaseUrl, { displayName, email, password });
    await refreshAll();
  }, [apiBaseUrl, refreshAll]);

  const acceptInvite = useCallback(async (inviteToken: string, displayName: string, email: string, password: string) => {
    await acceptInviteCode(apiBaseUrl, { inviteToken, displayName, email: email || undefined, password });
    await refreshAll();
  }, [apiBaseUrl, refreshAll]);

  const signOut = useCallback(async () => {
    await logoutSession(apiBaseUrl);
    await refreshAll();
  }, [apiBaseUrl, refreshAll]);

  const addMiner = useCallback(async (target: string, name: string, opts?: { protocol?: MinerProtocol; worker?: string; model?: string }) => {
    await connectLanMiner(apiBaseUrl, target, name, opts);
    await refreshAll();
  }, [apiBaseUrl, refreshAll]);

  const diagnoseMiner = useCallback((target: string, opts?: { protocol?: MinerProtocol; worker?: string; name?: string }) => {
    return diagnoseMinerEndpoint(apiBaseUrl, { target, ...opts });
  }, [apiBaseUrl]);

  const startCheckout = useCallback((planId: string) => {
    return createMobileCheckoutSession(apiBaseUrl, planId);
  }, [apiBaseUrl]);

  return (
    <MineriotMobileContext.Provider
      value={{
        apiBaseUrl,
        setApiBaseUrl,
        currency,
        setCurrency,
        feed,
        feedLoading,
        feedError,
        authStatus,
        stripeConfig,
        subscription,
        refreshAll,
        signIn,
        signUp,
        acceptInvite,
        signOut,
        addMiner,
        diagnoseMiner,
        startCheckout,
      }}
    >
      {children}
    </MineriotMobileContext.Provider>
  );
}

export function useMineriotMobile(): MineriotMobileContextValue {
  const ctx = React.use(MineriotMobileContext);
  if (!ctx) {
    throw new Error('useMineriotMobile must be used inside MineriotMobileProvider');
  }
  return ctx;
}
