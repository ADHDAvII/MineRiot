export interface MarketCoin {
  symbol: string;
  name: string;
  price: string;
  change: string;
  tag?: string;
  low_24h?: string;
  high_24h?: string;
}

export interface HardwareBenchmark {
  model: string;
  hashrate: string;
  efficiency: string;
  revenue: string;
  profit: string;
  top_coin?: string;
  top_coins_profit?: string;
  price_breakeven?: string;
}

export interface LiveMinerItem {
  id: string;
  name: string;
  ip: string;
  model: string;
  status: string;
  online: boolean;
  hashrate_display: string;
  temp_max_c?: number | null;
  power_w?: number | null;
}

export interface TelemetryFeedPayload {
  updatedAt: string;
  markets: MarketCoin[];
  asics: HardwareBenchmark[];
  gpus: HardwareBenchmark[];
  liveMiners: LiveMinerItem[];
  usdInrRate: number;
}

export type IamRole = 'founder_cto' | 'admin' | 'operator' | 'sec_auditor' | 'viewer';

export interface IamUser {
  id: string;
  email: string | null;
  username?: string | null;
  phone?: string | null;
  displayName: string;
  role: IamRole;
  roleLabel?: string;
  title?: string | null;
  isGlobalAdmin?: boolean;
  permissions?: string[];
  approved: boolean;
}

export interface AuthStatusResponse {
  iamEnabled: boolean;
  hasAdmin: boolean;
  hasFounder?: boolean;
  demoEnabled: boolean;
  currentUser: IamUser | null;
  sso?: {
    googleEnabled: boolean;
    googleClientId: string;
  };
}

export interface StripePlanItem {
  id: string;
  name: string;
  tagline: string;
  priceLabel: string;
  interval: string;
  priceId: string | null;
  configured: boolean;
  isFree?: boolean;
  popular?: boolean;
  features: string[];
}

export interface StripeConfigPayload {
  configured: boolean;
  publishableKey: string;
  stripeVersion: string;
  integrationIdentifier: string;
  defaultPriceId: string;
  plans: StripePlanItem[];
}

export interface StripeSubscriptionPayload {
  planName: string;
  status: string;
  currentPeriodEnd: number | null;
}

export function getDefaultApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  return 'http://127.0.0.1:8787';
}

export function formatFiatValue(raw: string, currency: 'USD' | 'INR', inrRate: number): string {
  if (currency !== 'INR' || !raw) return raw;
  return raw.replace(/(-?)\$([0-9,]+(?:\.[0-9]+)?)/g, (_m, sign, num) => {
    const val = parseFloat(String(num).replace(/,/g, ''));
    if (!Number.isFinite(val)) return _m;
    const inr = val * (inrRate || 86.5);
    const formatted = inr >= 100
      ? inr.toLocaleString(undefined, { maximumFractionDigits: 0 })
      : inr.toLocaleString(undefined, { maximumFractionDigits: 2 });
    return `${sign}₹${formatted}`;
  });
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 9000): Promise<{ status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      credentials: 'include',
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Unexpected response from ${url} (${res.status})`);
    }
    return { status: res.status, data: parsed as T };
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeFeedResponse(raw: Record<string, unknown>): TelemetryFeedPayload {
  const sites = Array.isArray(raw.sites) ? (raw.sites as Array<Record<string, unknown>>) : [];
  let markets: MarketCoin[] = [];
  let asics: HardwareBenchmark[] = [];
  let gpus: HardwareBenchmark[] = [];

  for (const site of sites) {
    const m = site.parsed_markets as { coins?: MarketCoin[] } | undefined;
    if (m?.coins?.length) markets = m.coins;
    const a = site.parsed_asics as { asics?: HardwareBenchmark[] } | undefined;
    if (a?.asics?.length) asics = a.asics;
    const g = site.parsed_gpus as { gpus?: HardwareBenchmark[] } | undefined;
    if (g?.gpus?.length) gpus = g.gpus;
  }

  const liveMiners = Array.isArray(raw.live_miners) ? (raw.live_miners as LiveMinerItem[]) : [];
  return {
    updatedAt: String(raw.updated_at || ''),
    markets,
    asics,
    gpus,
    liveMiners,
    usdInrRate: Number(raw.usd_inr_rate || 86.5),
  };
}

export async function fetchTelemetryFeed(baseUrl: string): Promise<TelemetryFeedPayload> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const first = await fetchJsonWithTimeout<Record<string, unknown>>(`${cleanBase}/api/snapshot`);
  if (first.status === 200) {
    return normalizeFeedResponse(first.data);
  }
  const pub = await fetchJsonWithTimeout<Record<string, unknown>>(`${cleanBase}/api/public-feed`);
  if (pub.status >= 400) {
    throw new Error(String((pub.data as { error?: string }).error || `Server error (${pub.status})`));
  }
  return normalizeFeedResponse(pub.data);
}

export async function fetchAuthStatus(baseUrl: string): Promise<AuthStatusResponse> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<AuthStatusResponse>(`${cleanBase}/api/auth/status`);
  if (res.status >= 400) {
    throw new Error('Unable to load auth status');
  }
  return res.data;
}

export async function loginWithCredentials(
  baseUrl: string,
  identifier: string,
  password: string,
): Promise<IamUser> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<{ ok?: boolean; user?: IamUser; error?: string }>(
    `${cleanBase}/api/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    },
  );
  if (res.status >= 400 || !res.data.user) {
    throw new Error(res.data.error || 'Sign in failed');
  }
  return res.data.user;
}

