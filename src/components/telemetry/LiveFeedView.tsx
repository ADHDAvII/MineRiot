import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Cpu, Lock, RefreshCw, TrendingUp, WifiOff } from 'lucide-react';
import { MAJOR_COINS } from '../../data/asicCatalog';
import { useAuth } from '../../context/AuthContext';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import { useMineriot } from '../../context/MineriotContext';
import { CryptoTickerBar } from '../common/CryptoTickerBar';
import { BrandBanner, BrandLogo } from '../common/BrandLogo';
import {
  type LiveMarketCoin,
  cleanHardwareName,
  compactHardwareSpec,
  parseProfitabilityValue,
  sortHardwareByProfitability,
} from '../../services/liveFeedService';

interface LiveFeedViewProps {
  onRequestAuth?: () => void;
}

interface HistoryPoint {
  timestamp: number;
  value: number;
}

type LiveHistory = Record<string, HistoryPoint[]>;

const HISTORY_LIMIT = 24;

function formatSnapshotTime(value?: string): string {
  if (!value) return 'Waiting for first snapshot';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatGraphTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatCoinPrice(value: number): string {
  if (value >= 1_000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function getDataStatus(backendConnected: boolean, snapshotPresent: boolean, sourceOk: boolean, itemCount: number): string {
  if (!backendConnected || !snapshotPresent) return 'WAITING';
  if (sourceOk && itemCount > 0) return 'LIVE';
  if (sourceOk) return 'NO DATA';
  return itemCount > 0 ? 'STALE' : 'NO DATA';
}

const LiveHistoryGraph: React.FC<{
  points: HistoryPoint[];
  metricLabel: string;
  currentValue: string;
}> = ({ points, metricLabel, currentValue }) => {
  if (points.length === 0) {
    return (
      <div className="live-history-chart">
        <div className="live-history-chart-heading">
          <span>{metricLabel}</span>
          <strong>{currentValue}</strong>
        </div>
        <p className="live-history-empty">Collecting snapshot history…</p>
      </div>
    );
  }

  const width = 320;
  const height = 76;
  const padding = 8;
  const values = points.map(point => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const paddingValue = maxValue === minValue
    ? Math.max(Math.abs(maxValue) * 0.04, 0.000001)
    : (maxValue - minValue) * 0.08;
  const chartMin = minValue - paddingValue;
  const chartRange = maxValue - minValue + paddingValue * 2 || 1;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;
  const getX = (index: number) => padding + (index / Math.max(points.length - 1, 1)) * chartWidth;
  const getY = (value: number) => padding + chartHeight - ((value - chartMin) / chartRange) * chartHeight;
  const linePoints = points.map((point, index) => `${getX(index)},${getY(point.value)}`).join(' ');
  const latest = points[points.length - 1];

  return (
    <div className="live-history-chart">
      <div className="live-history-chart-heading">
        <span>{metricLabel}</span>
        <strong>{currentValue}</strong>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${metricLabel} history with ${points.length} snapshots`}
        preserveAspectRatio="none"
      >
        {[0.25, 0.5, 0.75].map(ratio => (
          <line
            key={ratio}
            x1={padding}
            x2={width - padding}
            y1={padding + chartHeight * ratio}
            y2={padding + chartHeight * ratio}
            className="live-history-gridline"
          />
        ))}
        {points.length > 1 && <polyline points={linePoints} className="live-history-line" />}
        <circle cx={getX(points.length - 1)} cy={getY(latest.value)} r="3.5" className="live-history-point" />
      </svg>
      <div className="live-history-chart-foot">
        <span>{points.length} snapshots</span>
        <span>Updated {formatGraphTime(latest.timestamp)}</span>
      </div>
    </div>
  );
};

export const LiveFeedView: React.FC<LiveFeedViewProps> = ({ onRequestAuth }) => {
  const { iamEnabled, iamUser } = useAuth();
  const {
    backendConnected,
    isRefreshingBackend,
    liveFeed,
    configuredMiners,
    refreshLiveBackend,
  } = useLiveTelemetry();
  const { cryptoPrices, cryptoPriceSource, lastPriceFetchTime } = useMineriot();

  const isPublicGuest = iamEnabled && !iamUser;
  const visibleDevices = isPublicGuest ? (liveFeed?.live_miners || []) : configuredMiners;
  const markets = useMemo<LiveMarketCoin[]>(() => {
    if (liveFeed?.markets.length) return liveFeed.markets;
    return MAJOR_COINS.map(coin => {
      const current = cryptoPrices[coin.id];
      const change = current?.change24h ?? 0;
      return {
        symbol: coin.symbol,
        name: coin.name,
        tag: coin.algorithm,
        price: formatCoinPrice(current?.priceUsd ?? coin.defaultPriceUsd),
        change: `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`,
        change_num: change,
      };
    });
  }, [liveFeed?.markets, cryptoPrices]);
  const asics = useMemo(() => sortHardwareByProfitability(liveFeed?.asics || []), [liveFeed?.asics]);
  const gpus = useMemo(() => sortHardwareByProfitability(liveFeed?.gpus || []), [liveFeed?.gpus]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<LiveHistory>({});

  useEffect(() => {
    const parsedSnapshotTime = Date.parse(liveFeed?.updated_at ?? '');
    const timestamp = liveFeed?.markets.length && !Number.isNaN(parsedSnapshotTime)
      ? parsedSnapshotTime
      : Date.now();
    const currentValues = [
      ...markets.map(coin => ({
        key: `coin:${coin.symbol}`,
        value: parseProfitabilityValue(coin.price),
      })),
      ...(liveFeed?.asics || []).map(item => ({
        key: `asic:${item.model}`,
        value: parseProfitabilityValue(item.profit) ?? parseProfitabilityValue(item.revenue),
      })),
      ...(liveFeed?.gpus || []).map(item => ({
        key: `gpu:${item.model}`,
        value: parseProfitabilityValue(item.profit) ?? parseProfitabilityValue(item.revenue),
      })),
    ];

    setHistory(current => {
      let changed = false;
      const next = { ...current };
      for (const { key, value } of currentValues) {
        if (value === null || !Number.isFinite(value)) continue;
        const points = current[key] || [];
        const last = points[points.length - 1];
        if (last?.timestamp === timestamp) {
          if (last.value !== value) {
            next[key] = [...points.slice(0, -1), { timestamp, value }];
            changed = true;
          }
          continue;
        }
        next[key] = [...points, { timestamp, value }].slice(-HISTORY_LIMIT);
        changed = true;
      }
      return changed ? next : current;
    });
  }, [liveFeed, markets, asics, gpus]);

  const toggleExpand = (key: string) => {
    setExpandedKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const marketStatus = liveFeed?.markets.length
    ? getDataStatus(backendConnected, true, true, markets.length)
    : cryptoPriceSource === 'COINGECKO_LIVE' ? 'LIVE' : 'CACHED';
  const marketStatusClass = marketStatus === 'LIVE' ? 'is-online' : marketStatus === 'CACHED' ? 'is-cached' : 'is-offline';
  const asicStatus = getDataStatus(backendConnected, Boolean(liveFeed), Boolean(liveFeed?.asicsOk), asics.length);
  const gpuStatus = getDataStatus(backendConnected, Boolean(liveFeed), Boolean(liveFeed?.gpusOk), gpus.length);
  const updatedLabel = formatSnapshotTime(liveFeed?.updated_at);
  const marketUpdatedLabel = liveFeed?.updated_at ? updatedLabel : lastPriceFetchTime;

  return (
    <div className="unified-stack">
      <section
        className="live-hero-cover"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 18;
          const py = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * -18;
          e.currentTarget.style.setProperty('--tiltY', `${px.toFixed(2)}deg`);
          e.currentTarget.style.setProperty('--tiltX', `${py.toFixed(2)}deg`);
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.setProperty('--tiltY', '-14deg');
          e.currentTarget.style.setProperty('--tiltX', '12deg');
        }}
      >
        <div className="live-hero-grid">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div className="hero-3d-wrap" aria-hidden="true">
              <div className="hero-3d-stage">
                <div className="hero-3d-orbit" />
                <div className="hero-3d-cube">
                  <div className="hero-3d-face f-front">M</div>
                  <div className="hero-3d-face f-back">PoW</div>
                  <div className="hero-3d-face f-right">NOC</div>
                  <div className="hero-3d-face f-left">IAM</div>
                  <div className="hero-3d-face f-top">3D</div>
                  <div className="hero-3d-face f-bottom">AI</div>
                </div>
              </div>
            </div>
            <div>
              <div className="noc-kicker">MINERIOT · BLOCKCHAIN · DATA · AUTOMATION</div>
              <h2 style={{ margin: '2px 0 4px', fontSize: 16, fontWeight: 700 }}>
                3D Theme-Reactive Telemetry &amp; Fleet Core
              </h2>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--noc-muted)', lineHeight: 1.5 }}>
                Real-time LAN ASIC polling, PoW coin markets, and hardware profitability benchmarks.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BrandLogo size={42} shine />
            <BrandBanner shine />
          </div>
        </div>
      </section>

      <section className="noc-panel">
        <div className="unified-toolbar" style={{ marginBottom: 8 }}>
          <div>
            <div className="noc-kicker">CRYPTO MARKET PRICES · 24H CHANGE</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 13 }}><TrendingUp size={14} style={{ display: 'inline', marginRight: 6 }} /> Coin prices</h2>
          </div>
          <div className="live-data-status">
            <span className={`live-card-badge ${marketStatusClass}`}>{marketStatus}</span>
            <span>Updated {marketUpdatedLabel}</span>
          </div>
        </div>
        <div className="live-grid">
          {markets.map(coin => {
            const key = `coin:${coin.symbol}`;
            const open = Boolean(expandedKeys[key]);
            const isPos = !String(coin.change).startsWith('-');
            return (
              <button
                key={coin.symbol}
                type="button"
                className={`live-card ${open ? 'is-open' : ''}`}
                onClick={() => toggleExpand(key)}
                aria-expanded={open}
                aria-label={`${open ? 'Hide' : 'Show'} price chart for ${coin.symbol}`}
              >
                <div className="live-card-top">
                  <span className="live-card-title">{coin.symbol}</span>
                  <span className={isPos ? 'txt-pos' : 'txt-neg'} style={{ fontSize: 10, fontWeight: 700 }}>{coin.change}</span>
                </div>
                <div className="live-card-metric">
                  <span>{coin.price}</span>
                  <span style={{ fontSize: 9, color: 'var(--noc-muted)' }}>{coin.tag || coin.name}</span>
                </div>
                <span className="live-card-expand-hint">
                  {open ? 'Hide chart' : 'Expand chart'} <ChevronDown size={12} />
                </span>
                {open && (
                  <div className="live-card-details">
                    <div className="live-detail-row"><span>Coin</span><b>{coin.name}</b></div>
                    <div className="live-detail-row"><span>24h Range</span><b>{coin.low_24h || '—'} – {coin.high_24h || '—'}</b></div>
                    <LiveHistoryGraph
                      points={history[key] || []}
                      metricLabel={`${coin.symbol} price`}
                      currentValue={coin.price}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
        <section className="live-feed-market-ticker" aria-label="Market ticker">
          <CryptoTickerBar />
        </section>
      </section>

      <section className="noc-panel">
        <div className="unified-toolbar">
          <div>
            <div className="noc-kicker">
              {isPublicGuest
                ? 'PUBLIC DEVICE STATUS · SIGN IN TO MANAGE YOUR PERSONAL DEVICES'
                : 'MY HARDWARE TELEMETRY / TCP 4028 & HTTP JSON'}
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 13 }}>
              <Cpu size={14} style={{ display: 'inline', marginRight: 6 }} />
              {isPublicGuest ? 'Public device status' : 'My connected LAN miners'}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {!isPublicGuest ? (
              <button type="button" className="unified-pill-btn is-primary" onClick={() => void refreshLiveBackend()} disabled={isRefreshingBackend || !backendConnected}>
                <RefreshCw size={11} className={isRefreshingBackend ? 'animate-spin' : ''} />
                {isRefreshingBackend ? 'Refreshing…' : 'Refresh data'}
              </button>
            ) : onRequestAuth ? (
              <button type="button" className="unified-pill-btn" onClick={onRequestAuth}>
                <Lock size={11} /> Sign In for My Devices
              </button>
            ) : null}
          </div>
        </div>

        {visibleDevices.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--noc-muted)', marginTop: 10 }}>
            {isPublicGuest
              ? 'No public hardware monitors configured yet. Market prices and profitability benchmarks remain available below; sign in to connect private LAN miners.'
              : 'No miner IP configured on your account yet. Add a miner from the Devices section to monitor it here.'}
          </div>
        ) : (
          <div className="live-grid is-miners" style={{ marginTop: 10 }}>
            {visibleDevices.map(miner => {
              const key = `miner:${miner.id}`;
              const open = Boolean(expandedKeys[key]);
              return (
                <button
                  key={miner.id}
                  type="button"
                  className={`live-card ${open ? 'is-open' : ''}`}
                  onClick={() => toggleExpand(key)}
                  aria-expanded={open}
                  aria-label={`${open ? 'Hide' : 'Show'} details for ${miner.name}`}
                >
                  <div className="live-card-top">
                    <span className="live-card-title">{miner.name}</span>
                    <span className={`live-card-badge ${miner.online ? 'is-online' : 'is-offline'}`}>
                      {miner.status}
                    </span>
                  </div>
                  <div className="live-card-sub">
                    {isPublicGuest ? `${miner.model}` : `${miner.ip}:${miner.port} · ${miner.model}`}
                  </div>
                  <div className="live-card-metric">
                    <span>{miner.online ? miner.hashrate_display : 'OFFLINE'}</span>
                    <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>
                      {miner.temp_max_c !== null ? `${miner.temp_max_c}°C` : '—'}
                    </span>
                  </div>
                  <span className="live-card-expand-hint">
                    {open ? 'Hide details' : 'View details'} <ChevronDown size={12} />
                  </span>
                  {open && (
                    <div className="live-card-details">
                      <div className="live-detail-row"><span>Fans (avg)</span><b>{miner.fan_avg_rpm ? `${miner.fan_avg_rpm} RPM` : '—'}</b></div>
                      <div className="live-detail-row"><span>Power</span><b>{miner.power_w ? `${miner.power_w} W` : '—'}</b></div>
                      {!isPublicGuest && (
                        <>
                          <div className="live-detail-row"><span>Shares A/R</span><b>{miner.accepted_shares ?? '—'} / {miner.rejected_shares ?? '—'}</b></div>
                          <div className="live-detail-row"><span>Pool</span><b>{miner.pool_url || '—'}</b></div>
                        </>
                      )}
                      {!miner.online && miner.error && !isPublicGuest && (
                        <div className="live-error-box"><WifiOff size={10} style={{ display: 'inline', marginRight: 4 }} />{miner.error}</div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="noc-panel">
        <div className="unified-toolbar" style={{ marginBottom: 8 }}>
          <div>
            <div className="noc-kicker">ASIC BENCHMARKS · MOST TO LEAST PROFITABLE · ZERO ELECTRICITY COST</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 13 }}>ASIC profitability</h2>
          </div>
          <div className="live-data-status">
            <span className={`live-card-badge ${asicStatus === 'LIVE' ? 'is-online' : 'is-offline'}`}>{asicStatus}</span>
            <span>Updated {updatedLabel} · {liveFeed?.interval_seconds ?? 60}s interval</span>
          </div>
        </div>
        {asics.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--noc-muted)' }}>No ASIC benchmark data is available yet.</div>
        ) : (
          <div className="live-grid">
            {asics.map((item, index) => {
              const key = `asic:${item.model}`;
              const open = Boolean(expandedKeys[key]);
              const profit = item.profit && item.profit !== '—' ? item.profit : item.revenue;
              return (
                <button
                  key={item.model}
                  type="button"
                  className={`live-card ${open ? 'is-open' : ''}`}
                  onClick={() => toggleExpand(key)}
                  aria-expanded={open}
                  aria-label={`${open ? 'Hide' : 'Show'} profitability chart for ${cleanHardwareName(item.model)}`}
                >
                  <div className="live-card-top">
                    <span className="live-card-title">{cleanHardwareName(item.model)}</span>
                    <span className="live-card-badge">{item.top_coin || 'ZEC'}</span>
                  </div>
                  <div className="live-card-sub">#{index + 1} · {compactHardwareSpec(item.hashrate)}</div>
                  <div className="live-card-metric">
                    <span className="txt-pos">{profit}</span>
                    <span style={{ fontSize: 9, color: 'var(--noc-muted)' }}>/day</span>
                  </div>
                  <span className="live-card-expand-hint">
                    {open ? 'Hide chart' : 'Expand chart'} <ChevronDown size={12} />
                  </span>
                  {open && (
                    <div className="live-card-details">
                      <div className="live-detail-row"><span>Revenue / Profit</span><b>{item.revenue} / {item.profit}</b></div>
                      <div className="live-detail-row"><span>Efficiency</span><b>{item.efficiency}</b></div>
                      {item.price_breakeven && <div className="live-detail-row"><span>Breakeven</span><b>{item.price_breakeven}</b></div>}
                      <LiveHistoryGraph
                        points={history[key] || []}
                        metricLabel="Profit per day"
                        currentValue={`${profit} / day`}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="noc-panel">
        <div className="unified-toolbar" style={{ marginBottom: 8 }}>
          <div>
            <div className="noc-kicker">GPU BENCHMARKS · MOST TO LEAST PROFITABLE · ZERO ELECTRICITY COST</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 13 }}>GPU profitability</h2>
          </div>
          <div className="live-data-status">
            <span className={`live-card-badge ${gpuStatus === 'LIVE' ? 'is-online' : 'is-offline'}`}>{gpuStatus}</span>
            <span>Updated {updatedLabel} · {liveFeed?.interval_seconds ?? 60}s interval</span>
          </div>
        </div>
        {gpus.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--noc-muted)' }}>No GPU benchmark data is available yet.</div>
        ) : (
          <div className="live-grid">
            {gpus.map((gpu, index) => {
              const key = `gpu:${gpu.model}`;
              const open = Boolean(expandedKeys[key]);
              const profit = gpu.profit && gpu.profit !== '—' ? gpu.profit : gpu.revenue;
              return (
                <button
                  key={gpu.model}
                  type="button"
                  className={`live-card ${open ? 'is-open' : ''}`}
                  onClick={() => toggleExpand(key)}
                  aria-expanded={open}
                  aria-label={`${open ? 'Hide' : 'Show'} profitability chart for ${cleanHardwareName(gpu.model)}`}
                >
                  <div className="live-card-top">
                    <span className="live-card-title">{cleanHardwareName(gpu.model)}</span>
                    <span className="live-card-badge">{gpu.top_coin}</span>
                  </div>
                  <div className="live-card-sub">#{index + 1} · {compactHardwareSpec(gpu.hashrate)}</div>
                  <div className="live-card-metric">
                    <span className="txt-pos">{profit}</span>
                    <span style={{ fontSize: 9, color: 'var(--noc-muted)' }}>/day</span>
                  </div>
                  <span className="live-card-expand-hint">
                    {open ? 'Hide chart' : 'Expand chart'} <ChevronDown size={12} />
                  </span>
                  {open && (
                    <div className="live-card-details">
                      <div className="live-detail-row"><span>Spec</span><b>{compactHardwareSpec(gpu.hashrate)}</b></div>
                      <div className="live-detail-row"><span>Efficiency</span><b>{gpu.efficiency}</b></div>
                      <LiveHistoryGraph
                        points={history[key] || []}
                        metricLabel="Profit per day"
                        currentValue={`${profit} / day`}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

    </div>
  );
};
