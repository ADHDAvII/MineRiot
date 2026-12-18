import type { ElectricityConfig } from '../types/mineriot';

export const MONTHLY_PROJECTION_DAYS = 30.5;
export const FACILITY_OVERHEAD_WATTS = 180;

export type ElectricityCostConfig = Pick<
  ElectricityConfig,
  'tariffPerKwhInr' | 'fixedMonthlyChargesInr' | 'dutyTaxPct'
>;

const nonNegativeFinite = (value: number): number =>
  Number.isFinite(value) && value >= 0 ? value : 0;

const roundCurrency = (amount: number): number =>
  Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;

const getVariableRateInr = (config: ElectricityCostConfig): number => {
  const tariff = nonNegativeFinite(config.tariffPerKwhInr);
  const dutyTaxPct = nonNegativeFinite(config.dutyTaxPct);
  return tariff * (1 + dutyTaxPct / 100);
};

export const calculateFleetPowerWatts = (
  minerPowerWatts: readonly number[],
): number =>
  minerPowerWatts.reduce(
    (total, powerWatts) => total + nonNegativeFinite(powerWatts),
    FACILITY_OVERHEAD_WATTS,
  );

export const calculateDailyElectricityCostInr = (
  powerWatts: number,
  config: ElectricityCostConfig,
): number => {
  const dailyKwh = (nonNegativeFinite(powerWatts) / 1000) * 24;
  const fixedDailyCharge = nonNegativeFinite(config.fixedMonthlyChargesInr) / MONTHLY_PROJECTION_DAYS;

  return roundCurrency(dailyKwh * getVariableRateInr(config) + fixedDailyCharge);
};

export const calculateMonthlyElectricityCostInr = (
  powerWatts: number,
  config: ElectricityCostConfig,
): number => {
  const monthlyKwh =
    (nonNegativeFinite(powerWatts) / 1000) * 24 * MONTHLY_PROJECTION_DAYS;

  return roundCurrency(
    monthlyKwh * getVariableRateInr(config) +
      nonNegativeFinite(config.fixedMonthlyChargesInr),
  );
};
