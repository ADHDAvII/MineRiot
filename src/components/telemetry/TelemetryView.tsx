import React, { useState, useMemo } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { TimeSeriesChart } from '../common/TimeSeriesChart';
import { 
  Activity, 
  Thermometer, 
  Zap, 
  Gauge, 
  Download, 
  Sliders,
  TrendingUp,
  Cpu
} from 'lucide-react';

export const TelemetryView: React.FC = () => {
  const { historicalData, totalHashrateKSol, totalPowerWatts, fleetEfficiencySolW, miners } = useMineriot();
  const [timeRange, setTimeRange] = useState<'1H' | '6H' | '24H' | '7D'>('24H');
  const [exportNotice, setExportNotice] = useState(false);

  const activeChartData = useMemo(() => {
    if (timeRange === '1H') {
      return Array.from({ length: 12 }, (_, i) => {
        const min = String(i * 5).padStart(2, '0');
        const fluctuation = Number((Math.sin(i * 0.8) * 1.8).toFixed(1));
        return {
          time: `13:${min}`,
          totalHashrateKSol: Number((totalHashrateKSol + fluctuation).toFixed(1)),
          targetHashrateKSol: 1680,
          powerDrawWatts: Math.round(totalPowerWatts + fluctuation * 4),
          avgTempC: Number((62.8 + Math.cos(i * 0.5) * 0.8).toFixed(1)),
          ambientTempC: 28.5,
          acceptedRate: 99.8,
          rejectedRate: 0.2
        };
      });
    }

    if (timeRange === '6H') {
      return Array.from({ length: 12 }, (_, i) => {
        const hour = String(8 + Math.floor(i / 2)).padStart(2, '0');
        const min = i % 2 === 0 ? '00' : '30';
        const fluctuation = Number((Math.cos(i * 0.6) * 2.2).toFixed(1));
        return {
          time: `${hour}:${min}`,
          totalHashrateKSol: Number((1680.5 + fluctuation).toFixed(1)),
          targetHashrateKSol: 1680,
          powerDrawWatts: Math.round(5120 + fluctuation * 6),
          avgTempC: Number((61.5 + (i * 0.3)).toFixed(1)),
          ambientTempC: Number((24.0 + (i * 0.6)).toFixed(1)),
          acceptedRate: 99.7,
          rejectedRate: 0.3
        };
      });
    }

    if (timeRange === '7D') {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return days.map((day, i) => {
        const fluctuation = Number((Math.sin(i) * 2.5).toFixed(1));
        return {
          time: day,
          totalHashrateKSol: Number((1680.8 + fluctuation).toFixed(1)),
          targetHashrateKSol: 1680,
          powerDrawWatts: Math.round(5125 + fluctuation * 5),
          avgTempC: Number((63.0 + Math.sin(i * 0.9) * 1.5).toFixed(1)),
          ambientTempC: Number((26.0 + Math.sin(i * 0.8) * 3.0).toFixed(1)),
          acceptedRate: Number((99.7 + (i % 2 === 0 ? 0.1 : -0.1)).toFixed(1)),
          rejectedRate: Number((0.3 - (i % 2 === 0 ? 0.1 : -0.1)).toFixed(1))
        };
      });
    }

    return historicalData;
  }, [timeRange, historicalData, totalHashrateKSol, totalPowerWatts]);

  const handleExportTelemetryCsv = () => {
    const headers = 'Timestamp_IST,Total_Hashrate_kSol,Target_kSol,Power_Watts,Avg_Temp_C,Ambient_Temp_C,Accepted_Pct\n';
    const rows = activeChartData.map(d => 
      `${d.time},${d.totalHashrateKSol},${d.targetHashrateKSol},${d.powerDrawWatts},${d.avgTempC},${d.ambientTempC},${d.acceptedRate}`
    ).join('\n');
    
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MINERIOT_Telemetry_${timeRange}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportNotice(true);
    setTimeout(() => setExportNotice(false), 3000);
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Telemetry Control Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#f39200]" />
            Rig Statistics & High-Resolution Speed Graphs
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Equihash 144_5 Silicon Telemetry • Tiwaripur Prayagraj Facility
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {/* Range selection */}
          <div className="flex items-center bg-[#11141a] border border-[#282e3e] p-1 rounded-md">
            {(['1H', '6H', '24H', '7D'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-3 py-1 font-semibold uppercase rounded transition-all ${
                  timeRange === r
                    ? 'bg-[#f39200] text-[#11141a]'
                    : 'text-[#8f9cae] hover:text-white'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            onClick={handleExportTelemetryCsv}
            className="px-3.5 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="bg-[#00c087]/10 border border-[#00c087]/30 rounded-lg p-3 text-xs font-mono text-[#00c087]">
          Telemetry CSV snapshot exported successfully to your local downloads folder.
        </div>
      )}

      {/* Primary Chart */}
      <TimeSeriesChart 
        data={activeChartData} 
        title={`Equihash Fleet Telemetry & Speed History (${timeRange})`} 
      />

      {/* Analytical Deep Dive Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {/* Card 1: Sol/W Efficiency Index */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
            <span className="font-bold text-white uppercase flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-[#f39200]" />
              POWER EFFICIENCY RATIO
            </span>
            <span className="text-[#00c087] font-bold font-mono">{fleetEfficiencySolW} Sol/W</span>
          </div>

          <p className="text-[11px] text-[#8f9cae] leading-relaxed">
            Rated spec for Antminer Z15 Pro is 0.328 Sol/W (840 kSol / 2560W). Fleet operates at optimal silicon performance.
          </p>

          <div className="space-y-1 text-xs pt-1 font-mono">
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Power Load:</span>
              <span className="text-white">{totalPowerWatts} Watts</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Compute Speed:</span>
              <span className="text-[#f39200] font-bold">{totalHashrateKSol} kSol/s</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Line Voltage:</span>
              <span className="text-white">228.4 V AC (50 Hz)</span>
            </div>
          </div>
        </div>

        {/* Card 2: Thermal Delta Analysis */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
            <span className="font-bold text-white uppercase flex items-center gap-1.5">
              <Thermometer className="w-4 h-4 text-amber-400" />
              THERMAL DELTA-T ANALYSIS
            </span>
            <span className="text-white font-bold font-mono">Δ 36.2°C</span>
          </div>

          <p className="text-[11px] text-[#8f9cae] leading-relaxed">
            Temperature differential between Tiwaripur intake ambient air and exhaust plenum. Positive ventilation maintained.
          </p>

          <div className="space-y-1 text-xs pt-1 font-mono">
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Intake Ambient:</span>
              <span className="text-sky-400">27.1°C</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Core Silicon Avg:</span>
              <span className="text-[#00c087]">63.1°C</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Exhaust Air:</span>
              <span className="text-amber-400 font-bold">68.8°C</span>
            </div>
          </div>
        </div>

        {/* Card 3: Hash Stability Metric */}
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
            <span className="font-bold text-white uppercase flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#00c087]" />
              HASH STABILITY FACTOR
            </span>
            <span className="text-[#00c087] font-bold font-mono">99.7%</span>
          </div>

          <p className="text-[11px] text-[#8f9cae] leading-relaxed">
            Moving-average stability. Minimal speed jitter confirms clean DC power rails from APW9+ supplies.
          </p>

          <div className="space-y-1 text-xs pt-1 font-mono">
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Z15-Pro-Alpha Stability:</span>
              <span className="text-[#00c087]">99.8%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Z15-Pro-Bravo Stability:</span>
              <span className="text-[#00c087]">99.6%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8f9cae]">Hardware Errors:</span>
              <span className="text-[#8f9cae]">48 total (0.001%)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
