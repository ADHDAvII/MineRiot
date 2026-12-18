import React from 'react';
import { Activity, CircleDollarSign, Gauge, Radio, Zap } from 'lucide-react';
import { useMineriot } from '../../context/MineriotContext';

const formatInr = (amount: number): string =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0);

export const TelemetryCards: React.FC = () => {
  const {
    miners,
    totalHashrateKSol,
    totalPowerWatts,
    dailyElectricityCostInr,
    electricityConfig,
    shareAcceptanceRate,
    poolInfo,
  } = useMineriot();
  const targetHashrate = miners.reduce((sum, miner) => sum + miner.targetHashrateKSol, 0);
  const wattsPerKSol = totalHashrateKSol > 0 ? totalPowerWatts / totalHashrateKSol : null;
  const now = new Date();
  const secondsToday = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const estimatedCostToday = dailyElectricityCostInr * secondsToday / 86400;
  const tariffConfigured = electricityConfig.provider !== 'Not configured';
  const poolState = poolInfo.usingFallback
    ? 'FALLBACK SELECTED'
    : poolInfo.primaryConnected === false
      ? 'DISCONNECTED'
      : poolInfo.connected ? 'CONNECTED' : 'DISCONNECTED';

  const cards = [
    {
      label: 'FLEET HASHRATE',
      value: totalHashrateKSol.toFixed(1),
      unit: 'kSol/s',
      detail: `TARGET ${targetHashrate.toFixed(1)} kSol/s · ${miners.filter(miner => miner.status !== 'OFFLINE').length}/${miners.length} ACTIVE`,
      icon: Activity,
      color: 'green',
    },
    {
      label: 'TOTAL FACILITY LOAD',
      value: (totalPowerWatts / 1000).toFixed(2),
      unit: 'kW',
      detail: `${totalPowerWatts.toLocaleString('en-IN')} W · 180 W facility overhead included`,
      icon: Zap,
      color: 'amber',
    },
    {
      label: 'EST. ELECTRICITY TODAY',
      value: tariffConfigured ? `₹${formatInr(estimatedCostToday)}` : 'CONFIG REQUIRED',
      unit: '',
      detail: tariffConfigured ? `₹${formatInr(dailyElectricityCostInr)} projected / 24 h` : 'NO TARIFF CONFIGURATION',
      icon: CircleDollarSign,
      color: 'amber',
    },
    {
      label: 'FLEET ENERGY INTENSITY',
      value: wattsPerKSol === null ? '—' : wattsPerKSol.toFixed(2),
      unit: wattsPerKSol === null ? '' : 'W/kSol/s',
      detail: 'ZERO-SAFE · FACILITY LOAD / ACTIVE HASHRATE',
      icon: Gauge,
      color: 'cyan',
    },
    {
      label: 'POOL / SHARE QUALITY',
      value: poolState,
      unit: '',
      detail: `LATENCY ${poolInfo.latencyMs} ms · ACCEPTANCE ${shareAcceptanceRate.toFixed(2)}%`,
      icon: Radio,
      color: poolInfo.usingFallback ? 'amber' : 'green',
    },
  ] as const;

  return (
    <div className="noc-metric-grid" aria-label="Fleet telemetry summary">
      {cards.map(({ label, value, unit, detail, icon: Icon, color }) => (
        <article className={`noc-metric-card tone-${color}`} key={label}>
          <div className="noc-metric-label"><Icon size={14} /> {label}</div>
          <div className="noc-metric-value">{value} <small>{unit}</small></div>
          <div className="noc-metric-detail">{detail}</div>
        </article>
      ))}
    </div>
  );
};
