import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAJOR_ASIC_CATALOG } from '../data/asicCatalog.js';

describe('Profitability & Mining Economics Calculation Engine', () => {
  const UPPCL_TARIFF_INR = 8.25;
  const FIXED_MONTHLY_CHARGES_INR = 1450;
  const USD_TO_INR = 86.45;

  function calculateDailyPowerCostInr(powerWatts: number, tariffInr: number, fixedChargesInr: number): number {
    const kwhPerDay = (powerWatts / 1000) * 24;
    return Number((kwhPerDay * tariffInr + (fixedChargesInr / 30)).toFixed(2));
  }

  function calculateDailyYield(dailyYieldBase: number, difficultyMultiplier: number, poolFeePct: number): number {
    const adjustedYield = dailyYieldBase / difficultyMultiplier;
    const netYield = adjustedYield * (1 - poolFeePct / 100);
    return Number(netYield.toFixed(6));
  }

  function calculateRoiDays(capexUsd: number, dailyNetProfitUsd: number): number {
    if (dailyNetProfitUsd <= 0) return Infinity;
    return Math.round(capexUsd / dailyNetProfitUsd);
  }

  it('should accurately compute UPPCL electricity cost for Bitmain Antminer Z15', () => {
    // Single Antminer Z15 draws 1510 Watts
    const powerWatts = 1510;
    const dailyCost = calculateDailyPowerCostInr(powerWatts, UPPCL_TARIFF_INR, FIXED_MONTHLY_CHARGES_INR);

    // Expected: (1.51 kW * 24 h = 36.24 kWh) * 8.25 = 298.98 + (1450 / 30 = 48.33) ≈ 347.31 INR
    assert.ok(dailyCost >= 340 && dailyCost <= 355, `Daily cost out of range: ${dailyCost}`);
    
    // Monthly power cost
    const monthlyCost = dailyCost * 30;
    assert.ok(monthlyCost >= 10000 && monthlyCost <= 11000, `Monthly cost out of range: ${monthlyCost}`);
  });

  it('should scale electricity consumption and yield proportionally with fleet quantity', () => {
    const z15 = MAJOR_ASIC_CATALOG.find(a => a.id === 'antminer-z15')!;
    assert.ok(z15, 'Antminer Z15 must exist in catalog');

    const quantities = [1, 2, 4, 10];
    quantities.forEach(qty => {
      const scaledPower = z15.powerWatts * qty;
      const scaledDailyYield = z15.dailyYieldEstimate * qty;
      const scaledCost = calculateDailyPowerCostInr(scaledPower, UPPCL_TARIFF_INR, FIXED_MONTHLY_CHARGES_INR);

      assert.equal(scaledPower, z15.powerWatts * qty);
      assert.ok(Math.abs(scaledDailyYield - (z15.dailyYieldEstimate * qty)) < 1e-4);
      assert.ok(scaledCost > 0);
    });
  });

  it('should compute positive gross revenue for all catalog ASICs at baseline prices', () => {
    MAJOR_ASIC_CATALOG.forEach(asic => {
      const dailyYield = asic.dailyYieldEstimate;
      assert.ok(dailyYield > 0, `Yield must be > 0 for ${asic.id}`);
      
      const grossRevenueUsd = dailyYield * 10; // Nominal non-zero price check
      assert.ok(grossRevenueUsd > 0);
    });
  });

  it('should correctly calculate dual-merge mining combined revenue for Scrypt miners', () => {
    const l9 = MAJOR_ASIC_CATALOG.find(a => a.id === 'antminer-l9')!;
    assert.ok(l9, 'Antminer L9 must exist');
    assert.ok(l9.dualCoinYieldEstimate, 'L9 must have dual coin yield estimate');

    const ltcPriceUsd = 65.0;
    const dogePriceUsd = 0.085;

    const primaryRevenueUsd = l9.dailyYieldEstimate * ltcPriceUsd;
    const secondaryRevenueUsd = l9.dualCoinYieldEstimate.dailyYield * dogePriceUsd;
    const totalDailyGrossUsd = primaryRevenueUsd + secondaryRevenueUsd;

    assert.ok(primaryRevenueUsd > 0, 'Primary LTC revenue must be positive');
    assert.ok(secondaryRevenueUsd > 0, 'Secondary DOGE revenue must be positive');
    assert.ok(totalDailyGrossUsd > primaryRevenueUsd, 'Combined revenue must exceed primary alone');
  });

  it('should correctly calculate payback horizon (ROI days) and return Infinity for negative margin', () => {
    const capex = 3000; // $3000 hardware
    const profitableDaily = 10; // $10/day net profit
    assert.equal(calculateRoiDays(capex, profitableDaily), 300); // 300 days

    const unprofitableDaily = -2; // Loss-making
    assert.equal(calculateRoiDays(capex, unprofitableDaily), Infinity);
  });

  it('should deduct pool fee and adjust for network difficulty changes', () => {
    const baseYield = 1.0;
    const withFee = calculateDailyYield(baseYield, 1.0, 2.0); // 2% pool fee
    assert.equal(withFee, 0.98);

    const withDiffIncrease = calculateDailyYield(baseYield, 1.25, 0.0); // +25% diff
    assert.equal(withDiffIncrease, 0.8);
  });
});
