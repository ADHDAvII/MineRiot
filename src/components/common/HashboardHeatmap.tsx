import React from 'react';
import { HashboardTelemetry } from '../../types/mineriot';

interface HashboardHeatmapProps {
  hashboards: HashboardTelemetry[];
}

export const HashboardHeatmap: React.FC<HashboardHeatmapProps> = ({ hashboards }) => {
  return (
    <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3.5 select-none">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-xs font-sans font-semibold text-[#8f9cae]">
          Equihash ASIC Chip Matrix (3x Hashboards • 216 Custom Silicon Nodes)
        </span>
        <div className="flex items-center gap-3 text-[11px] font-sans text-[#8f9cae]">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00c087]" /> Nominal
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#f39200]" /> Elevated
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> Hotspot / Error
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {hashboards.map((hb) => {
          const isWarning = hb.status === 'WARNING';
          const isCritical = hb.status === 'CRITICAL';

          return (
            <div key={hb.boardId} className="bg-[#1a1e28] border border-[#282e3e] rounded-md p-3 hover:border-[#3b4358] transition-colors">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-bold text-[#ffffff] font-sans">Hashboard #{hb.boardId}</span>
                <span className={`font-mono font-semibold ${isCritical ? 'text-rose-400' : isWarning ? 'text-[#f39200]' : 'text-[#00c087]'}`}>
                  {hb.hashrateKSol} kSol/s • {hb.outletTempC}°C
                </span>
              </div>

              {/* 72 Micro-cells */}
              <div className="grid grid-cols-12 gap-0.5 p-1 bg-[#11141a] border border-[#282e3e] rounded-sm">
                {Array.from({ length: hb.chipCount }).map((_, cIdx) => {
                  let chipColor = 'bg-[#00c087]/80 hover:bg-[#00c087]';
                  if (isCritical) {
                    chipColor = cIdx % 5 === 0 ? 'bg-rose-500' : 'bg-[#f39200]';
                  } else if (isWarning) {
                    chipColor = cIdx % 7 === 0 ? 'bg-[#f39200]' : 'bg-[#00c087]/80';
                  }

                  return (
                    <div
                      key={cIdx}
                      title={`Chip #${cIdx + 1}: ${hb.outletTempC - 2 + (cIdx % 4)}°C - OK`}
                      className={`h-2.5 w-full rounded-xs transition-colors ${chipColor}`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-[#8f9cae] mt-2 px-0.5">
                <span>Inlet: {hb.inletTempC}°C</span>
                <span>HW Errors: {hb.hwErrors}</span>
                <span>Voltage: {hb.voltageV}V</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
