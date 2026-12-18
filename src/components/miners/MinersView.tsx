import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { StatusBadge } from '../common/StatusBadge';
import { HashboardHeatmap } from '../common/HashboardHeatmap';
import { ConfirmModal } from '../common/ConfirmModal';
import { 
  Cpu, 
  RotateCw, 
  Settings, 
  Power, 
  ShieldCheck, 
  Activity, 
  Fan, 
  Thermometer, 
  Radio, 
  Network, 
  Zap,
  CheckCircle,
  AlertTriangle,
  Play,
  Sliders,
  Check,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { PoolConfig } from '../../types/mineriot';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import { diagnoseMinerIp, type MinerDiagnosticReport, type MinerProtocol } from '../../services/minerIpClient';

const NICEHASH_PRESETS = [
  { label: 'Equihash (ZEC)', url: 'stratum+tcp://equihash.auto.nicehash.com:9200', model: 'Bitmain Antminer Z15 Pro' },
  { label: 'Scrypt (LTC/DOGE)', url: 'stratum+tcp://scrypt.auto.nicehash.com:9200', model: 'Bitmain Antminer L9' },
  { label: 'SHA-256 (BTC)', url: 'stratum+tcp://sha256.auto.nicehash.com:9200', model: 'Bitmain Antminer S21 XP' },
  { label: 'kHeavyHash (KAS)', url: 'stratum+tcp://kheavyhash.auto.nicehash.com:9200', model: 'Bitmain Antminer KS5 Pro' },
];

const LiveDeviceConnections: React.FC = () => {
  const {
    backendConnected,
    configuredMiners,
    isPollingMiners,
    addLiveMiner,
    removeLiveMiner,
    pollLiveMiners,
  } = useLiveTelemetry();
  const [protocolInput, setProtocolInput] = useState<MinerProtocol>('cgminer');
  const [ipInput, setIpInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [workerInput, setWorkerInput] = useState('');
  const [modelInput, setModelInput] = useState('Bitmain Antminer Z15 Pro');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [diagReport, setDiagReport] = useState<MinerDiagnosticReport | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);

  const handleAddMiner = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ipInput.trim()) return;
    setStatusMessage(null);
    setDiagReport(null);
    try {
      const miner = await addLiveMiner({
        target: ipInput.trim(),
        name: labelInput.trim() || undefined,
        model: modelInput,
        protocol: protocolInput,
        worker: workerInput.trim() || undefined,
      });
      setStatusMessage(
        miner?.online
          ? `Connected via ${(miner.protocol || protocolInput).toUpperCase()}: ${miner.name} (${miner.hashrate_display})`
          : `Saved ${miner?.ip || ipInput.trim()} — currently ${miner?.status || 'OFFLINE'} (${miner?.error || 'no response'})`,
      );
      setIpInput('');
      setLabelInput('');
      setWorkerInput('');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Unable to connect to the local server.');
    }
  };

  const handleDiagnoseEndpoint = async (target: string, protocol: MinerProtocol, worker?: string, name?: string) => {
    if (!target.trim()) return;
    setDiagnosing(true);
    setStatusMessage(null);
    try {
      const rep = await diagnoseMinerIp({ target: target.trim(), protocol, worker: worker?.trim() || undefined, name });
      setDiagReport(rep);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to run diagnostics');
    } finally {
      setDiagnosing(false);
    }
  };

  const handleRemoveMiner = async (id: string, name: string) => {
    setStatusMessage(null);
    try {
      await removeLiveMiner(id);
      setStatusMessage(`Removed ${name}.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : `Unable to remove ${name}.`);
    }
  };

  const showWorkerField = protocolInput === 'nicehash' || protocolInput === 'stratum' || protocolInput === 'stratum+ssl';
  const placeholderText = protocolInput === 'nicehash'
    ? 'stratum+tcp://equihash.auto.nicehash.com:9200'
    : protocolInput === 'stratum' || protocolInput === 'stratum+ssl'
      ? 'stratum+tcp://zec.2miners.com:2020'
      : protocolInput === 'http'
        ? 'http://192.168.1.50/summary'
        : 'ASIC IP or host:4028 (e.g. 192.168.1.50:4028)';

  return (
    <section className="noc-panel">
      <div className="unified-toolbar">
        <div>
          <div className="noc-kicker">ASIC MANAGEMENT / IP · STRATUM · NICEHASH · CGMINER</div>
          <h2 style={{ margin: '2px 0 0', fontSize: 13 }}><Cpu size={14} style={{ display: 'inline', marginRight: 6 }} /> Connect &amp; Diagnose ASIC Rig</h2>
        </div>
        <button
          type="button"
          className="unified-pill-btn"
          onClick={() => void pollLiveMiners()}
          disabled={isPollingMiners || !backendConnected}
        >
          <RefreshCw size={11} /> {isPollingMiners ? 'Polling devices…' : 'Poll devices'}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
        {([
          { id: 'cgminer', label: 'CGMiner / Direct IP (:4028)' },
          { id: 'nicehash', label: 'NiceHash Stratum' },
          { id: 'stratum', label: 'Stratum Pool (TCP/SSL)' },
          { id: 'http', label: 'HTTP JSON / LuxOS' },
        ] as const).map(opt => (
          <button
            key={opt.id}
            type="button"
            className={`swatch-chip ${protocolInput === opt.id ? 'is-active' : ''}`}
            onClick={() => setProtocolInput(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {(protocolInput === 'nicehash' || protocolInput === 'stratum') && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>NiceHash Presets:</span>
          {NICEHASH_PRESETS.map(p => (
            <button
              key={p.url}
              type="button"
              className="unified-pill-btn"
              onClick={() => {
                setProtocolInput('nicehash');
                setIpInput(p.url);
                setModelInput(p.model);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <form className="miner-add-form" onSubmit={handleAddMiner}>
        <input
          className="ui-input"
          placeholder={placeholderText}
          value={ipInput}
          onChange={event => setIpInput(event.target.value)}
          required
        />
        <input
          className="ui-input"
          placeholder="Device label (optional)"
          value={labelInput}
          onChange={event => setLabelInput(event.target.value)}
        />
        {showWorkerField && (
          <input
            className="ui-input"
            placeholder="Worker / NiceHash BTC Address (optional)"
            value={workerInput}
            onChange={event => setWorkerInput(event.target.value)}
          />
        )}
        <select className="ui-select" value={modelInput} onChange={event => setModelInput(event.target.value)}>
          <option value="Bitmain Antminer Z15 Pro">Antminer Z15 Pro</option>
          <option value="Bitmain Antminer S21 XP">Antminer S21 XP</option>
          <option value="Bitmain Antminer L9">Antminer L9</option>
          <option value="Bitmain Antminer KS5 Pro">Antminer KS5 Pro</option>
          <option value="Bitmain Antminer Z15">Antminer Z15</option>
          <option value="MicroBT WhatsMiner M60S">WhatsMiner M60S</option>
          <option value="Antminer / Generic ASIC">Generic ASIC</option>
        </select>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="submit" className="unified-pill-btn is-primary" disabled={!backendConnected}>
            <Plus size={12} /> Add ASIC
          </button>
          <button
            type="button"
            className="unified-pill-btn"
            disabled={!backendConnected || diagnosing || !ipInput.trim()}
            onClick={() => void handleDiagnoseEndpoint(ipInput, protocolInput, workerInput, labelInput)}
          >
            <Activity size={11} /> {diagnosing ? 'Probing…' : 'Diagnose'}
          </button>
        </div>
      </form>
      {!backendConnected && (
        <p style={{ margin: '8px 0 0', color: 'var(--noc-muted)', fontSize: 10 }}>
          Start the dashboard server to connect and poll local devices.
        </p>
      )}
      {statusMessage && <div role="status" style={{ marginTop: 8, color: 'var(--noc-muted)', fontSize: 10 }}>{statusMessage}</div>}
      {diagReport && (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 10,
            border: `1px solid ${diagReport.healthy ? 'rgba(52,211,153,0.45)' : 'rgba(248,113,113,0.45)'}`,
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: 11.5 }}>{diagReport.diagnosis}</strong>
            <span className={`live-card-badge ${diagReport.healthy ? 'is-online' : 'is-offline'}`}>
              {diagReport.healthy ? 'HEALTHY' : 'CHECK REQUIRED'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 6 }}>
            {diagReport.checks.map(chk => (
              <div key={chk.step} style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(0,0,0,0.3)' }}>
                <div style={{ fontSize: 9.5, color: 'var(--noc-muted)' }}>{chk.label} · {chk.ok ? 'PASS' : 'FAIL'}</div>
                <div style={{ fontSize: 10.5, color: chk.ok ? '#34d399' : '#f87171', fontWeight: 600 }}>{chk.detail}</div>
              </div>
            ))}
          </div>
          {diagReport.recommendation && (
            <div style={{ marginTop: 6, fontSize: 10.5, color: 'var(--noc-muted)' }}>{diagReport.recommendation}</div>
          )}
        </div>
      )}
      {configuredMiners.length > 0 && (
        <div className="live-grid is-miners" style={{ marginTop: 10 }}>
          {configuredMiners.map(miner => (
            <article key={miner.id} className="live-card">
              <div className="live-card-top">
                <span className="live-card-title">{miner.name}</span>
                <span className={`live-card-badge ${miner.online ? 'is-online' : 'is-offline'}`}>{miner.status}</span>
              </div>
              <div className="live-card-sub">{(miner.protocol || 'cgminer').toUpperCase()} · {miner.ip}:{miner.port} · {miner.model}</div>
              {miner.pool_url && <div className="live-card-sub">Pool: {miner.pool_url}{miner.pool_worker ? ` (${miner.pool_worker})` : ''}</div>}
              <div className="live-card-metric">
                <span>{miner.online ? miner.hashrate_display : 'OFFLINE'}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="unified-pill-btn"
                    onClick={() => void handleDiagnoseEndpoint(miner.target || `${miner.ip}:${miner.port}`, (miner.protocol as MinerProtocol) || 'cgminer', miner.pool_worker || undefined, miner.name)}
                  >
                    <Activity size={11} /> Diagnose
                  </button>
                  <button
                    type="button"
                    className="unified-pill-btn"
                    aria-label={`Remove ${miner.name}`}
                    onClick={() => void handleRemoveMiner(miner.id, miner.name)}
                  >
                    <Trash2 size={11} /> Remove
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export const MinersView: React.FC = () => {
  const {
    miners,
    selectedMinerId,
    setSelectedMinerId,
    selectedMiner,
    restartMiner,
    updateMinerPoolConfig,
    setMinerPowerMode,
    runMinerDiagnostics,
    toggleMinerPowerState,
  } = useMineriot();

  // Modals state
  const [isRestartModalOpen, setIsRestartModalOpen] = useState(false);
  const [isPoolModalOpen, setIsPoolModalOpen] = useState(false);
  const [isShutdownModalOpen, setIsShutdownModalOpen] = useState(false);
  const [diagnosticsResult, setDiagnosticsResult] = useState<string | null>(null);
  const [isDiagnosticRunning, setIsDiagnosticRunning] = useState(false);

  // Pool edit state
  const [poolForm, setPoolForm] = useState<PoolConfig>({
    primaryUrl: selectedMiner?.poolConfig.primaryUrl || 'stratum+tcp://zec.2miners.com:2020',
    workerName: selectedMiner?.poolConfig.workerName || 'mineriot_prayagraj.z15_alpha',
    fallbackUrl: selectedMiner?.poolConfig.fallbackUrl || 'stratum+tcp://equihash.eu.nicehash.com:3357',
    fallbackWorker: selectedMiner?.poolConfig.fallbackWorker || 'mineriot_prayagraj.z15_alpha_fb',
  });

  if (!selectedMiner) {
    return (
      <div className="space-y-4 font-sans">
        <LiveDeviceConnections />
        <div className="noc-panel" style={{ padding: 18 }}>
          <div className="noc-kicker">DEVICES / FLEET PROFILES</div>
          <h2 style={{ margin: '4px 0 6px', fontSize: 15 }}>No fleet profile selected</h2>
          <p style={{ fontSize: 11, color: 'var(--noc-muted)', margin: 0 }}>
            Connect or poll a local miner above to manage its live device record.
          </p>
        </div>
      </div>
    );
  }

  const handleRestart = async () => {
    setIsRestartModalOpen(false);
    await restartMiner(selectedMiner.id);
  };

  const handleSavePoolConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateMinerPoolConfig(selectedMiner.id, poolForm);
    setIsPoolModalOpen(false);
  };

  const handleRunDiagnostics = async () => {
    setIsDiagnosticRunning(true);
    const result = await runMinerDiagnostics(selectedMiner.id);
    setIsDiagnosticRunning(false);
    setDiagnosticsResult(result.details);
  };

  const formatUptime = (sec: number) => {
    const days = Math.floor(sec / 86400);
    const hours = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return `${days}d ${hours}h ${mins}m`;
  };

  return (
    <div className="space-y-4 font-sans">
      <LiveDeviceConnections />
      {/* Device Selector Ribbon (NiceHash Rig bar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1a1e28] border border-[#282e3e] rounded-xl p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-xs font-sans text-[#8f9cae] uppercase tracking-wider px-1">
            Mining Rig:
          </span>
          <div className="flex items-center gap-1.5">
            {miners.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setSelectedMinerId(m.id);
                  setPoolForm(m.poolConfig);
                }}
                className={`px-3 py-1.5 text-xs font-sans font-medium rounded-md transition-all flex items-center gap-2 ${
                  m.id === selectedMinerId
                    ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                    : 'bg-[#11141a] border border-[#282e3e] text-[#e6ebf5] hover:border-[#3b4358]'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{m.name}</span>
                <span className="text-[11px] opacity-75 font-mono">({m.hashrateKSol} kSol/s)</span>
              </button>
            ))}
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsRestartModalOpen(true)}
            disabled={selectedMiner.status === 'RESTARTING'}
            className="px-3 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <RotateCw className={`w-3.5 h-3.5 ${selectedMiner.status === 'RESTARTING' ? 'animate-spin text-amber-400' : ''}`} />
            <span>Restart Rig</span>
          </button>

          <button
            onClick={() => {
              setPoolForm(selectedMiner.poolConfig);
              setIsPoolModalOpen(true);
            }}
            className="px-3 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pool & Stratum</span>
          </button>

          <button
            onClick={handleRunDiagnostics}
            disabled={isDiagnosticRunning}
            className="px-3 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#00c087]" />
            <span>{isDiagnosticRunning ? 'Self-Test...' : 'Benchmark / Diag'}</span>
          </button>

          <button
            onClick={() => setIsShutdownModalOpen(true)}
            className={`px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors flex items-center gap-1.5 ${
              selectedMiner.status === 'OFFLINE'
                ? 'bg-[#00c087]/15 border border-[#00c087]/30 text-[#00c087] hover:bg-[#00c087]/25'
                : 'bg-rose-500/15 border border-rose-500/30 text-rose-400 hover:bg-rose-500/25'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{selectedMiner.status === 'OFFLINE' ? 'Start Mining' : 'Stop Mining'}</span>
          </button>
        </div>
      </div>

      {/* Diagnostics Alert Banner if run */}
      {diagnosticsResult && (
        <div className="bg-[#00c087]/10 border border-[#00c087]/30 rounded-lg p-3 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-[#00c087] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#00c087]">MINERIOT HARDWARE BENCHMARK & SELF-TEST:</span>
              <p className="text-slate-200 mt-0.5 font-mono">{diagnosticsResult}</p>
            </div>
          </div>
          <button
            onClick={() => setDiagnosticsResult(null)}
            className="text-xs text-[#8f9cae] hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Selected Miner Header Specs Card */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#282e3e] pb-3">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-white font-sans">
                {selectedMiner.name} ({selectedMiner.id})
              </h2>
              <StatusBadge status={selectedMiner.status} />
              <span className="text-xs px-2.5 py-0.5 bg-[#11141a] border border-[#282e3e] text-[#8f9cae] rounded-md font-mono">
                {selectedMiner.model}
              </span>
            </div>
            <p className="text-xs text-[#8f9cae] mt-1 font-mono">
              Equihash (144_5 / 200_9) • S/N: {selectedMiner.serialNumber} • FW: {selectedMiner.firmwareVersion}
            </p>
          </div>

          {/* NiceHash QuickMiner Optimization Profiles */}
          <div className="flex items-center gap-2 bg-[#11141a] border border-[#282e3e] p-1 rounded-md">
            <span className="text-xs text-[#8f9cae] px-2 font-medium">
              Profile:
            </span>
            {(['ECO', 'NORMAL', 'PERFORMANCE'] as const).map((mode) => {
              const isZ15Pro = selectedMiner.model === 'Bitmain Antminer Z15 Pro';
              const label = mode === 'ECO'
                ? `Efficient (${isZ15Pro ? '2200W' : '1280W'})`
                : mode === 'NORMAL'
                  ? `Medium (${isZ15Pro ? '2560W' : '1510W'})`
                  : `High (${isZ15Pro ? '2750W' : '1640W'})`;
              return (
              <button
                key={mode}
                onClick={() => setMinerPowerMode(selectedMiner.id, mode)}
                className={`px-2.5 py-1 text-xs font-sans rounded transition-all ${
                  selectedMiner.powerMode === mode
                    ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                    : 'text-[#8f9cae] hover:text-white'
                }`}
              >
                {label}
              </button>
              );
            })}
          </div>
        </div>

        {/* Telemetry Metrics Row */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Current Speed</div>
            <div className="text-xl font-bold font-mono text-white mt-1">
              {selectedMiner.hashrateKSol} <span className="text-xs text-[#8f9cae]">kSol/s</span>
            </div>
            <div className="text-[10px] text-[#00c087] mt-0.5 font-mono">
              Target: {selectedMiner.targetHashrateKSol} kSol/s
            </div>
          </div>

          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Power Usage</div>
            <div className="text-xl font-bold font-mono text-white mt-1">
              {selectedMiner.powerWatts} <span className="text-xs text-[#8f9cae]">Watts</span>
            </div>
            <div className="text-[10px] text-[#8f9cae] mt-0.5 font-mono">
              Efficiency: {selectedMiner.efficiencySolW} Sol/W
            </div>
          </div>

          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Temperature</div>
            <div className={`text-xl font-bold font-mono mt-1 ${selectedMiner.maxChipTempC > 78 ? 'text-rose-400' : 'text-white'}`}>
              {selectedMiner.maxChipTempC}°C
            </div>
            <div className="text-[10px] text-[#8f9cae] mt-0.5 font-mono">
              PCB Core: {selectedMiner.avgTempC}°C
            </div>
          </div>

          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Fan Speeds</div>
            <div className="text-sm font-bold font-mono text-white mt-1">
              IN: {selectedMiner.fans[0] ? `${selectedMiner.fans[0].rpm} RPM` : '—'}
            </div>
            <div className="text-xs font-bold font-mono text-[#8f9cae]">
              OUT: {selectedMiner.fans[1] ? `${selectedMiner.fans[1].rpm} RPM` : '—'}
            </div>
          </div>

          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Accepted Shares</div>
            <div className="text-xs text-[#00c087] font-bold font-mono mt-1">
              {selectedMiner.acceptedShares.toLocaleString()}
            </div>
            <div className="text-[10px] text-[#8f9cae] font-mono">
              Rej: {selectedMiner.rejectedShares} • Stale: {selectedMiner.staleShares}
            </div>
          </div>

          <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3">
            <div className="text-[10px] text-[#8f9cae] uppercase">Uptime & Latency</div>
            <div className="text-sm font-bold font-mono text-white mt-1">
              {formatUptime(selectedMiner.uptimeSeconds)}
            </div>
            <div className="text-[10px] text-[#8f9cae] mt-0.5 font-mono">
              Socket Ping: {selectedMiner.pingMs}ms
            </div>
          </div>
        </div>
      </div>

      {/* Hashboard Chip Heatmap Component */}
      <HashboardHeatmap hashboards={selectedMiner.hashboards} />

      {/* Lower Details: Hashboards Breakdown Table & Network / Stratum Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Hashboards Table */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2.5 mb-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#f39200]" />
              Hashboards Telemetry (3 Blades)
            </h3>
            <span className="text-[11px] text-[#8f9cae] font-mono">
              72 Custom ASIC Chips / Blade
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-[#282e3e] text-[10px] text-[#8f9cae] uppercase">
                  <th className="py-2.5 px-2">Blade</th>
                  <th className="py-2.5 px-2">Speed</th>
                  <th className="py-2.5 px-2">Inlet Temp</th>
                  <th className="py-2.5 px-2">Outlet Temp</th>
                  <th className="py-2.5 px-2">Voltage</th>
                  <th className="py-2.5 px-2">Errors</th>
                  <th className="py-2.5 px-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#282e3e]">
                {selectedMiner.hashboards.map((hb) => (
                  <tr key={hb.boardId} className="hover:bg-[#1f2430] transition-colors">
                    <td className="py-2.5 px-2 font-bold text-white">Blade #{hb.boardId}</td>
                    <td className="py-2.5 px-2 text-[#f39200] font-semibold">{hb.hashrateKSol} kSol/s</td>
                    <td className="py-2.5 px-2 text-[#8f9cae]">{hb.inletTempC}°C</td>
                    <td className={`py-2.5 px-2 font-semibold ${hb.outletTempC > 78 ? 'text-rose-400' : 'text-[#00c087]'}`}>
                      {hb.outletTempC}°C
                    </td>
                    <td className="py-2.5 px-2 text-[#8f9cae]">{hb.voltageV}V</td>
                    <td className="py-2.5 px-2 text-[#8f9cae]">{hb.hwErrors}</td>
                    <td className="py-2.5 px-2 text-right">
                      <StatusBadge status={hb.status} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Network & Stratum Endpoint Card */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm text-xs space-y-3 font-sans">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Network className="w-4 h-4 text-[#f39200]" />
              Network & Stratum Assignment
            </h3>
            <span className="text-[10px] text-[#00c087] font-semibold bg-[#00c087]/15 px-2 py-0.5 rounded">
              ISOLATED ENCLAVE
            </span>
          </div>

          <div className="space-y-2 text-xs font-mono">
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Management IPv4:</span>
              <span className="font-bold text-white">{selectedMiner.ipAddress}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Hardware MAC:</span>
              <span className="text-white">{selectedMiner.macAddress}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Network Boundary:</span>
              <span className="text-[#00c087]">{selectedMiner.vlan}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Gateway Round-Trip:</span>
              <span className="text-white">{selectedMiner.pingMs} ms</span>
            </div>
            <div className="py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae] block mb-0.5">Primary Stratum Pool:</span>
              <span className="text-[#f39200] font-semibold break-all">{selectedMiner.poolConfig.primaryUrl}</span>
            </div>
            <div className="py-1">
              <span className="text-[#8f9cae] block mb-0.5">Worker Name Tag:</span>
              <span className="text-white">{selectedMiner.poolConfig.workerName}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modals */}
      <ConfirmModal
        isOpen={isRestartModalOpen}
        title={`Reboot Mining Rig: ${selectedMiner.name}`}
        description={`Are you sure you want to trigger a warm reboot on ${selectedMiner.id}? The mining engine will halt for ~4 seconds while hashboards reinitialize.`}
        confirmLabel="Confirm Reboot"
        onConfirm={handleRestart}
        onCancel={() => setIsRestartModalOpen(false)}
      />

      <ConfirmModal
        isOpen={isShutdownModalOpen}
        title={selectedMiner.status === 'OFFLINE' ? `Start Mining on ${selectedMiner.name}` : `Stop Mining on ${selectedMiner.name}`}
        description={
          selectedMiner.status === 'OFFLINE'
            ? `Booting ASIC will engage APW9+ power supply and spin fans up to 6,000 RPM.`
            : `Shutting down will cease Equihash hashing on ${selectedMiner.id}. Recommended before physical rack maintenance at Tiwaripur.`
        }
        confirmLabel={selectedMiner.status === 'OFFLINE' ? 'Start Mining' : 'Stop Mining'}
        danger={selectedMiner.status !== 'OFFLINE'}
        onConfirm={() => {
          toggleMinerPowerState(selectedMiner.id);
          setIsShutdownModalOpen(false);
        }}
        onCancel={() => setIsShutdownModalOpen(false)}
      />

      {/* Edit Pool Modal */}
      {isPoolModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
          <div className="w-full max-w-lg bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-4">
              <h3 className="text-sm font-bold text-white uppercase font-sans">
                Configure Stratum Pool ({selectedMiner.name})
              </h3>
              <button
                onClick={() => setIsPoolModalOpen(false)}
                className="text-[#8f9cae] hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePoolConfig} className="space-y-3 font-sans text-xs">
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Primary Stratum URL
                </label>
                <input
                  type="text"
                  value={poolForm.primaryUrl}
                  onChange={(e) => setPoolForm({ ...poolForm, primaryUrl: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Worker Name
                </label>
                <input
                  type="text"
                  value={poolForm.workerName}
                  onChange={(e) => setPoolForm({ ...poolForm, workerName: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Fallback Failover URL
                </label>
                <input
                  type="text"
                  value={poolForm.fallbackUrl}
                  onChange={(e) => setPoolForm({ ...poolForm, fallbackUrl: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Fallback Worker Name
                </label>
                <input
                  type="text"
                  value={poolForm.fallbackWorker}
                  onChange={(e) => setPoolForm({ ...poolForm, fallbackWorker: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                  required
                />
              </div>

              <div className="pt-3 border-t border-[#282e3e] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPoolModalOpen(false)}
                  className="px-4 py-2 border border-[#282e3e] bg-[#11141a] rounded-md text-white hover:bg-[#222736]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#f39200] text-[#11141a] font-bold rounded-md hover:bg-[#f89e1b]"
                >
                  Save & Apply Config
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
