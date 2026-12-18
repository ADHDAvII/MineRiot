import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { 
  FileText, 
  Download, 
  Printer, 
  Calendar, 
  CheckCircle2, 
  TrendingUp,
  Cpu,
  Zap,
  DollarSign
} from 'lucide-react';

export const ReportsView: React.FC = () => {
  const { 
    totalHashrateKSol, 
    totalPowerWatts, 
    shareAcceptanceRate, 
    miners, 
    electricityConfig, 
    dailyElectricityCostInr,
    estimatedDailyZec,
    estimatedDailyInr,
    estimatedDailyNetProfitInr,
    expenses,
    rewards,
    currentZecPriceInr,
    currentZecPriceUsd
  } = useMineriot();

  const [reportPeriod, setReportPeriod] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  const multiplier = reportPeriod === 'DAILY' ? 1 : reportPeriod === 'WEEKLY' ? 7 : 30;
  const periodLabel = reportPeriod === 'DAILY' ? 'Daily Report' : reportPeriod === 'WEEKLY' ? 'Weekly Summary (7-Day)' : 'Monthly Operations (30-Day)';

  const periodZec = (estimatedDailyZec * multiplier).toFixed(4);
  const periodInrRevenue = (estimatedDailyInr * multiplier).toFixed(0);
  const periodPowerCost = (dailyElectricityCostInr * multiplier).toFixed(0);
  const periodNetProfit = (estimatedDailyNetProfitInr * multiplier).toFixed(0);
  const periodKwh = (((totalPowerWatts / 1000) * 24) * multiplier).toFixed(1);

  const handleExportJson = () => {
    const reportData = {
      facility: 'MINERIOT Node #1 Tiwaripur, Prayagraj',
      period: reportPeriod,
      generatedAt: new Date().toISOString(),
      fleet: {
        totalMiners: miners.length,
        models: 'Bitmain Antminer Z15 Pro (Equihash 144_5)',
        totalHashrateKSol,
        totalPowerWatts,
        shareAcceptanceRate,
      },
      economics: {
        periodZec,
        periodInrRevenue,
        periodPowerCost,
        periodNetProfit,
        periodKwh,
        electricityTariffPerKwh: electricityConfig.tariffPerKwhInr,
        zecSpotPriceInr: currentZecPriceInr,
        zecSpotPriceUsd: currentZecPriceUsd,
      },
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MINERIOT_Report_${reportPeriod}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 3000);
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#f39200]" />
            Operations & Performance Reports
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Audit logs of compute output, power consumption, and net earnings
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center bg-[#11141a] border border-[#282e3e] p-1 rounded-md">
            {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setReportPeriod(p)}
                className={`px-3 py-1 uppercase font-semibold rounded transition-all ${
                  reportPeriod === p
                    ? 'bg-[#f39200] text-[#11141a]'
                    : 'text-[#8f9cae] hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print View</span>
          </button>

          <button
            onClick={handleExportJson}
            className="px-3.5 py-2 bg-[#f39200] hover:bg-[#f89e1b] text-[#11141a] font-bold rounded-md transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {downloadSuccess && (
        <div className="bg-[#00c087]/10 border border-[#00c087]/30 rounded-lg p-3 text-xs font-mono text-[#00c087]">
          Generated audit report package downloaded successfully.
        </div>
      )}

      {/* Printable Report Container */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-6 space-y-6 shadow-sm font-sans text-xs">
        {/* Document Header */}
        <div className="border-b border-[#282e3e] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xl font-bold text-white tracking-wide">
              MINERIOT INFRASTRUCTURE AUDIT REPORT
            </div>
            <div className="text-xs text-[#f39200] mt-0.5 font-bold">
              NODE: TIWARIPUR #01 • PRAYAGRAJ, UTTAR PRADESH
            </div>
            <div className="text-[11px] text-[#8f9cae] mt-1">
              Document Classification: Private & Confidential Operations Record
            </div>
          </div>

          <div className="text-right text-[11px] space-y-0.5 font-mono">
            <div><span className="text-[#8f9cae]">Scope:</span> <span className="text-white font-bold">{periodLabel}</span></div>
            <div><span className="text-[#8f9cae]">Generated:</span> <span className="text-white">{new Date().toLocaleDateString('en-IN')} IST</span></div>
            <div><span className="text-[#8f9cae]">Auditor:</span> <span className="text-white">Awanish Tripathi (Lead Architect)</span></div>
          </div>
        </div>

        {/* Section 1: Fleet & Compute Summary */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#f39200]" />
            1. COMPUTATIONAL PERFORMANCE AUDIT
          </h4>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#11141a] border border-[#282e3e] rounded-lg p-3.5">
            <div>
              <span className="text-[10px] text-[#8f9cae] block">ACTIVE HARDWARE</span>
              <span className="text-base font-bold text-white font-mono">{miners.length}x Antminer Z15 Pro</span>
              <span className="text-[10px] text-[#8f9cae]">6x Blades Active</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">TOTAL RIG SPEED</span>
              <span className="text-base font-bold text-[#f39200] font-mono">{totalHashrateKSol} kSol/s</span>
              <span className="text-[10px] text-[#8f9cae]">Equihash 144_5</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">SHARE ACCEPTANCE</span>
              <span className="text-base font-bold text-[#00c087] font-mono">{shareAcceptanceRate}%</span>
              <span className="text-[10px] text-[#8f9cae]">Quality Factor</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">FLEET UPTIME</span>
              <span className="text-base font-bold text-[#00c087] font-mono">99.98%</span>
              <span className="text-[10px] text-[#8f9cae]">Zero Critical Drops</span>
            </div>
          </div>
        </div>

        {/* Section 2: Energy & Electricity Consumption */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" />
            2. ELECTRICAL ENERGY & TARIFF ACCOUNTING
          </h4>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#11141a] border border-[#282e3e] rounded-lg p-3.5">
            <div>
              <span className="text-[10px] text-[#8f9cae] block">ENERGY CONSUMED</span>
              <span className="text-base font-bold text-amber-400 font-mono">{periodKwh} kWh</span>
              <span className="text-[10px] text-[#8f9cae]">Grid Draw</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">UPPCL TARIFF RATE</span>
              <span className="text-base font-bold text-white font-mono">₹{electricityConfig.tariffPerKwhInr} / kWh</span>
              <span className="text-[10px] text-[#8f9cae]">Commercial Tier</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">POWER EXPENSE</span>
              <span className="text-base font-bold text-rose-400 font-mono">₹{Number(periodPowerCost).toLocaleString('en-IN')}</span>
              <span className="text-[10px] text-[#8f9cae]">Incurred Bill</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">POWER FACTOR & PUE</span>
              <span className="text-base font-bold text-[#00c087] font-mono">1.08 PUE</span>
              <span className="text-[10px] text-[#8f9cae]">Cooling Overhead</span>
            </div>
          </div>
        </div>

        {/* Section 3: Financial Reconciliation */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#00c087]" />
            3. FINANCIAL RECONCILIATION & NET REVENUE
          </h4>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#11141a] border border-[#282e3e] rounded-lg p-3.5">
            <div>
              <span className="text-[10px] text-[#8f9cae] block">MINED ASSET (ZEC)</span>
              <span className="text-base font-bold text-[#00c087] font-mono">{periodZec} ZEC</span>
              <span className="text-[10px] text-[#8f9cae]">To Cold Storage</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">GROSS REVENUE (INR)</span>
              <span className="text-base font-bold text-[#00c087] font-mono">₹{Number(periodInrRevenue).toLocaleString('en-IN')}</span>
              <span className="text-[10px] text-[#8f9cae]">@ ₹{Math.round(currentZecPriceInr).toLocaleString('en-IN')}/ZEC (${currentZecPriceUsd.toFixed(2)})</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">NET OPERATING PROFIT</span>
              <span className="text-base font-bold text-[#f39200] font-mono">₹{Number(periodNetProfit).toLocaleString('en-IN')}</span>
              <span className="text-[10px] text-[#8f9cae]">Post Power Deductions</span>
            </div>
            <div>
              <span className="text-[10px] text-[#8f9cae] block">OPERATING MARGIN</span>
              <span className="text-base font-bold text-[#00c087] font-mono">
                {Number(periodInrRevenue) > 0 ? `${((Number(periodNetProfit) / Number(periodInrRevenue)) * 100).toFixed(1)}%` : '0.0%'}
              </span>
              <span className="text-[10px] text-[#8f9cae]">Net Positive Cashflow</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-[#282e3e] flex flex-wrap items-center justify-between text-[11px] text-[#8f9cae]">
          <span>MINERIOT Engine v1.0.4 • Tiwaripur Prayagraj Facility</span>
          <span className="font-mono">SHA256: 8a4c99e120d...f3a992b</span>
        </div>
      </div>
    </div>
  );
};
