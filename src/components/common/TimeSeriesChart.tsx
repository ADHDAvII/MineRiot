import React, { useState } from 'react';
import { HistoricalTelemetryPoint } from '../../types/mineriot';

interface TimeSeriesChartProps {
  data: HistoricalTelemetryPoint[];
  metricType?: 'hashrate' | 'temperature' | 'power' | 'shares';
  title?: string;
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  data,
  metricType = 'hashrate',
  title = 'Mining Rig Telemetry & Speed History',
}) => {
  const [activeMetric, setActiveMetric] = useState<'hashrate' | 'temperature' | 'power' | 'shares'>(metricType);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Determine series to draw based on activeMetric
  let primaryValues: number[] = [];
  let secondaryValues: number[] = [];
  let unit = '';
  let primaryLabel = '';
  let secondaryLabel = '';
  let primaryColor = '#f39200'; // NiceHash signature orange
  let secondaryColor = '#00c087'; // NiceHash signature green

  if (activeMetric === 'hashrate') {
    primaryValues = data.map(d => d.totalHashrateKSol);
    secondaryValues = data.map(d => d.targetHashrateKSol);
    unit = 'kSol/s';
    primaryLabel = 'Actual Rig Speed';
    secondaryLabel = 'Pool Target Spec';
    primaryColor = '#f39200';
    secondaryColor = '#00c087';
  } else if (activeMetric === 'temperature') {
    primaryValues = data.map(d => d.avgTempC);
    secondaryValues = data.map(d => d.ambientTempC);
    unit = '°C';
    primaryLabel = 'Z15 Core Temp';
    secondaryLabel = 'Prayagraj Ambient Intake';
    primaryColor = '#f39200';
    secondaryColor = '#3b82f6';
  } else if (activeMetric === 'power') {
    primaryValues = data.map(d => d.powerDrawWatts);
    secondaryValues = data.map(d => 3020);
    unit = 'Watts';
    primaryLabel = 'Fleet Power Draw';
    secondaryLabel = 'Rated Baseline';
    primaryColor = '#f39200';
    secondaryColor = '#64748b';
  } else {
    primaryValues = data.map(d => d.acceptedRate);
    secondaryValues = data.map(d => d.rejectedRate);
    unit = '%';
    primaryLabel = 'Accepted Speed Rate';
    secondaryLabel = 'Rejection Rate';
    primaryColor = '#00c087';
    secondaryColor = '#ef4444';
  }

  if (data.length === 0) {
    return (
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-4 font-sans select-none shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3 border-b border-[#282e3e] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[#ffffff] tracking-wide flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f39200]" />
              {title}
            </h3>
            <p className="text-[11px] font-sans text-[#8f9cae] mt-0.5">
              Waiting for telemetry samples
            </p>
          </div>
        </div>
        <div className="h-[180px] flex items-center justify-center text-xs font-mono text-[#8f9cae]">
          No telemetry samples collected yet. Connect a miner or switch to a live window.
        </div>
      </div>
    );
  }

  const minVal = Math.min(...primaryValues, ...secondaryValues) * 0.96;
  const maxVal = Math.max(...primaryValues, ...secondaryValues) * 1.04;
  const range = maxVal - minVal || 1;

  const width = 800;
  const height = 220;
  const padLeft = 55;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 30;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const getX = (idx: number) => padLeft + (idx / Math.max(1, data.length - 1)) * chartW;
  const getY = (val: number) => padTop + chartH - ((val - minVal) / range) * chartH;

  const primaryPoints = primaryValues.map((v, i) => `${getX(i)},${getY(v)}`).join(' ');
  const secondaryPoints = secondaryValues.map((v, i) => `${getX(i)},${getY(v)}`).join(' ');

  const firstX = getX(0);
  const lastX = getX(data.length - 1);
  const baselineY = padTop + chartH;
  const primaryArea = `${primaryPoints} ${lastX},${baselineY} ${firstX},${baselineY}`;

  const hoveredData = hoverIndex !== null ? data[hoverIndex] : null;

  return (
    <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-4 font-sans select-none shadow-sm">
      {/* Header & Metric Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b border-[#282e3e] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#ffffff] tracking-wide flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#f39200]" />
            {title}
          </h3>
          <p className="text-[11px] font-sans text-[#8f9cae] mt-0.5">
            Real-time Equihash 144_5 / 200_9 stream • Tiwaripur Prayagraj node
          </p>
        </div>

        {/* Tab toggles */}
        <div className="flex items-center gap-1 bg-[#11141a] border border-[#282e3e] p-1 rounded-md">
          <button
            onClick={() => setActiveMetric('hashrate')}
            className={`px-3 py-1 text-xs font-sans font-medium rounded transition-all ${
              activeMetric === 'hashrate'
                ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                : 'text-[#8f9cae] hover:text-[#ffffff]'
            }`}
          >
            Speed / Hashrate
          </button>
          <button
            onClick={() => setActiveMetric('temperature')}
            className={`px-3 py-1 text-xs font-sans font-medium rounded transition-all ${
              activeMetric === 'temperature'
                ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                : 'text-[#8f9cae] hover:text-[#ffffff]'
            }`}
          >
            Temperature
          </button>
          <button
            onClick={() => setActiveMetric('power')}
            className={`px-3 py-1 text-xs font-sans font-medium rounded transition-all ${
              activeMetric === 'power'
                ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                : 'text-[#8f9cae] hover:text-[#ffffff]'
            }`}
          >
            Power (W)
          </button>
          <button
            onClick={() => setActiveMetric('shares')}
            className={`px-3 py-1 text-xs font-sans font-medium rounded transition-all ${
              activeMetric === 'shares'
                ? 'bg-[#f39200] text-[#11141a] font-bold shadow-xs'
                : 'text-[#8f9cae] hover:text-[#ffffff]'
            }`}
          >
            Share Ratio
          </button>
        </div>
      </div>

      {/* Legend & Hover Display */}
      <div className="flex items-center justify-between text-xs font-sans mb-2 px-1">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span className="text-[#8f9cae]">{primaryLabel}:</span>
            <span className="text-[#ffffff] font-bold font-mono">
              {hoverIndex !== null ? primaryValues[hoverIndex] : primaryValues[primaryValues.length - 1]} {unit}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: secondaryColor }} />
            <span className="text-[#8f9cae]">{secondaryLabel}:</span>
            <span className="text-[#8f9cae] font-mono">
              {hoverIndex !== null ? secondaryValues[hoverIndex] : secondaryValues[secondaryValues.length - 1]} {unit}
            </span>
          </div>
        </div>

        {hoveredData && (
          <div className="text-[11px] text-[#f39200] font-mono">
            Time: <span className="text-white font-semibold">{hoveredData.time} IST</span>
          </div>
        )}
      </div>

      {/* Chart Canvas */}
      <div className="relative w-full overflow-hidden bg-[#11141a] border border-[#282e3e] rounded-md">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 md:h-56"
          preserveAspectRatio="none"
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id="nhAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryColor} stopOpacity="0.25" />
              <stop offset="100%" stopColor={primaryColor} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
            const y = padTop + chartH * ratio;
            const val = (maxVal - ratio * range).toFixed(0);
            return (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#212635"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#5d6675"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* X axis labels */}
          {data.map((d, i) => {
            if (i % 2 !== 0 && i !== data.length - 1) return null;
            const x = getX(i);
            return (
              <g key={i}>
                <line
                  x1={x}
                  y1={padTop + chartH}
                  x2={x}
                  y2={padTop + chartH + 4}
                  stroke="#282e3e"
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill="#5d6675"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {d.time}
                </text>
              </g>
            );
          })}

          {/* Area fill */}
          <polygon points={primaryArea} fill="url(#nhAreaGradient)" />

          {/* Secondary reference line */}
          <polyline
            points={secondaryPoints}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.8"
          />

          {/* Primary actual line */}
          <polyline
            points={primaryPoints}
            fill="none"
            stroke={primaryColor}
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Hover interactive bars */}
          {data.map((_, i) => {
            const x = getX(i);
            const colWidth = chartW / (data.length - 1);
            return (
              <rect
                key={i}
                x={x - colWidth / 2}
                y={padTop}
                width={colWidth}
                height={chartH}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(i)}
                className="cursor-crosshair"
              />
            );
          })}

          {/* Hover indicator line & dot */}
          {hoverIndex !== null && (
            <g>
              <line
                x1={getX(hoverIndex)}
                y1={padTop}
                x2={getX(hoverIndex)}
                y2={padTop + chartH}
                stroke="#f39200"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={getX(hoverIndex)}
                cy={getY(primaryValues[hoverIndex])}
                r="4.5"
                fill="#f39200"
                stroke="#11141a"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
