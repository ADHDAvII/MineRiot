import React from 'react';
import { Activity, Cpu, Globe, LockKeyhole, Radio, Server, Shield } from 'lucide-react';
import { useMineriot } from '../../context/MineriotContext';

const vlans = [
  { id: 10, title: 'MANAGEMENT', cidr: '192.168.10.0/24', detail: 'Bastion · operator terminal', icon: LockKeyhole, tone: 'amber' },
  { id: 20, title: 'LOCAL INGEST', cidr: '192.168.20.0/24', detail: 'Collector · Stratum proxy', icon: Server, tone: 'cyan' },
  { id: 30, title: 'ASIC ENCLAVE', cidr: '192.168.30.0/24', detail: 'Miner .101 · Miner .102', icon: Cpu, tone: 'green' },
  { id: 40, title: 'PDU / TELEMETRY', cidr: '192.168.40.0/24', detail: 'Meter · RS485 bridge', icon: Activity, tone: 'amber' },
  { id: 50, title: 'WAN UPLINK', cidr: 'Dual ISP · fiber / LTE', detail: 'Primary + backup paths', icon: Globe, tone: 'red' },
];

export const NetworkTopology: React.FC = () => {
  const { miners, poolInfo, simulationScenario } = useMineriot();
  const routeLabel = poolInfo.usingFallback ? 'FALLBACK ROUTE SELECTED' : poolInfo.connected ? 'PRIMARY STRATUM ACTIVE' : 'NO POOL CONNECTED';

  return (
    <section className="noc-panel" aria-labelledby="topology-title">
      <div className="noc-panel-heading">
        <div>
          <div className="noc-kicker">LAN TOPOLOGY · LIVE DEVICE ROUTES</div>
          <h2 id="topology-title"><Shield size={15} /> Network topology</h2>
        </div>
        <span className="noc-outline-tag">{routeLabel}</span>
      </div>
      <div className="noc-vlan-flow" aria-label="VLAN network segments">
        {vlans.map((vlan, index) => {
          const Icon = vlan.icon;
          const status = vlan.id === 30 && simulationScenario === 'miner_offline'
            ? '1 NODE DOWN'
            : vlan.id === 50 && simulationScenario === 'pool_disconnect'
              ? 'FAILOVER'
              : miners.length > 0 ? 'ACTIVE' : 'STANDBY';
          return (
            <React.Fragment key={vlan.id}>
              <article className={`noc-vlan-card tone-${vlan.tone}`}>
                <div className="noc-vlan-heading"><Icon size={14} /><strong>VLAN {vlan.id}</strong><span>{status}</span></div>
                <b>{vlan.title}</b>
                <code>{vlan.cidr}</code>
                <small>{vlan.detail}</small>
              </article>
              {index < vlans.length - 1 && <span className="noc-flow-arrow" aria-hidden="true">→</span>}
            </React.Fragment>
          );
        })}
      </div>
      <div className="noc-firewall-note">
        <Shield size={14} />
        <span><strong>LOCAL POLICY:</strong> Keep miner ports isolated on private LAN / VPN subnets rather than exposing port 4028 to the public internet.</span>
      </div>
      <div className="noc-latency-grid">
        {miners.map(miner => (
          <div key={miner.id}><span>{miner.name} · LAN</span><strong>{miner.status}</strong><small>{miner.ipAddress}:{miner.port ?? 4028}</small></div>
        ))}
        <div><span><Radio size={12} /> STRATUM ROUTE</span><strong>{poolInfo.connected ? 'ONLINE' : 'IDLE'}</strong><small>{poolInfo.url}</small></div>
      </div>
    </section>
  );
};
