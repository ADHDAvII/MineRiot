import React from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { 
  Network, 
  ShieldCheck, 
  Server, 
  Cpu, 
  Globe, 
  Radio, 
  Activity, 
  Lock,
  Wifi
} from 'lucide-react';

export const NetworkView: React.FC = () => {
  const { miners, poolInfo, simulationScenario } = useMineriot();

  const standbyPingMs = simulationScenario === 'network_jitter'
    ? Math.round(poolInfo.latencyMs * 1.15)
    : Math.max(38, Math.round(poolInfo.latencyMs * 1.25));

  return (
    <div className="space-y-4 font-sans">
      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Network className="w-4 h-4 text-[#f39200]" />
            Tiwaripur Mining Network & VLAN Isolation
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Zero-Trust Network Segmentation with Firewalled ASIC Mining Enclave
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 text-[#00c087] font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#00c087] animate-radar" />
            SEGMENTATION MODEL
          </span>
          <span className="px-2.5 py-1 bg-[#11141a] border border-[#282e3e] text-white rounded-md font-mono">
            DUAL-WAN MODEL
          </span>
        </div>
      </div>

      {/* Network Topology Visual Flow */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-4 shadow-sm">
        <h3 className="text-xs font-bold text-white uppercase tracking-wider font-sans">
          Physical & Logical Segmentation Map
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
          {/* VLAN 50: WAN */}
          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg space-y-2">
            <div className="flex items-center justify-between text-blue-400 font-bold border-b border-[#282e3e] pb-1.5">
              <span className="flex items-center gap-1.5 font-mono">
                <Globe className="w-3.5 h-3.5" />
                VLAN 50
              </span>
              <span className="text-[10px] text-[#00c087]">MODEL</span>
            </div>
            <div className="text-xs font-semibold text-white">WAN Uplink</div>
            <div className="text-[11px] text-[#8f9cae] font-mono leading-relaxed">
              Jio Fiber (200 Mbps)<br />
              LTE Backup<br />
              Sample IP: not configured
            </div>
          </div>

          {/* VLAN 10: Management */}
          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg space-y-2">
            <div className="flex items-center justify-between text-purple-400 font-bold border-b border-[#282e3e] pb-1.5">
              <span className="flex items-center gap-1.5 font-mono">
                <Lock className="w-3.5 h-3.5" />
                VLAN 10
              </span>
              <span className="text-[10px] text-[#00c087]">MODEL</span>
            </div>
            <div className="text-xs font-semibold text-white">Management</div>
            <div className="text-[11px] text-[#8f9cae] font-mono leading-relaxed">
              192.168.10.0/24<br />
              NOC Admin Console<br />
              SSH / HTTPS Only
            </div>
          </div>

          {/* VLAN 20: Servers */}
          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg space-y-2">
            <div className="flex items-center justify-between text-[#f39200] font-bold border-b border-[#282e3e] pb-1.5">
              <span className="flex items-center gap-1.5 font-mono">
                <Server className="w-3.5 h-3.5" />
                VLAN 20
              </span>
              <span className="text-[10px] text-[#00c087]">MODEL</span>
            </div>
            <div className="text-xs font-semibold text-white">MINERIOT Host</div>
            <div className="text-[11px] text-[#8f9cae] font-mono leading-relaxed">
              192.168.20.0/24<br />
              PostgreSQL, Redis<br />
              Stratum Proxy
            </div>
          </div>

          {/* VLAN 30: ASIC Mining */}
          <div className="p-3 bg-[#11141a] border border-[#00c087]/40 bg-[#00c087]/5 rounded-lg space-y-2">
            <div className="flex items-center justify-between text-[#00c087] font-bold border-b border-[#282e3e] pb-1.5">
              <span className="flex items-center gap-1.5 font-mono">
                <Cpu className="w-3.5 h-3.5" />
                VLAN 30
              </span>
              <span className="text-[10px] text-[#00c087] font-bold">ENCLAVE</span>
            </div>
            <div className="text-xs font-semibold text-white">ASIC Cluster</div>
            <div className="text-[11px] text-[#8f9cae] font-mono leading-relaxed">
              192.168.30.0/24<br />
              Z15PRO-001 &amp; Z15PRO-002<br />
              <span className="text-[#00c087] font-semibold">Intended zero WAN egress</span>
            </div>
          </div>

          {/* VLAN 40: Telemetry */}
          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg space-y-2">
            <div className="flex items-center justify-between text-amber-400 font-bold border-b border-[#282e3e] pb-1.5">
              <span className="flex items-center gap-1.5 font-mono">
                <Activity className="w-3.5 h-3.5" />
                VLAN 40
              </span>
              <span className="text-[10px] text-[#00c087]">MODEL</span>
            </div>
            <div className="text-xs font-semibold text-white">Telemetry & PDU</div>
            <div className="text-[11px] text-[#8f9cae] font-mono leading-relaxed">
              192.168.40.0/24<br />
              Smart Energy Meter<br />
              Duct Temp Probes
            </div>
          </div>
        </div>

        <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg text-xs text-[#8f9cae] flex items-center justify-between">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#00c087]" />
            <span>INTENDED FIREWALL POLICY #A14: ASIC hardware has no direct WAN egress; modeled Stratum traffic routes via local proxy. Rule enforcement is not verified.</span>
          </span>
          <span className="text-amber-300 font-bold">POLICY MODEL ONLY</span>
        </div>
      </div>

      {/* Node Ping Latency Matrix */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm text-xs font-sans">
        <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Network Latency Matrix
          </h3>
          <span className="text-[11px] text-[#8f9cae] font-mono">Simulated ping estimate</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono">
          {miners.map((m) => (
            <div key={m.id} className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg flex items-center justify-between">
              <div>
                <span className="font-bold text-white block">{m.name} ({m.ipAddress})</span>
                <span className="text-[11px] text-[#8f9cae]">{m.model} • MAC: {m.macAddress}</span>
              </div>
              <div className="text-right">
                <span className="text-[#00c087] font-bold">{m.pingMs} ms</span>
                <span className="text-[10px] text-[#8f9cae] block">Local LAN (VLAN 30)</span>
              </div>
            </div>
          ))}

          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg flex items-center justify-between">
            <div>
              <span className="font-bold text-white block">2Miners Equihash EU Stratum</span>
              <span className="text-[11px] text-[#8f9cae]">{poolInfo.url}</span>
            </div>
            <div className="text-right">
              <span className="text-[#00c087] font-bold">{poolInfo.latencyMs} ms</span>
              <span className="text-[10px] text-[#8f9cae] block">SSL Stratum TCP</span>
            </div>
          </div>

          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg flex items-center justify-between">
            <div>
              <span className="font-bold text-white block">NiceHash Equihash Failover</span>
              <span className="text-[11px] text-[#8f9cae]">stratum+tcp://equihash.eu.nicehash.com:3357</span>
            </div>
            <div className="text-right">
              <span className={`font-bold ${standbyPingMs > 80 ? 'text-amber-400' : 'text-[#00c087]'}`}>{standbyPingMs} ms</span>
              <span className="text-[10px] text-[#8f9cae] block">Standby Path</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
