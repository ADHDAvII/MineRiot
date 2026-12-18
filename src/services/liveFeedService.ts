import type { LiveMinerDevice } from './minerIpClient.js';

export interface LiveMarketCoin {
  symbol: string;
  name: string;
  price: string;
  change: string;
  change_num?: number;
  high_24h?: string;
  low_24h?: string;
  tag?: string;
}

export interface LiveHardwareCard {
  model: string;
  hashrate: string;
  efficiency: string;
  revenue: string;
  profit: string;
  price_breakeven?: string;
  top_coin: string;
  top_coins_revenue?: string;
  top_coins_profit?: string;
}

export function parseProfitabilityValue(value: string | null | undefined): number | null {
  const text = String(value ?? '').replace(/,/g, '').trim();
  const match = text.match(/[-+]?(?:\d+(?:\.\d+)?|\.\d+)/);
  if (!match) return null;

  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) return null;

  const suffix = text.slice((match.index ?? 0) + match[0].length).trimStart().match(/^(cr|l|k|m|b)\b/i)?.[1]?.toLowerCase();
  const multiplier = suffix === 'cr' ? 10_000_000
    : suffix === 'l' ? 100_000
      : suffix === 'k' ? 1_000
        : suffix === 'm' ? 1_000_000
          : suffix === 'b' ? 1_000_000_000
            : 1;
  const isParenthesizedNegative = /^\s*\(.*\)\s*$/.test(text);
  const isCurrencyPrefixedNegative = /-\s*[$€£₹]?\s*$/.test(text.slice(0, match.index ?? 0));

  return isParenthesizedNegative || isCurrencyPrefixedNegative
    ? -Math.abs(amount * multiplier)
    : amount * multiplier;
}

export function sortHardwareByProfitability(cards: LiveHardwareCard[]): LiveHardwareCard[] {
  const getAmount = (card: LiveHardwareCard) =>
    parseProfitabilityValue(card.profit) ?? parseProfitabilityValue(card.revenue);

  return [...cards].sort((a, b) => {
    const aAmount = getAmount(a);
    const bAmount = getAmount(b);
    if (aAmount === null) return bAmount === null ? a.model.localeCompare(b.model) : 1;
    if (bAmount === null) return -1;
    return bAmount - aAmount || a.model.localeCompare(b.model);
  });
}

export interface ZipJsonCard {
  file: string;
  summary: string;
  details: string;
}

export interface ZipProjectSummary {
  filename: string;
  total_files: number;
  top_types: string;
  detected_urls: string[];
  json_cards: ZipJsonCard[];
  readme_preview: string;
}

export interface CustomSiteSnapshot {
  name: string;
  url: string;
  ok: boolean;
  error?: string;
  data?: Record<string, unknown>;
}

export interface UnifiedTelemetrySnapshot {
  connectedToBackend: boolean;
  updated_at?: string;
  interval_seconds: number;
  is_refreshing: boolean;
  next_refresh_in_sec: number;
  lan_url?: string | null;
  markets: LiveMarketCoin[];
  asics: LiveHardwareCard[];
  gpus: LiveHardwareCard[];
  asicsOk: boolean;
  gpusOk: boolean;
  zip_project: ZipProjectSummary | null;
  live_miners: LiveMinerDevice[];
  customSites: CustomSiteSnapshot[];
}

interface RawBackendSnapshot {
  updated_at?: string;
  interval_seconds?: number;
  is_refreshing?: boolean;
  next_refresh_in_sec?: number;
  lan_url?: string | null;
  zip_project?: ZipProjectSummary | null;
  live_miners?: LiveMinerDevice[];
  sites?: Array<{
    name?: string;
    url?: string;
    ok?: boolean;
    error?: string;
    data?: Record<string, unknown>;
    parsed_markets?: { coins?: LiveMarketCoin[] };
    parsed_asics?: { asics?: LiveHardwareCard[] };
    parsed_gpus?: { gpus?: LiveHardwareCard[] };
    parsed_mineriot?: unknown;
  }>;
}

export function cleanHardwareName(name: string): string {
  return String(name || '')
    .replace(/^Bitmain\s+/i, '')
    .replace(/^GeForce\s+/i, '')
    .replace(/^Radeon\s+/i, '')
    .replace(/\s+\(\*\)/g, '')
    .replace(/\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}$/i, '')
    .trim();
}

export function compactHardwareSpec(hashrate: string): string {
  return String(hashrate || '')
    .replace(/\s+@\s+/g, ' · ')
    .replace(/\s+(?:Equihash|RandomX|Scrypt|Pearl).*$/i, '')
    .trim();
}

export function normalizeBackendSnapshot(raw: RawBackendSnapshot): UnifiedTelemetrySnapshot {
  let markets: LiveMarketCoin[] = [];
  let asics: LiveHardwareCard[] = [];
  let gpus: LiveHardwareCard[] = [];
  let asicsOk = false;
  let gpusOk = false;
  const customSites: CustomSiteSnapshot[] = [];

  for (const site of raw.sites || []) {
    if (site.parsed_mineriot || (site.name || '').includes('MINERIOT')) {
      continue;
    }
    if (site.parsed_markets?.coins) {
      markets = site.parsed_markets.coins;
    } else if (site.parsed_asics?.asics) {
      asics = site.parsed_asics.asics;
      asicsOk = Boolean(site.ok);
    } else if (site.parsed_gpus?.gpus) {
      gpus = site.parsed_gpus.gpus;
      gpusOk = Boolean(site.ok);
    } else {
      customSites.push({
        name: site.name || site.url || 'Custom Site',
        url: site.url || '',
        ok: Boolean(site.ok),
        error: site.error,
        data: site.data,
      });
    }
  }

  return {
    connectedToBackend: true,
    updated_at: raw.updated_at,
    interval_seconds: raw.interval_seconds || 60,
    is_refreshing: Boolean(raw.is_refreshing),
    next_refresh_in_sec: Number(raw.next_refresh_in_sec ?? 0),
    lan_url: raw.lan_url,
    markets,
    asics,
    gpus,
    asicsOk,
    gpusOk,
    zip_project: raw.zip_project ?? null,
    live_miners: Array.isArray(raw.live_miners) ? raw.live_miners : [],
    customSites,
  };
}

export async function fetchBackendSnapshot(): Promise<UnifiedTelemetrySnapshot | null> {
  try {
    const res = await fetch('/api/snapshot', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as RawBackendSnapshot;
    if (!raw || !Array.isArray(raw.sites)) return null;
    return normalizeBackendSnapshot(raw);
  } catch {
    return null;
  }
}

export async function fetchPublicFeed(): Promise<UnifiedTelemetrySnapshot | null> {
  try {
    const res = await fetch('/api/public-feed', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as RawBackendSnapshot;
    if (!raw || !Array.isArray(raw.sites)) return null;
    return normalizeBackendSnapshot(raw);
  } catch {
    return null;
  }
}

export async function postBackendJson(path: string, body?: unknown): Promise<boolean> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return res.ok;
  } catch {
    return false;
  }
}