export async function registerUserAccount(
  baseUrl: string,
  payload: { displayName: string; email: string; password: string },
): Promise<IamUser> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<{ ok?: boolean; user?: IamUser; error?: string }>(
    `${cleanBase}/api/auth/register`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (res.status >= 400 || !res.data.user) {
    throw new Error(res.data.error || 'Registration failed');
  }
  return res.data.user;
}

export async function acceptInviteCode(
  baseUrl: string,
  payload: { inviteToken: string; displayName: string; email?: string; password: string },
): Promise<IamUser> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<{ ok?: boolean; user?: IamUser; error?: string }>(
    `${cleanBase}/api/auth/accept-invite`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (res.status >= 400 || !res.data.user) {
    throw new Error(res.data.error || 'Invite redemption failed');
  }
  return res.data.user;
}

export async function logoutSession(baseUrl: string): Promise<void> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  await fetchJsonWithTimeout(`${cleanBase}/api/auth/logout`, { method: 'POST', body: '{}' });
}

export type MinerProtocol = 'cgminer' | 'nicehash' | 'stratum' | 'stratum+ssl' | 'http';

export interface MinerDiagCheck {
  step: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface MinerDiagReport {
  healthy: boolean;
  checks: MinerDiagCheck[];
  diagnosis: string;
  recommendation?: string;
}

export async function connectLanMiner(
  baseUrl: string,
  target: string,
  name: string,
  opts?: { protocol?: MinerProtocol; worker?: string; model?: string },
): Promise<void> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    `${cleanBase}/api/miners`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target,
        name,
        protocol: opts?.protocol,
        worker: opts?.worker,
        model: opts?.model,
      }),
    },
  );
  if (res.status >= 400) {
    throw new Error(res.data.error || 'Unable to register LAN miner');
  }
}

export async function diagnoseMinerEndpoint(
  baseUrl: string,
  payload: { target: string; protocol?: MinerProtocol; worker?: string; name?: string },
): Promise<MinerDiagReport> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<MinerDiagReport & { error?: string }>(
    `${cleanBase}/api/miners/diagnose`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (res.status >= 400) {
    throw new Error(res.data.error || 'Unable to diagnose ASIC target');
  }
  return res.data;
}

export async function fetchStripeBilling(baseUrl: string): Promise<{
  config: StripeConfigPayload;
  subscription: StripeSubscriptionPayload | null;
}> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cfg = await fetchJsonWithTimeout<StripeConfigPayload>(`${cleanBase}/api/stripe/config`);
  if (cfg.status >= 400) {
    throw new Error('Failed to load Stripe configuration');
  }
  let subscription: StripeSubscriptionPayload | null = null;
  try {
    const sub = await fetchJsonWithTimeout<{ subscription?: StripeSubscriptionPayload | null }>(
      `${cleanBase}/api/stripe/subscription`,
    );
    if (sub.status === 200) {
      subscription = sub.data.subscription ?? null;
    }
  } catch {
    subscription = null;
  }
  return { config: cfg.data, subscription };
}

export async function createMobileCheckoutSession(
  baseUrl: string,
  planId: string,
): Promise<{ sessionId: string; clientSecret: string; url?: string; planName: string }> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    sessionId?: string;
    clientSecret?: string;
    url?: string;
    planName?: string;
    error?: string;
  }>(`${cleanBase}/api/stripe/create-checkout-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ planId }),
  });
  if (res.status >= 400 || !res.data.clientSecret) {
    throw new Error(res.data.error || (res.status === 401 ? 'Sign in on the Account tab before subscribing.' : 'Unable to start checkout session'));
  }
  return {
    sessionId: String(res.data.sessionId || ''),
    clientSecret: res.data.clientSecret,
    url: res.data.url,
    planName: String(res.data.planName || planId),
  };
}
