import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from '../common/StatusBadge';
import { 
  ShieldAlert, 
  Bell, 
  CheckCircle2, 
  AlertTriangle, 
  Send, 
  Sliders, 
  Mail, 
  Smartphone, 
  Radio,
  Check,
  X
} from 'lucide-react';

export const AlertsView: React.FC = () => {
  const { 
    incidents, 
    alertRules, 
    persistenceStatus,
    acknowledgeIncident, 
    resolveIncident, 
    toggleAlertRule, 
    triggerTestAlert 
  } = useMineriot();
  const { userProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<'INCIDENTS' | 'RULES' | 'CHANNELS'>('INCIDENTS');
  const [testSentMessage, setTestSentMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const unresolvedCount = incidents.filter(i => !i.resolved).length;
  const canManageIncidents =
    persistenceStatus.state === 'local' ||
    userProfile?.role === 'operator' ||
    userProfile?.role === 'admin';

  const handleFireTest = async (sev: 'CRITICAL' | 'WARNING' | 'INFO') => {
    setActionError(null);
    try {
      await triggerTestAlert(sev);
      setTestSentMessage(`Added a simulated ${sev} incident locally. No external notification was sent.`);
      setTimeout(() => setTestSentMessage(null), 3500);
    } catch {
      setActionError('Could not create the local simulation alert. Try again.');
    }
  };

  const handleIncidentUpdate = async (operation: () => Promise<void>) => {
    setActionError(null);
    try {
      await operation();
    } catch {
      setActionError('Could not update this incident. Check your access and connection, then try again.');
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#f39200]" />
              Rig Alerts & Notification Triggers
            </h2>
            {unresolvedCount > 0 && (
              <span className="px-2 py-0.5 text-xs font-sans font-bold bg-rose-500/20 border border-rose-500/40 text-rose-400 rounded-md animate-pulse">
                {unresolvedCount} ACTIVE
              </span>
            )}
          </div>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Local simulation preview only; no live sensor source or alert delivery is configured.
          </p>
        </div>

        {/* Tab Selector */}
        <div className="flex items-center gap-1 bg-[#11141a] border border-[#282e3e] p-1 rounded-md text-xs">
          <button
            onClick={() => setActiveTab('INCIDENTS')}
            className={`px-3 py-1.5 rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'INCIDENTS'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            <span>Incidents</span>
            <span className="text-[10px] opacity-80">({incidents.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('RULES')}
            className={`px-3 py-1.5 rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'RULES'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            <span>Threshold Rules</span>
            <span className="text-[10px] opacity-80">({alertRules.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('CHANNELS')}
            className={`px-3 py-1.5 rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'CHANNELS'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            <span>Channels</span>
          </button>
        </div>
      </div>

      {testSentMessage && (
        <div className="bg-[#00c087]/10 border border-[#00c087]/30 rounded-lg p-3 text-xs font-mono text-[#00c087]">
          {testSentMessage}
        </div>
      )}
      {actionError && (
        <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
          {actionError}
        </p>
      )}

      {/* TAB 1: INCIDENTS */}
      {activeTab === 'INCIDENTS' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#11141a] border border-[#282e3e] rounded-xl p-3 text-xs">
            <span className="text-[#8f9cae] font-medium">SIMULATE ALERT PIPELINE TEST:</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleFireTest('CRITICAL')}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-md font-bold text-xs"
              >
                Fire Critical Alert
              </button>
              <button
                onClick={() => handleFireTest('WARNING')}
                className="px-3 py-1.5 bg-[#f39200] hover:bg-[#f89e1b] text-[#11141a] rounded-md font-bold text-xs"
              >
                Fire Warning Alert
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {incidents.map((inc) => (
              <div
                key={inc.id}
                className={`p-4 rounded-xl border transition-all ${
                  inc.resolved
                    ? 'bg-[#1a1e28]/70 border-[#282e3e] opacity-80'
                    : inc.severity === 'CRITICAL'
                    ? 'bg-rose-950/20 border-rose-500/40 shadow-sm'
                    : 'bg-amber-950/20 border-amber-500/40'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-2 font-sans">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={inc.severity} size="sm" />
                    <span className="text-sm font-bold text-white">
                      {inc.title}
                    </span>
                    {inc.minerId && (
                      <span className="text-xs px-2 py-0.5 bg-[#11141a] border border-[#282e3e] text-[#8f9cae] rounded font-mono">
                        {inc.minerId}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#8f9cae] font-mono">
                    {inc.timestamp}
                  </span>
                </div>

                <p className="text-xs text-[#8f9cae] leading-relaxed mb-3">
                  {inc.message}
                </p>

                <div className="flex items-center justify-between border-t border-[#282e3e] pt-2.5 text-xs">
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className={inc.acknowledged ? 'text-[#00c087]' : 'text-[#f39200]'}>
                      ● {inc.acknowledged ? 'Acknowledged' : 'Unacknowledged'}
                    </span>
                    <span className={inc.resolved ? 'text-[#00c087]' : 'text-[#8f9cae]'}>
                      ● {inc.resolved ? 'Resolved' : 'Active Incident'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {canManageIncidents && !inc.acknowledged && (
                      <button
                        onClick={() => void handleIncidentUpdate(() => acknowledgeIncident(inc.id))}
                        className="px-3 py-1 bg-[#1f2430] hover:bg-[#282e3e] text-xs text-white rounded"
                      >
                        Acknowledge
                      </button>
                    )}
                    {canManageIncidents && !inc.resolved ? (
                      <button
                        onClick={() => void handleIncidentUpdate(() => resolveIncident(inc.id))}
                        className="px-3 py-1 bg-[#00c087] hover:bg-[#00d696] text-xs text-[#11141a] font-bold rounded"
                      >
                        Mark Resolved
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#8f9cae] italic">
                        Archived
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: RULES */}
      {activeTab === 'RULES' && (
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-sans">
              Simulation Rules Preview ({alertRules.length})
            </h3>
            <span className="text-[11px] text-[#8f9cae]">
              No background monitoring service is connected
            </span>
          </div>

          <div className="space-y-2 text-xs">
            {alertRules.map((rule) => (
              <div
                key={rule.id}
                className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{rule.name}</span>
                    <StatusBadge status={rule.severity} size="sm" />
                    <span className="text-[11px] text-[#8f9cae] font-mono">({rule.id})</span>
                  </div>
                  <p className="text-[11px] text-[#8f9cae]">{rule.description}</p>
                  <div className="text-[11px] text-[#f39200] font-mono">
                    Condition: <span className="text-white">{rule.metric} {rule.condition} {rule.threshold} {rule.unit}</span>
                  </div>
                </div>

                <div>
                  <button
                    onClick={() => toggleAlertRule(rule.id)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
                      rule.enabled
                        ? 'bg-[#00c087]/20 text-[#00c087] border border-[#00c087]/40 hover:bg-[#00c087]/30'
                        : 'bg-[#1f2430] text-[#5d6675] border border-[#282e3e]'
                    }`}
                  >
                    {rule.enabled ? 'ENABLED' : 'MUTED'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: CHANNELS */}
      {activeTab === 'CHANNELS' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Mail className="w-4 h-4 text-[#f39200]" />
              <span>EMAIL NOTIFICATIONS</span>
            </div>
            <p className="text-[11px] text-[#8f9cae]">
              Email alert delivery is not implemented.
            </p>
            <div className="space-y-1 text-xs pt-1 border-t border-[#282e3e]">
              <div className="text-[#8f9cae]">Recipient: Not configured</div>
              <div className="text-amber-300 font-semibold mt-1">NOT CONNECTED</div>
            </div>
          </div>

          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Send className="w-4 h-4 text-[#f39200]" />
              <span>TELEGRAM RIG BOT</span>
            </div>
            <p className="text-[11px] text-[#8f9cae]">
              Telegram delivery is not connected in this simulation build.
            </p>
            <div className="space-y-1 text-xs pt-1 border-t border-[#282e3e]">
              <div className="text-[#8f9cae]">Bot/channel: Not configured</div>
              <div className="text-amber-300 font-semibold mt-1">NOT CONNECTED</div>
            </div>
          </div>

          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Smartphone className="w-4 h-4 text-[#f39200]" />
              <span>PUSH NOTIFICATIONS</span>
            </div>
            <p className="text-[11px] text-[#8f9cae]">
              Push notification delivery is not implemented.
            </p>
            <div className="space-y-1 text-xs pt-1 border-t border-[#282e3e]">
              <div className="text-[#8f9cae]">Devices: None configured</div>
              <div className="text-amber-300 font-semibold mt-1">NOT CONFIGURED</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
