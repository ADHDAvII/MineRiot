import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { StatusBadge } from '../common/StatusBadge';
import { 
  Radio, 
  Layers, 
  ShieldCheck, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  ExternalLink,
  RefreshCw,
  Server,
  Zap
} from 'lucide-react';

export const PoolView: React.FC = () => {
  const { poolInfo, miners, shareAcceptanceRate, totalAcceptedShares, totalRejectedShares, totalHashrateKSol } = useMineriot();
  const [isPinging, setIsPinging] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);

  const totalStaleShares = miners.reduce((acc, m) => acc + m.staleShares, 0);
  const totalPureRejectedShares = miners.reduce((acc, m) => acc + m.rejectedShares, 0);
  const totalAllShares = totalAcceptedShares + totalStaleShares + totalPureRejectedShares;
  const dynamicStaleRate = totalAllShares > 0 ? Number(((totalStaleShares / totalAllShares) * 100).toFixed(2)) : 0;
  const dynamicRejectedRate = totalAllShares > 0 ? Number(((totalPureRejectedShares / totalAllShares) * 100).toFixed(2)) : 0;

  const handleTestStratum = async () => {
    setIsPinging(true);
    setPingResult(null);
    await new Promise(r => setTimeout(r, 300));
    setIsPinging(false);
    setPingResult(
      poolInfo.connected
        ? `Pool endpoint ${poolInfo.url} reported active by connected miner(s).`
        : `No active pool connection reported (${poolInfo.url}). Connect a real miner IP first.`,
    );
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Pool Header Bar */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg border border-[#00c087]/30 bg-[#00c087]/15 text-[#00c087]">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white tracking-wide font-sans">
                {poolInfo.name}
              </h2>
              <span className={`text-[10px] font-sans px-2.5 py-0.5 rounded-md font-semibold border ${
                poolInfo.connected 
                  ? 'border-[#00c087]/30 bg-[#00c087]/15 text-[#00c087]' 
                  : 'border-rose-500/30 bg-rose-500/15 text-rose-400'
              }`}>
                {poolInfo.usingFallback ? 'FAILOVER ACTIVE' : poolInfo.connected ? 'CONNECTED' : 'DISCONNECTED'}
              </span>
            </div>
            <p className="text-xs text-[#8f9cae] mt-0.5 font-mono">
              Endpoint: <span className="text-[#f39200]">{poolInfo.url}</span> • Protocol: {poolInfo.stratumVersion}
            </p>
          </div>
        </div>

        <button
          onClick={handleTestStratum}
          disabled={isPinging}
          className="px-3.5 py-2 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin text-[#f39200]' : ''}`} />
          <span>{isPinging ? 'Checking...' : 'Check Pool Status'}</span>
        </button>
      </div>

      {pingResult && (
        <div className="bg-[#00c087]/10 border border-[#00c087]/30 rounded-lg p-3 text-xs font-mono text-[#00c087] flex items-center justify-between">
          <span>{pingResult}</span>
          <button onClick={() => setPingResult(null)} className="text-[#8f9cae] hover:text-white">✕</button>
        </div>
      )}

      {/* Pool Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Sample Pool Hashrate</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {poolInfo.poolHashrateMSol} <span className="text-xs text-[#8f9cae]">MSol/s</span>
          </div>
          <div className="text-[11px] text-[#00c087] mt-1 font-mono">
            Your Rig: {poolInfo.poolHashrateMSol > 0 ? `${((totalHashrateKSol / (poolInfo.poolHashrateMSol * 1000)) * 100).toFixed(2)}% share` : '—'}
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Current Vardiff Difficulty</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {poolInfo.currentDifficulty}
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-1">
            Target per worker: 131,072
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Sample Block Height</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            #{poolInfo.networkBlockHeight}
          </div>
          <div className="text-[11px] text-[#f39200] mt-1">
            Last pool block: {poolInfo.lastBlockFoundTime}
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Simulated Stratum Latency</div>
          <div className="text-2xl font-bold font-mono text-[#00c087] mt-1">
            {poolInfo.latencyMs} <span className="text-xs text-[#8f9cae]">ms</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-1">
            Via Tiwaripur fiber uplink
          </div>
        </div>
      </div>

      {/* Workers Management Table */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Server className="w-4 h-4 text-[#f39200]" />
            Simulated Equihash Workers ({miners.length})
          </h3>
          <span className="text-[11px] text-[#8f9cae]">
            Simulated reporting state
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[#282e3e] text-[10px] text-[#8f9cae] uppercase">
                <th className="py-2.5 px-3">Worker Name</th>
                <th className="py-2.5 px-3">Physical ASIC</th>
                <th className="py-2.5 px-3">Reported Speed</th>
                <th className="py-2.5 px-3">Valid Shares</th>
                <th className="py-2.5 px-3">Stale Shares</th>
                <th className="py-2.5 px-3">Rejected</th>
                <th className="py-2.5 px-3">Last Submission</th>
                <th className="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#282e3e]">
              {miners.map((m) => (
                <tr key={m.id} className="hover:bg-[#1f2430] transition-colors">
                  <td className="py-3 px-3 font-bold text-[#f39200]">
                    {m.poolConfig.workerName}
                  </td>
                  <td className="py-3 px-3 text-white">
                    {m.name} ({m.ipAddress})
                  </td>
                  <td className="py-3 px-3 text-white font-semibold">
                    {m.hashrateKSol} kSol/s
                  </td>
                  <td className="py-3 px-3 text-[#00c087] font-semibold">
                    {m.acceptedShares.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-amber-400">
                    {m.staleShares}
                  </td>
                  <td className="py-3 px-3 text-rose-400">
                    {m.rejectedShares}
                  </td>
                  <td className="py-3 px-3 text-[#8f9cae]">
                    {m.lastShareTime}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <StatusBadge status={m.status} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Share Validator Breakdown & Difficulty Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Share Distribution */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00c087]" />
              Share Validator Audit
            </h3>
            <span className="text-[10px] text-[#00c087] font-bold font-mono">{shareAcceptanceRate}% EFFICIENCY</span>
          </div>

          <div className="space-y-2.5 font-sans">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#8f9cae]">Accepted Shares ({totalAcceptedShares.toLocaleString()})</span>
                <span className="text-[#00c087] font-bold font-mono">{shareAcceptanceRate}%</span>
              </div>
              <div className="w-full h-2 bg-[#11141a] border border-[#282e3e] rounded-full overflow-hidden">
                <div 
                  className="h-full bg-[#00c087] rounded-full" 
                  style={{ width: `${shareAcceptanceRate}%` }} 
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#8f9cae]">Stale Submissions (Late block: {totalStaleShares})</span>
                <span className="text-amber-400 font-bold font-mono">{dynamicStaleRate}%</span>
              </div>
              <div className="w-full h-2 bg-[#11141a] border border-[#282e3e] rounded-full overflow-hidden">
                <div className="h-full bg-amber-400 rounded-full" style={{ width: `${Math.min(dynamicStaleRate, 100)}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#8f9cae]">Rejected Submissions (Target mismatch: {totalPureRejectedShares})</span>
                <span className="text-rose-400 font-bold font-mono">{dynamicRejectedRate}%</span>
              </div>
              <div className="w-full h-2 bg-[#11141a] border border-[#282e3e] rounded-full overflow-hidden">
                <div className="h-full bg-rose-400 rounded-full" style={{ width: `${Math.min(dynamicRejectedRate, 100)}%` }} />
              </div>
            </div>
          </div>

          <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg text-[11px] text-[#8f9cae] leading-relaxed">
            Shares are validated against the Equihash 144_5 target before transmission. Any rejected share is logged with exact nonce parameters.
          </div>
        </div>

        {/* Stratum Job Architecture */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm text-xs space-y-3 font-sans">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#f39200]" />
              Active Stratum Job Parameters
            </h3>
            <span className="text-[10px] text-[#f39200] font-mono font-semibold">JOB: #8c72f1a</span>
          </div>

          <div className="space-y-1.5 text-xs font-mono">
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Job Notification:</span>
              <span className="text-white">mining.notify (Clean jobs: true)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Target Difficulty:</span>
              <span className="text-white">0x00000001f3b800000000...</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">Equihash N / K:</span>
              <span className="text-white">N=144, K=5 (Zcash Mainnet)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#282e3e]/70">
              <span className="text-[#8f9cae]">ExtraNonce1 Size:</span>
              <span className="text-white">4 Bytes (Worker Unique)</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#8f9cae]">Pool Fee:</span>
              <span className="text-[#00c087] font-semibold">1.0% (PPLNS payout schema)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
