import React from 'react';
import { Activity } from 'lucide-react';
import { useMining } from '../../context/MiningContext';

const WIDTH = 900;
const HEIGHT = 210;
const PAD_X = 38;
const PAD_Y = 24;

function linePath(values: number[], min: number, max: number): string {
  const plotWidth = WIDTH - PAD_X * 2;
  const plotHeight = HEIGHT - PAD_Y * 2;
  const range = Math.max(1, max - min);
  return values.map((value, index) => {
    const x = PAD_X + (values.length < 2 ? plotWidth : index / (values.length - 1) * plotWidth);
    const y = HEIGHT - PAD_Y - ((value - min) / range) * plotHeight;
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function domain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 1];
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const spread = Math.max(1, maximum - minimum);
  return [minimum - spread * 0.1, maximum + spread * 0.1];
}

export const TelemetryChart: React.FC = () => {
  const { samples } = useMining();
  const hashrates = samples.map(sample => sample.hashrateKSol);
  const powers = samples.map(sample => sample.powerWatts);
  const [hashMin, hashMax] = domain(hashrates);
  const [powerMin, powerMax] = domain(powers);

  return (
    <section className="noc-panel" aria-labelledby="telemetry-chart-title">
      <div className="noc-panel-heading">
        <div>
          <div className="noc-kicker">ROLLING TELEMETRY / LAST 60 SAMPLES</div>
          <h2 id="telemetry-chart-title"><Activity size={15} /> Fleet hashrate &amp; load</h2>
        </div>
        <div className="noc-chart-legend">
          <span><i className="legend-hash" /> HASHRATE · kSol/s</span>
          <span><i className="legend-power" /> POWER · W</span>
          <span className="noc-muted">{samples.length}/60 samples</span>
        </div>
      </div>
      <div className="noc-chart-wrap">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Rolling simulated telemetry chart, ${samples.length} samples`}
          className="noc-chart"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="hash-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity=".22" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3].map(row => {
            const y = PAD_Y + row * (HEIGHT - PAD_Y * 2) / 3;
            return <line key={row} x1={PAD_X} x2={WIDTH - PAD_X} y1={y} y2={y} className="noc-chart-grid" />;
          })}
          {samples.length > 1 && (
            <>
              <path
                d={`${linePath(hashrates, hashMin, hashMax)} L${WIDTH - PAD_X},${HEIGHT - PAD_Y} L${PAD_X},${HEIGHT - PAD_Y} Z`}
                fill="url(#hash-fill)"
              />
              <path d={linePath(hashrates, hashMin, hashMax)} className="noc-chart-hash" />
              <path d={linePath(powers, powerMin, powerMax)} className="noc-chart-power" />
            </>
          )}
          {samples.length === 1 && (
            <circle cx={PAD_X} cy={HEIGHT / 2} r="3" fill="#10b981" />
          )}
          <text x={PAD_X} y={HEIGHT - 4} className="noc-chart-axis">−60s</text>
          <text x={WIDTH - PAD_X} y={HEIGHT - 4} textAnchor="end" className="noc-chart-axis">NOW</text>
          {samples.length === 0 && (
            <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" className="noc-chart-axis">
              WAITING FOR LIVE SAMPLES
            </text>
          )}
        </svg>
      </div>
      <div className="noc-chart-foot">
        <span>Independent vertical scales · polling live telemetry</span>
        {samples.length > 0 && (
          <span>
            {new Date(samples[samples.length - 1].timestamp).toLocaleTimeString('en-IN')}
          </span>
        )}
      </div>
    </section>
  );
};
