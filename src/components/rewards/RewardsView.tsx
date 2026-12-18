import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { StatusBadge } from '../common/StatusBadge';
import { 
  DollarSign, 
  Download, 
  Plus, 
  ExternalLink, 
  Calendar, 
  CheckCircle2, 
  Clock,
  Layers,
  ArrowUpRight
} from 'lucide-react';

export const RewardsView: React.FC = () => {
  const { 
    rewards, 
    recordRewardPayout, 
    poolInfo,
    currentZecPriceInr,
    currentZecPriceUsd,
    nextPayoutCountdown
  } = useMineriot();
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutTx, setPayoutTx] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const totalZecMined = rewards.reduce((acc, r) => acc + r.amount, 0);

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(payoutAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Enter an amount greater than zero.');
      return;
    }
    setFormError(null);
    try {
      await recordRewardPayout(amount, payoutTx.trim());
      setIsRecordModalOpen(false);
      setPayoutAmount('');
      setPayoutTx('');
    } catch {
      setFormError('Could not add the simulated payout record. Try again.');
    }
  };

  const escapeCsvCell = (val: unknown): string => {
    const raw = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    const headers = 'Reward_ID,Timestamp,Asset,Amount,Fiat_USD,Fiat_INR,Payout_TxID,Block_Height,Status\n';
    const rows = rewards.map(r =>
      [r.id, r.timestamp, r.asset, r.amount, r.fiatValueUsd, r.fiatValueInr, r.payoutTxId, r.blockHeight, r.status]
        .map(escapeCsvCell)
        .join(',')
    ).join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MINERIOT_Payouts_Ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Rewards Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#f39200]" />
            Simulated Reward & Payout Preview
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            No mining pool is connected; payouts are not verified or persisted.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setFormError(null);
              setIsRecordModalOpen(true);
            }}
            className="px-3.5 py-2 bg-[#f39200] hover:bg-[#f89e1b] text-[#11141a] font-sans text-xs font-bold rounded-md transition-colors flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Simulated Payout</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Simulated Mined Total</div>
          <div className="text-2xl font-bold font-mono text-[#00c087] mt-1">
            {totalZecMined.toFixed(4)} <span className="text-xs text-[#8f9cae]">ZEC</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5 font-mono">
            Spot: ~₹{(totalZecMined * currentZecPriceInr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} (${(totalZecMined * currentZecPriceUsd).toLocaleString('en-US', { maximumFractionDigits: 0 })})
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Illustrative Settlement Timer</div>
          <div className="text-2xl font-bold font-mono text-white mt-1 flex items-center gap-1.5">
            <Clock className="w-5 h-5 text-[#f39200]" />
            <span>{nextPayoutCountdown}</span>
          </div>
          <div className="text-[11px] text-[#00c087] mt-0.5 font-sans">
            No pool schedule is connected
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Unpaid Pool Balance</div>
          <div className="text-xl font-bold font-mono text-[#8f9cae] mt-2">Unavailable</div>
          <div className="text-[11px] text-[#8f9cae] mt-1">No pool data source is connected</div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Live ZEC Spot Price</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            ${currentZecPriceUsd.toLocaleString()} <span className="text-xs text-[#00c087] font-semibold">SPOT</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5 font-mono">
            ₹{currentZecPriceInr.toLocaleString('en-IN')} / ZEC
          </div>
        </div>
      </div>

      {/* Rewards Ledger Table */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider font-sans">
            Local Simulation Records ({rewards.length})
          </h3>
          <span className="text-[11px] text-[#8f9cae]">
            Not verified accounting records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[#282e3e] text-[10px] text-[#8f9cae] uppercase">
                <th className="py-2.5 px-3">Timestamp (IST)</th>
                <th className="py-2.5 px-3">Mined Amount</th>
                <th className="py-2.5 px-3">Fiat Equiv. (INR)</th>
                <th className="py-2.5 px-3">Block Height</th>
                <th className="py-2.5 px-3">Reference</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#282e3e]">
              {rewards.map((r) => (
                <tr key={r.id} className="hover:bg-[#1f2430] transition-colors">
                  <td className="py-3 px-3 text-white whitespace-nowrap">
                    {r.timestamp}
                  </td>
                  <td className="py-3 px-3 text-[#00c087] font-bold whitespace-nowrap">
                    +{r.amount} {r.asset}
                  </td>
                  <td className="py-3 px-3 text-white whitespace-nowrap">
                    ₹{r.fiatValueInr.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-[#f39200] whitespace-nowrap">
                    {r.blockHeight > 0 ? `#${r.blockHeight}` : 'Unavailable'}
                  </td>
                  <td className="py-3 px-3 text-[#8f9cae]">
                    <span className="flex items-center gap-1 font-mono text-[11px] hover:text-[#f39200] cursor-pointer">
                      <span>{r.payoutTxId || 'No verified transaction'}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                    </span>
                  </td>
                  <td className="py-3 px-3 text-[#8f9cae]">
                    {r.minerOrigin}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <StatusBadge status={r.status} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payout Modal */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
          <div className="w-full max-w-md bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-4">
              <h3 className="text-sm font-bold text-white uppercase font-sans">
                Record Pool Payout Settlement
              </h3>
              <button
                onClick={() => setIsRecordModalOpen(false)}
                className="text-[#8f9cae] hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordPayout} className="space-y-3 font-sans text-xs">
              {formError && (
                <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/50 p-2 text-rose-200">
                  {formError}
                </p>
              )}
              <p className="rounded-lg border border-amber-400/40 bg-amber-950/30 p-3 text-[11px] text-amber-200">
                This adds a local simulation record only. No pool payout is verified, no transaction is submitted, and this entry is not saved to Firestore.
              </p>
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Mined Amount (ZEC)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  max="1000000000"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Optional unverified reference
                </label>
                <input
                  type="text"
                  placeholder="Optional note or reference"
                  value={payoutTx}
                  onChange={(e) => setPayoutTx(e.target.value)}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                />
              </div>

              <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg text-[11px] text-[#8f9cae]">
                Display values use the current quoted rate (₹{Math.round(currentZecPriceInr).toLocaleString('en-IN')}/ZEC • ${currentZecPriceUsd.toFixed(2)}); they are estimates and are not an accounting entry.
              </div>

              <div className="pt-3 border-t border-[#282e3e] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(false)}
                  className="px-4 py-2 border border-[#282e3e] bg-[#11141a] rounded-md text-white hover:bg-[#222736]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#f39200] text-[#11141a] font-bold rounded-md hover:bg-[#f89e1b]"
                >
                  Add Simulation Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
