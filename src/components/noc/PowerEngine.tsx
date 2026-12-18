import React, { useEffect, useMemo, useState } from 'react';
import { Gauge, IndianRupee, SlidersHorizontal, Zap } from 'lucide-react';
import { useMineriot } from '../../context/MineriotContext';
import { calculateDailyElectricityCostInr, calculateMonthlyElectricityCostInr } from '../../services/electricityCosts';

const BASELINE_DIFFICULTY = 131072;
const INVERTER_CAPACITY_WATTS = 5000;
const DEFAULT_HARDWARE_CAPEX_INR = 600000;

const inr = (value: number): string =>
  Number.isFinite(value)
    ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)
    : '0.00';

export const PowerEngine: React.FC = () => {
  const {
    totalHashrateKSol,
    totalPowerWatts,
    electricityConfig,
    currentZecPriceUsd,
    usdToInrRate,
  } = useMineriot();
  const [zecUsd, setZecUsd] = useState(currentZecPriceUsd);
  const [exchangeRate, setExchangeRate] = useState(usdToInrRate);
  const [priceEdited, setPriceEdited] = useState(false);

  useEffect(() => {
    if (!priceEdited) {
      setZecUsd(currentZecPriceUsd);
      setExchangeRate(usdToInrRate);
    }
  }, [currentZecPriceUsd, usdToInrRate, priceEdited]);
  const [difficulty, setDifficulty] = useState(BASELINE_DIFFICULTY);
  const [tariffAdjustmentPct, setTariffAdjustmentPct] = useState(0);
  const [hardwareCapexInr, setHardwareCapexInr] = useState(DEFAULT_HARDWARE_CAPEX_INR);

  const tariffConfig = useMemo(() => ({
    ...electricityConfig,
    tariffPerKwhInr: Math.max(0, electricityConfig.tariffPerKwhInr * (1 + tariffAdjustmentPct / 100)),
  }), [electricityConfig, tariffAdjustmentPct]);
  const dailyKwh = totalPowerWatts / 1000 * 24;
  const baseEnergyCost = dailyKwh * tariffConfig.tariffPerKwhInr;
  const dutyCost = baseEnergyCost * Math.max(0, electricityConfig.dutyTaxPct) / 100;
  const fixedDailyCost = Math.max(0, electricityConfig.fixedMonthlyChargesInr) / 30.5;
  const dailyCost = calculateDailyElectricityCostInr(totalPowerWatts, tariffConfig);
  const monthlyCost = calculateMonthlyElectricityCostInr(totalPowerWatts, tariffConfig);
  const hourlyRunningCost = dailyCost / 24;
  const costPerKSolPerDay = totalHashrateKSol > 0 ? dailyCost / totalHashrateKSol : null;
  const tariffConfigured = electricityConfig.provider !== 'Not configured';
  const dailyYield = difficulty > 0
    ? Math.max(0, totalHashrateKSol / 1000 * 0.355 * BASELINE_DIFFICULTY / difficulty)
    : 0;
  const grossRevenue = dailyYield * Math.max(0, zecUsd) * Math.max(0, exchangeRate);
  const netMargin = grossRevenue - dailyCost;
  const paybackDays = tariffConfigured && hardwareCapexInr > 0 && netMargin > 0 ? hardwareCapexInr / netMargin : null;
  const loadPct = Math.min(100, Math.max(0, totalPowerWatts / INVERTER_CAPACITY_WATTS * 100));

  return (
    <section className="noc-panel" aria-labelledby="power-engine-title">
      <div className="noc-panel-heading">
        <div>
          <div className="noc-kicker">UPPCL · COMMERCIAL TARIFF MODEL</div>
          <h2 id="power-engine-title"><Zap size={15} /> Power &amp; cost engine</h2>
        </div>
        <span className="noc-outline-tag">5 kVA INVERTER ASSUMPTION</span>
      </div>

      <div className="noc-power-summary">
        <div className="noc-load-meter">
          <div className="noc-load-title">
            <span><Gauge size={14} /> ACTIVE FACILITY LOAD</span>
            <strong>{(totalPowerWatts / 1000).toFixed(2)} <small>kW</small></strong>
          </div>
          <div
            className="noc-load-track"
            role="progressbar"
            aria-label="Facility load against inverter capacity"
            aria-valuenow={Math.round(loadPct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${loadPct}%` }} />
          </div>
          <div className="noc-load-caption">
            <span>{loadPct.toFixed(1)}% of assumed 5 kVA capacity</span>
            <span>{totalPowerWatts.toLocaleString('en-IN')} / {INVERTER_CAPACITY_WATTS.toLocaleString('en-IN')} W</span>
          </div>
        </div>
        <div className="noc-cost-tile">
          <span className="noc-label">PROJECTED DAILY COST</span>
          <strong>{tariffConfigured && <IndianRupee size={16} />}{tariffConfigured ? inr(dailyCost) : 'NOT CONFIGURED'}</strong>
          <span>{tariffConfigured ? `₹${inr(hourlyRunningCost)} / running hour` : 'Configure a tariff for cost projections'}</span>
          <span>{tariffConfigured ? `₹${inr(monthlyCost)} / 30.5-day month` : 'No monthly projection'}</span>
          <span>
            {tariffConfigured && costPerKSolPerDay !== null
              ? `₹${inr(costPerKSolPerDay)} / kSol/s / day`
              : 'Cost per hashrate unavailable'}
          </span>
        </div>
      </div>

      <div className="noc-cost-breakdown" aria-label="Daily electricity cost breakdown">
        <div><span>ENERGY · {dailyKwh.toFixed(2)} kWh</span><strong>{tariffConfigured ? `₹${inr(baseEnergyCost)}` : '—'}</strong></div>
        <div><span>DUTY · {electricityConfig.dutyTaxPct}% configured</span><strong>{tariffConfigured ? `₹${inr(dutyCost)}` : '—'}</strong></div>
        <div><span>FIXED DEMAND · MONTHLY</span><strong>{tariffConfigured ? `₹${inr(fixedDailyCost)}` : '—'}</strong></div>
        <div className="noc-breakdown-total"><span>EFFECTIVE DAILY TOTAL</span><strong>{tariffConfigured ? `₹${inr(dailyCost)}` : '—'}</strong></div>
      </div>
      {!tariffConfigured && (
        <p className="noc-inline-warning" role="status">
          Tariff configuration is unavailable for this account; projections are not decision-ready.
        </p>
      )}

      <details className="noc-details">
        <summary><SlidersHorizontal size={14} /> Breakeven sensitivity · editable assumptions</summary>
        <div className="noc-sensitivity-inputs">
          <label>ZEC / USD
            <input type="number" min="0" step="0.01" value={zecUsd} onChange={event => { setPriceEdited(true); setZecUsd(Math.max(0, Number(event.target.value) || 0)); }} />
          </label>
          <label>USD / INR
            <input type="number" min="0" step="0.01" value={exchangeRate} onChange={event => { setPriceEdited(true); setExchangeRate(Math.max(0, Number(event.target.value) || 0)); }} />
          </label>
          <label>Network difficulty
            <input type="number" min="1" step="1" value={difficulty} onChange={event => setDifficulty(Math.max(0, Number(event.target.value) || 0))} />
          </label>
          <label>Hardware CAPEX · ₹
            <input type="number" min="0" step="1000" value={hardwareCapexInr} onChange={event => setHardwareCapexInr(Math.max(0, Number(event.target.value) || 0))} />
          </label>
          <label className="noc-range-label">
            Tariff adjustment <b>{tariffAdjustmentPct > 0 ? '+' : ''}{tariffAdjustmentPct}%</b>
            <input type="range" min="-25" max="50" step="1" value={tariffAdjustmentPct} onChange={event => setTariffAdjustmentPct(Number(event.target.value))} />
          </label>
        </div>
        <div className="noc-breakeven-grid">
          <div><span>EST. DAILY YIELD</span><strong>{dailyYield.toFixed(6)} ZEC</strong></div>
          <div><span>GROSS REVENUE · EST.</span><strong>₹{inr(grossRevenue)}</strong></div>
          <div><span>NET MARGIN · EST.</span><strong className={netMargin >= 0 ? 'noc-green' : 'noc-red'}>{tariffConfigured ? `₹${inr(netMargin)}` : 'CONFIG REQUIRED'}</strong></div>
          <div><span>CAPEX PAYBACK · EST.</span><strong>{!tariffConfigured ? 'CONFIG REQUIRED' : paybackDays ? `${Math.ceil(paybackDays).toLocaleString('en-IN')} days` : 'NO BREAKEVEN'}</strong></div>
        </div>
        <p className="noc-footnote">
          Planning model only. Yield uses a fixed benchmark scaled by hashrate and difficulty, not a pool quote or verified network estimate.
          CAPEX defaults to ₹6,00,000 for the fleet and is an editable assumption. Spot price references are not guaranteed.
        </p>
      </details>
    </section>
  );
};
