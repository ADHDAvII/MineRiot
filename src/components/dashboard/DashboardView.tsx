import React from 'react';
import { ArrowRight, Siren } from 'lucide-react';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import { useMineriot } from '../../context/MineriotContext';
import { cleanHardwareName } from '../../services/liveFeedService';
import { IncidentLog } from '../noc/IncidentLog';
import { FinancialLedger } from '../noc/FinancialLedger';
import { MinerInspector } from '../noc/MinerInspector';
import { NetworkTopology } from '../noc/NetworkTopology';
import { PowerEngine } from '../noc/PowerEngine';
import { TelemetryCards } from '../noc/TelemetryCards';
import { TelemetryChart } from '../noc/TelemetryChart';

interface DashboardViewProps {
  onNavigateTab: (tabId: string) => void;
  alertsMuted: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigateTab, alertsMuted }) => {
  const { miners, incidents, rewards, wallets, currentZecPriceInr } = useMineriot();
  const {
    configuredMiners,
    liveFeed,
  } = useLiveTelemetry();

  const activeIncidents = incidents.filter(incident => !incident.resolved);
  const activeMinerCount = miners.filter(miner =>
    miner.status === 'ONLINE' || miner.status === 'WARNING' || miner.status === 'CRITICAL',
  ).length;

  return (
    <div className="noc-dashboard">
      <div className="noc-dashboard-title">
        <div>
          <div className="noc-kicker">UNIFIED OPERATIONS / LIVE LAN MINERS &amp; TELEMETRY</div>
          <h1>MINERIOT <span>HUB</span></h1>
          <p>{configuredMiners.length} real miner IP(s) configured · CGMiner TCP 4028 &amp; HTTP JSON · Live Markets</p>
        </div>
        <div className="noc-title-actions">
          <span className={`noc-site-state ${activeMinerCount > 0 ? 'is-nominal' : ''}`}>
            <i className="noc-status-dot" /> {activeMinerCount}/{configuredMiners.length} LIVE ACTIVE
          </span>
          <button type="button" className="unified-pill-btn is-primary" onClick={() => onNavigateTab('live')}>
            Live Markets &amp; ASICs <ArrowRight size={12} />
          </button>
        </div>
      </div>

      {activeIncidents.length > 0 && (
        <div className={`noc-active-alert ${alertsMuted ? '' : 'has-audio'}`}>
          <Siren size={15} />
          <strong>{activeIncidents.length} ACTIVE INCIDENT{activeIncidents.length > 1 ? 'S' : ''}</strong>
          <span>{activeIncidents[0].title}</span>
          <button type="button" onClick={() => onNavigateTab('alerts')}>OPEN TRIAGE →</button>
        </div>
      )}

      {/* Only render detailed fleet hardware widgets once real miners are connected */}
      {configuredMiners.length > 0 && (
        <>
          <TelemetryCards />
          <TelemetryChart />
          <MinerInspector />
          <PowerEngine />
        </>
      )}

      {/* Compact Live Markets & ASIC Profitability Strip */}
      <section className="noc-panel">
        <div className="unified-toolbar" style={{ marginBottom: 8 }}>
          <div>
            <div className="noc-kicker">UNIFIED SNAPSHOT · CRYPTO MARKETS &amp; ASIC BENCHMARKS</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 13 }}>Markets &amp; Hardware Benchmarks</h2>
          </div>
          <button type="button" className="unified-pill-btn" onClick={() => onNavigateTab('live')}>
            View All ({liveFeed?.markets.length ?? 0} Coins · {liveFeed?.asics.length ?? 0} ASICs · {liveFeed?.gpus.length ?? 0} GPUs)
          </button>
        </div>
        <div className="live-grid">
          {(liveFeed?.markets || []).slice(0, 6).map(coin => (
            <div key={coin.symbol} className="live-card" onClick={() => onNavigateTab('live')}>
              <div className="live-card-top">
                <span className="live-card-title">{coin.symbol}</span>
                <span className={!String(coin.change).startsWith('-') ? 'txt-pos' : 'txt-neg'} style={{ fontSize: 10, fontWeight: 700 }}>{coin.change}</span>
              </div>
              <div className="live-card-metric">
                <span>{coin.price}</span>
                <span style={{ fontSize: 9, color: 'var(--noc-muted)' }}>{coin.name}</span>
              </div>
            </div>
          ))}
          {(liveFeed?.asics || []).slice(0, 4).map(asic => (
            <div key={asic.model} className="live-card" onClick={() => onNavigateTab('live')}>
              <div className="live-card-top">
                <span className="live-card-title">{cleanHardwareName(asic.model)}</span>
                <span className="live-card-badge">{asic.top_coin || 'ZEC'}</span>
              </div>
              <div className="live-card-metric">
                <span className="txt-pos">{asic.profit || asic.revenue}</span>
                <span style={{ fontSize: 9, color: 'var(--noc-muted)' }}>/day</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <details className="unified-accordion">
        <summary>
          <span>Wallets, Payout Ledger &amp; Network Topology</span>
          <span style={{ color: 'var(--noc-muted)', fontSize: 9 }}>Tap to expand</span>
        </summary>
        <div className="unified-accordion-body">
          <div className="noc-secondary-panels">
            <FinancialLedger rewards={rewards} wallets={wallets} zecPriceInr={currentZecPriceInr} />
            <NetworkTopology />
          </div>
          <IncidentLog alertsMuted={alertsMuted} />
        </div>
      </details>
    </div>
  );
};
