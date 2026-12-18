import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDailyElectricityCostInr,
  calculateFleetPowerWatts,
  calculateMonthlyElectricityCostInr,
  FACILITY_OVERHEAD_WATTS,
  MONTHLY_PROJECTION_DAYS,
  type ElectricityCostConfig,
} from '../services/electricityCosts.js';

describe('shared electricity cost calculations', () => {
  const config: ElectricityCostConfig = {
    tariffPerKwhInr: 8.25,
    fixedMonthlyChargesInr: 1450,
    dutyTaxPct: 5,
  };

  it('calculates daily cost for one miner with duty and prorated fixed charges', () => {
    // 36.24 kWh × ₹8.25 × 1.05 + ₹1,450 / 30.5
    assert.equal(calculateDailyElectricityCostInr(1510, config), 361.47);
  });

  it('calculates daily cost for two miners and applies duty to variable charges', () => {
    // 72.36 kWh × ₹8.25 × 1.05 + ₹1,450 / 30.5
    assert.equal(calculateDailyElectricityCostInr(3015, config), 674.36);
  });

  it('includes the 180 W facility overhead in fleet-wide power estimates', () => {
    assert.equal(FACILITY_OVERHEAD_WATTS, 180);
    assert.equal(calculateFleetPowerWatts([1510]), 1690);
    assert.equal(calculateFleetPowerWatts([1510, 1505]), 3195);
    assert.equal(
      calculateDailyElectricityCostInr(calculateFleetPowerWatts([1510, 1505]), config),
      711.78,
    );
  });

  it('projects monthly consumption and fixed charges over 30.5 days', () => {
    const powerWatts = 1510;
    const expected = Number(
      (((powerWatts / 1000) * 24 * 30.5 * 8.25 * 1.05) + 1450).toFixed(2),
    );

    assert.equal(MONTHLY_PROJECTION_DAYS, 30.5);
    assert.equal(calculateMonthlyElectricityCostInr(powerWatts, config), expected);
  });

  it('returns only fixed charges for zero power and safely handles invalid inputs', () => {
    assert.equal(calculateDailyElectricityCostInr(0, config), 47.54);
    assert.equal(calculateMonthlyElectricityCostInr(0, config), 1450);
    assert.equal(calculateDailyElectricityCostInr(-100, config), 47.54);
    assert.equal(
      calculateDailyElectricityCostInr(Number.NaN, {
        tariffPerKwhInr: Number.NaN,
        fixedMonthlyChargesInr: Number.POSITIVE_INFINITY,
        dutyTaxPct: -5,
      }),
      0,
    );
    assert.equal(calculateFleetPowerWatts([1510, Number.NaN, -10]), 1690);
  });
});
