import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { StatusBadge } from '../common/StatusBadge';
import { 
  Server, 
  Database, 
  ShieldCheck, 
  HardDrive, 
  Terminal,
  Activity
} from 'lucide-react';

export const SystemView: React.FC = () => {
  const { services, auditLogs } = useMineriot();
  const [activeSubTab, setActiveSubTab] = useState<'AUDIT' | 'SERVICES' | 'BACKUP'>('AUDIT');

  return (
    <div className="space-y-4 font-sans">
      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Server className="w-4 h-4 text-[#f39200]" />
            System Status & Audit Logs
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Simulated service status and locally displayed audit history; backups are not configured.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#11141a] border border-[#282e3e] p-1 rounded-md text-xs font-sans">
          <button
            onClick={() => setActiveSubTab('AUDIT')}
            className={`px-3 py-1.5 rounded transition-all ${
              activeSubTab === 'AUDIT'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            Audit Logs ({auditLogs.length})
          </button>
          <button
            onClick={() => setActiveSubTab('SERVICES')}
            className={`px-3 py-1.5 rounded transition-all ${
              activeSubTab === 'SERVICES'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            Services ({services.length})
          </button>
          <button
            onClick={() => setActiveSubTab('BACKUP')}
            className={`px-3 py-1.5 rounded transition-all ${
              activeSubTab === 'BACKUP'
                ? 'bg-[#f39200] text-[#11141a] font-bold'
                : 'text-[#8f9cae] hover:text-white'
            }`}
          >
            Backup Status
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: AUDIT LOGS */}
      {activeSubTab === 'AUDIT' && (
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#f39200]" />
              Append-Only Client Records
            </h3>
            <span className="text-[11px] text-[#00c087] font-semibold">
              CLIENT APPEND-ONLY
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-[#282e3e] text-[10px] text-[#8f9cae] uppercase">
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Operator</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Details</th>
                  <th className="py-2.5 px-3 text-right">Recorded IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#282e3e]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#1f2430] transition-colors">
                    <td className="py-3 px-3 text-white whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-3 px-3 text-[#00c087] font-semibold whitespace-nowrap font-sans">
                      {log.actor}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 text-[10px] border border-[#282e3e] bg-[#11141a] text-[#8f9cae] rounded uppercase">
                        {log.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-[#f39200] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-3 text-[#8f9cae] font-sans">
                      {log.details}
                    </td>
                    <td className="py-3 px-3 text-right text-[#8f9cae] whitespace-nowrap">
                      {log.ipAddress}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SERVICE DAEMONS */}
      {activeSubTab === 'SERVICES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {services.map((svc) => (
            <div key={svc.identifier} className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2.5 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-bold text-white block text-sm">{svc.name}</span>
                  <span className="text-[11px] text-[#8f9cae] font-mono">daemon: {svc.identifier}</span>
                </div>
                <StatusBadge status={svc.status} size="sm" />
              </div>

              <div className="space-y-1 text-xs pt-1 border-t border-[#282e3e] font-mono">
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Uptime (30d):</span>
                  <span className="text-[#00c087] font-bold">{svc.uptimePct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">RPC Latency:</span>
                  <span className="text-white">{svc.latencyMs} ms</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Health Check:</span>
                  <span className="text-white">{svc.lastCheck}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 3: BACKUP & DISASTER RECOVERY */}
      {activeSubTab === 'BACKUP' && (
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-4 text-xs shadow-sm font-sans">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#282e3e] pb-3">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#f39200]" />
                Backup configuration
              </h3>
              <p className="text-[11px] text-[#8f9cae] mt-0.5">
                Automated backups and restore verification are not configured for this application.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg">
              <span className="text-[10px] text-[#8f9cae] block uppercase">STATUS</span>
              <span className="text-sm font-bold text-amber-300 mt-1 block">NOT CONFIGURED</span>
              <span className="text-[10px] text-[#8f9cae]">No backup or restore operation can be triggered here.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
