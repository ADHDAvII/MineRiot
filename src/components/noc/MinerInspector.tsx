import React, { useState } from 'react';
import { Cpu, Fan, RotateCw, SlidersHorizontal, Thermometer, Zap } from 'lucide-react';
import { useMineriot } from '../../context/MineriotContext';
import { useMining } from '../../context/MiningContext';
import { ChipMatrix } from './ChipMatrix';

const formatUptime = (seconds: number): string => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
};

export const MinerInspector: React.FC = () => {
  const {
    miners,
    selectedMiner,
    setSelectedMinerId,
    simulationScenario,
    setMinerPowerMode,
    restartMiner,
    updateMinerPoolConfig,
  } = useMineriot();
  const { tick } = useMining();
  const [isPoolEditorOpen, setIsPoolEditorOpen] = useState(false);
  const [poolUrl, setPoolUrl] = useState('');
  const [poolError, setPoolError] = useState('');
  const [operationMessage, setOperationMessage] = useState('');
  const minerIndex = Math.max(0, miners.findIndex(miner => miner.id === selectedMiner?.id));

  if (!selectedMiner) {
    return <section className="noc-panel" role="status">No miner IP configured yet. Add a LAN miner IP above to inspect real hardware sensors.</section>;
  }

  const openPoolEditor = () => {
    setPoolUrl(selectedMiner.poolConfig.primaryUrl);
    setPoolError('');
    setIsPoolEditorOpen(true);
  };
  const savePool = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedUrl = poolUrl.trim();
    if (!/^stratum\+tcp:\/\/[^/\s]+$/i.test(trimmedUrl)) {
      setPoolError('Enter a Stratum TCP URL, for example stratum+tcp://pool.example:3333.');
      return;
    }
    updateMinerPoolConfig(selectedMiner.id, { ...selectedMiner.poolConfig, primaryUrl: trimmedUrl });
    setOperationMessage('Simulated pool configuration updated. No endpoint was contacted.');
    setIsPoolEditorOpen(false);
  };
  const runReboot = async () => {
    setOperationMessage('Simulated soft reboot in progress…');
    const succeeded = await restartMiner(selectedMiner.id);
    setOperationMessage(succeeded
      ? 'Simulated soft reboot complete. No hardware command was sent.'
      : 'Simulated reboot did not complete.');
  };

  return (
    <section className="noc-panel" aria-labelledby="miner-inspector-title">
      <div className="noc-panel-heading noc-inspector-heading">
        <div>
          <div className="noc-kicker">ASIC ENCLAVE · LIVE LAN TELEMETRY</div>
          <h2 id="miner-inspector-title"><Cpu size={15} /> Hardware enclave &amp; chip matrix</h2>
        </div>
        <label className="noc-miner-select">
          INSPECT NODE
          <select
            value={selectedMiner.id}
            onChange={event => setSelectedMinerId(event.target.value)}
            aria-label="Select miner"
          >
            {miners.map(miner => <option key={miner.id} value={miner.id}>{miner.name} · {miner.ipAddress}</option>)}
          </select>
        </label>
      </div>

      <div className="noc-node-summary">
        <div>
          <span className="noc-label">NODE / STATUS</span>
          <strong>{selectedMiner.name} <i className={`noc-status-dot ${selectedMiner.status === 'OFFLINE' ? 'is-red' : selectedMiner.status === 'CRITICAL' ? 'is-red' : 'is-green'}`} /> {selectedMiner.status}</strong>
          <small>{selectedMiner.model} · {selectedMiner.ipAddress} · {selectedMiner.vlan}</small>
        </div>
        <div><span className="noc-label">HASHRATE</span><strong>{selectedMiner.hashrateKSol.toFixed(1)} <small>kSol/s</small></strong></div>
        <div><span className="noc-label">LOAD / EFFICIENCY</span><strong>{selectedMiner.powerWatts.toLocaleString('en-IN')} <small>W</small></strong><small>{selectedMiner.efficiencySolW.toFixed(3)} kSol/W</small></div>
        <div><span className="noc-label">THERMAL / UPTIME</span><strong><Thermometer size={13} /> {selectedMiner.maxChipTempC.toFixed(1)}°C</strong><small>{formatUptime(selectedMiner.uptimeSeconds)}</small></div>
      </div>

      <div className="noc-boards">
        {selectedMiner.hashboards.map(board => (
          <ChipMatrix
            key={`${selectedMiner.id}-${board.boardId}`}
            board={board}
            minerIndex={minerIndex}
            scenario={simulationScenario}
            tick={tick}
          />
        ))}
      </div>

      <div className="noc-inspector-controls">
        <div className="noc-control-block">
          <span className="noc-label">POWER PROFILE</span>
          <div className="noc-button-group" role="group" aria-label="Power profile">
            {(['ECO', 'NORMAL', 'PERFORMANCE'] as const).map(mode => {
              const isZ15Pro = selectedMiner.model === 'Bitmain Antminer Z15 Pro';
              const watts = mode === 'ECO'
                ? (isZ15Pro ? '2200W' : '1280W')
                : mode === 'NORMAL'
                  ? (isZ15Pro ? '2560W' : '1510W')
                  : (isZ15Pro ? '2750W' : '1640W');
              return (
              <button
                type="button"
                key={mode}
                className={`noc-segment ${selectedMiner.powerMode === mode ? 'is-selected' : ''}`}
                onClick={() => setMinerPowerMode(selectedMiner.id, mode)}
              >
                {mode} · {watts}
              </button>
              );
            })}
          </div>
        </div>
        <div className="noc-node-fans">
          <span className="noc-label"><Fan size={13} /> FANS</span>
          {selectedMiner.fans.map(fan => (
            <span key={fan.fanId}>F{fan.fanId} {fan.rpm.toLocaleString('en-IN')} RPM · {fan.dutyCyclePct}%</span>
          ))}
        </div>
        <div className="noc-operation-buttons">
          <button type="button" className="noc-control noc-button" onClick={() => void runReboot()} disabled={selectedMiner.status === 'RESTARTING'}>
            <RotateCw size={14} /> SOFT REBOOT
          </button>
          <button type="button" className="noc-control noc-button" onClick={openPoolEditor}>
            <SlidersHorizontal size={14} /> STRATUM SETTINGS
          </button>
        </div>
      </div>
      {operationMessage && <p className="noc-inline-message" role="status">{operationMessage}</p>}

      {isPoolEditorOpen && (
        <div className="noc-modal-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setIsPoolEditorOpen(false);
        }}>
          <form className="noc-modal" role="dialog" aria-modal="true" onSubmit={savePool} aria-labelledby="pool-editor-title">
            <div className="noc-kicker">LOCAL STRATUM CONFIGURATION</div>
            <h3 id="pool-editor-title">Stratum URL · {selectedMiner.name}</h3>
            <label>Primary pool URL
              <input autoFocus value={poolUrl} onChange={event => setPoolUrl(event.target.value)} />
            </label>
            {poolError && <p className="noc-inline-warning" role="alert">{poolError}</p>}
            <p className="noc-footnote">Updates the pool endpoint reference in local dashboard state.</p>
            <div className="noc-modal-actions">
              <button type="button" className="noc-control noc-button" onClick={() => setIsPoolEditorOpen(false)}>CANCEL</button>
              <button type="submit" className="noc-control noc-button is-primary"><Zap size={13} /> SAVE URL</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
