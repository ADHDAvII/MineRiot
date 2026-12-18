import React, { useState, useMemo, useEffect } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { 
  Calculator, 
  TrendingUp, 
  Sliders, 
  RotateCcw, 
  DollarSign, 
  ShieldAlert, 
  Cpu, 
  Zap, 
  Check, 
  ArrowRight,
  Sparkles,
  Server,
  Layers,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  BarChart2,
  Clock,
  ArrowUpDown,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { MAJOR_ASIC_CATALOG, MAJOR_COINS, MajorCoinInfo } from '../../data/asicCatalog';
import { AsicModel } from '../../types/mineriot';
import {
  calculateFleetPowerWatts,
  calculateDailyElectricityCostInr,
  calculateMonthlyElectricityCostInr,
  MONTHLY_PROJECTION_DAYS,
} from '../../services/electricityCosts';

type ViewMode = 'CALCULATOR' | 'CATALOG' | 'CUSTOM_RIG';

export const ProfitabilityView: React.FC = () => {
  const { 
    totalHashrateKSol, 
    totalPowerWatts, 
    electricityConfig,
    cryptoPrices,
    usdToInrRate,
    refreshCryptoPrices,
    isPricesLoading,
    lastPriceFetchTime
  } = useMineriot();

  // Active view tab
  const [viewMode, setViewMode] = useState<ViewMode>('CALCULATOR');

  // Selected ASIC for Calculator
  const [selectedAsicId, setSelectedAsicId] = useState<string>('antminer-z15-pro');
  const [hardwareQuantity, setHardwareQuantity] = useState<number>(2); // Default to current fleet (2x Z15 Pro)

  // Modeler parameters
  const [powerCostInr, setPowerCostInr] = useState<number>(electricityConfig.tariffPerKwhInr);
  const [poolFeePct, setPoolFeePct] = useState<number>(1.0);
  const [difficultyMultiplier, setDifficultyMultiplier] = useState<number>(1.0);
  const [customPriceOverride, setCustomPriceOverride] = useState<number | null>(null);

  // Catalog filters & search
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [selectedCoinFilter, setSelectedCoinFilter] = useState<string>('ALL');
  const [selectedManufacturerFilter, setSelectedManufacturerFilter] = useState<string>('ALL');
  const [catalogSortBy, setCatalogSortBy] = useState<'PROFIT_DESC' | 'MONTHLY_DESC' | 'ROI_ASC' | 'HASHRATE_DESC' | 'POWER_ASC'>('PROFIT_DESC');

  // Custom Rig Modeler state
  const [customCoinId, setCustomCoinId] = useState<string>('bitcoin');
  const [customHashrate, setCustomHashrate] = useState<number>(200);
  const [customHashrateUnit, setCustomHashrateUnit] = useState<string>('TH/s');
  const [customPowerWatts, setCustomPowerWatts] = useState<number>(3300);
  const [customHardwareCostUsd, setCustomHardwareCostUsd] = useState<number>(3500);
  const isTariffConfigured =
    electricityConfig.provider !== 'Not configured' &&
    Boolean(electricityConfig.facilityLocation.trim());

  useEffect(() => {
    setPowerCostInr(electricityConfig.tariffPerKwhInr);
  }, [electricityConfig.tariffPerKwhInr]);

  // Active selected ASIC
  const selectedAsic = useMemo(() => {
    return MAJOR_ASIC_CATALOG.find(a => a.id === selectedAsicId) || MAJOR_ASIC_CATALOG[0];
  }, [selectedAsicId]);

  const spotCoinPriceUsd = useMemo(() => {
    const coinId = selectedAsic.coinId;
    const priceData = cryptoPrices[coinId];
    if (priceData) return priceData.priceUsd;
    const fallbackCoin = MAJOR_COINS.find(c => c.id === coinId);
    return fallbackCoin?.defaultPriceUsd || 100;
  }, [selectedAsic, cryptoPrices]);

  // Current live spot price of selected ASIC's coin (with optional sensitivity override)
  const activeCoinLivePrice = useMemo(() => {
    const coinId = selectedAsic.coinId;
    const priceData = cryptoPrices[coinId];
    if (priceData) {
      return {
        usd: customPriceOverride !== null ? customPriceOverride : priceData.priceUsd,
        inr: customPriceOverride !== null ? (customPriceOverride * usdToInrRate) : priceData.priceInr,
        change24h: priceData.change24h,
        symbol: priceData.symbol
      };
    }
    const fallbackCoin = MAJOR_COINS.find(c => c.id === coinId);
    return {
      usd: customPriceOverride !== null ? customPriceOverride : (fallbackCoin?.defaultPriceUsd || 100),
      inr: customPriceOverride !== null ? (customPriceOverride * usdToInrRate) : (fallbackCoin?.defaultPriceInr || 8600),
      change24h: 0,
      symbol: selectedAsic.coinSymbol
    };
  }, [selectedAsic, cryptoPrices, customPriceOverride, usdToInrRate]);

  // Secondary coin price for merged mining (e.g. DOGE for Scrypt)
  const secondaryCoinLivePrice = useMemo(() => {
    if (!selectedAsic.dualCoinYieldEstimate) return null;
    const dualId = selectedAsic.dualCoinYieldEstimate.coinId;
    const priceData = cryptoPrices[dualId];
    const fallbackCoin = MAJOR_COINS.find(c => c.id === dualId);
    return {
      usd: priceData ? priceData.priceUsd : (fallbackCoin?.defaultPriceUsd || 0.086),
      inr: priceData ? priceData.priceInr : (fallbackCoin?.defaultPriceInr || 8.38),
      symbol: selectedAsic.dualCoinYieldEstimate.coinSymbol,
      dailyYield: selectedAsic.dualCoinYieldEstimate.dailyYield
    };
  }, [selectedAsic, cryptoPrices]);

  // Real-time calculation for Calculator View
  const calculatorResults = useMemo(() => {
    const totalWatts = calculateFleetPowerWatts([selectedAsic.powerWatts * hardwareQuantity]);
    const dailyKwh = (totalWatts / 1000) * 24;
    const modeledTariffConfig = { ...electricityConfig, tariffPerKwhInr: powerCostInr };
    const dailyPowerCostInr = calculateDailyElectricityCostInr(totalWatts, modeledTariffConfig);
    const monthlyPowerCostInr = calculateMonthlyElectricityCostInr(totalWatts, modeledTariffConfig);
    const dailyPowerCostUsd = dailyPowerCostInr / usdToInrRate;

    // Primary Coin Yield (adjusted by difficulty and pool fee)
    const baseDailyYield = selectedAsic.dailyYieldEstimate * hardwareQuantity;
    const netDailyCoinYield = (baseDailyYield / difficultyMultiplier) * (1 - poolFeePct / 100);
    const dailyPrimaryRevenueInr = netDailyCoinYield * activeCoinLivePrice.inr;
    const dailyPrimaryRevenueUsd = netDailyCoinYield * activeCoinLivePrice.usd;

    // Dual/Merged Coin Yield (if applicable)
    let dailySecondaryRevenueInr = 0;
    let dailySecondaryRevenueUsd = 0;
    let netDailySecondaryYield = 0;
    if (secondaryCoinLivePrice && selectedAsic.dualCoinYieldEstimate) {
      netDailySecondaryYield = (selectedAsic.dualCoinYieldEstimate.dailyYield * hardwareQuantity / difficultyMultiplier) * (1 - poolFeePct / 100);
      dailySecondaryRevenueInr = netDailySecondaryYield * secondaryCoinLivePrice.inr;
      dailySecondaryRevenueUsd = netDailySecondaryYield * secondaryCoinLivePrice.usd;
    }

    const totalDailyRevenueInr = dailyPrimaryRevenueInr + dailySecondaryRevenueInr;
    const totalDailyRevenueUsd = dailyPrimaryRevenueUsd + dailySecondaryRevenueUsd;

    const dailyNetProfitInr = totalDailyRevenueInr - dailyPowerCostInr;
    const dailyNetProfitUsd = totalDailyRevenueUsd - dailyPowerCostUsd;

    const totalHardwareCostInr = selectedAsic.retailPriceInr * hardwareQuantity;
    const totalHardwareCostUsd = selectedAsic.retailPriceUsd * hardwareQuantity;

    const breakEvenDays = dailyNetProfitInr > 0 ? Math.ceil(totalHardwareCostInr / dailyNetProfitInr) : null;
    const profitMarginPct = totalDailyRevenueInr > 0 ? (dailyNetProfitInr / totalDailyRevenueInr) * 100 : 0;

    return {
      totalWatts,
      dailyKwh,
      netDailyCoinYield,
      netDailySecondaryYield,
      dailyPowerCostInr,
      dailyPowerCostUsd,
      monthlyPowerCostInr,
      totalDailyRevenueInr,
      totalDailyRevenueUsd,
      dailyNetProfitInr,
      dailyNetProfitUsd,
      weeklyNetProfitInr: dailyNetProfitInr * 7,
      weeklyNetProfitUsd: dailyNetProfitUsd * 7,
      monthlyNetProfitInr: totalDailyRevenueInr * MONTHLY_PROJECTION_DAYS - monthlyPowerCostInr,
      monthlyNetProfitUsd: totalDailyRevenueUsd * MONTHLY_PROJECTION_DAYS - (monthlyPowerCostInr / usdToInrRate),
      annualNetProfitInr: dailyNetProfitInr * 365,
      annualNetProfitUsd: dailyNetProfitUsd * 365,
      totalHardwareCostInr,
      totalHardwareCostUsd,
      breakEvenDays,
      profitMarginPct
    };
  }, [
    selectedAsic,
    hardwareQuantity,
    powerCostInr,
    electricityConfig,
    usdToInrRate,
    difficultyMultiplier,
    poolFeePct,
    activeCoinLivePrice, 
    secondaryCoinLivePrice
  ]);

  // Compute profitability for each ASIC in the Catalog based on current live prices and electricity tariff
  const catalogWithProfits = useMemo(() => {
    return MAJOR_ASIC_CATALOG.map(asic => {
      const coinData = cryptoPrices[asic.coinId];
      const fallbackCoin = MAJOR_COINS.find(c => c.id === asic.coinId);
      const coinUsd = coinData ? coinData.priceUsd : (fallbackCoin?.defaultPriceUsd || 100);
      const coinInr = coinData ? coinData.priceInr : (fallbackCoin?.defaultPriceInr || (coinUsd * usdToInrRate));

      const dailyCoin = asic.dailyYieldEstimate;
      let dailyGrossInr = dailyCoin * coinInr;
      let dailyGrossUsd = dailyCoin * coinUsd;

      // Add dual coin yield if available (e.g. DOGE)
      if (asic.dualCoinYieldEstimate) {
        const dualData = cryptoPrices[asic.dualCoinYieldEstimate.coinId];
        const dualUsd = dualData ? dualData.priceUsd : 0.086;
        const dualInr = dualData ? dualData.priceInr : (dualUsd * usdToInrRate);
        dailyGrossInr += asic.dualCoinYieldEstimate.dailyYield * dualInr;
        dailyGrossUsd += asic.dualCoinYieldEstimate.dailyYield * dualUsd;
      }

      const modeledTariffConfig = { ...electricityConfig, tariffPerKwhInr: powerCostInr };
      const dailyPowerInr = calculateDailyElectricityCostInr(asic.powerWatts, modeledTariffConfig);
      const monthlyPowerInr = calculateMonthlyElectricityCostInr(asic.powerWatts, modeledTariffConfig);
      const dailyPowerUsd = dailyPowerInr / usdToInrRate;

      const dailyProfitInr = dailyGrossInr - dailyPowerInr;
      const dailyProfitUsd = dailyGrossUsd - dailyPowerUsd;
      const monthlyProfitInr = dailyGrossInr * MONTHLY_PROJECTION_DAYS - monthlyPowerInr;
      const monthlyProfitUsd = dailyGrossUsd * MONTHLY_PROJECTION_DAYS - (monthlyPowerInr / usdToInrRate);

      const paybackDays = dailyProfitInr > 0 ? Math.ceil(asic.retailPriceInr / dailyProfitInr) : 9999;
      const profitMarginPct = dailyGrossInr > 0 ? (dailyProfitInr / dailyGrossInr) * 100 : 0;

      return {
        ...asic,
        dailyGrossInr,
        dailyGrossUsd,
        dailyPowerInr,
        dailyPowerUsd,
        dailyProfitInr,
        dailyProfitUsd,
        monthlyProfitInr,
        monthlyProfitUsd,
        paybackDays,
        profitMarginPct,
        coinSpotPriceUsd: coinUsd,
        coinSpotPriceInr: coinInr
      };
    });
  }, [cryptoPrices, powerCostInr, usdToInrRate, electricityConfig]);

  // Filter and sort catalog
  const filteredCatalog = useMemo(() => {
    return catalogWithProfits.filter(asic => {
      if (selectedCoinFilter !== 'ALL' && asic.coinSymbol !== selectedCoinFilter) {
        return false;
      }
      if (selectedManufacturerFilter !== 'ALL' && asic.manufacturer !== selectedManufacturerFilter) {
        return false;
      }
      if (catalogSearch.trim()) {
        const q = catalogSearch.toLowerCase();
        return (
          asic.name.toLowerCase().includes(q) ||
          asic.manufacturer.toLowerCase().includes(q) ||
          asic.algorithm.toLowerCase().includes(q) ||
          asic.coinSymbol.toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => {
      if (catalogSortBy === 'PROFIT_DESC') return b.dailyProfitInr - a.dailyProfitInr;
      if (catalogSortBy === 'MONTHLY_DESC') return b.monthlyProfitInr - a.monthlyProfitInr;
      if (catalogSortBy === 'ROI_ASC') return a.paybackDays - b.paybackDays;
      if (catalogSortBy === 'HASHRATE_DESC') return b.hashrate - a.hashrate;
      if (catalogSortBy === 'POWER_ASC') return a.powerWatts - b.powerWatts;
      return 0;
    });
  }, [catalogWithProfits, selectedCoinFilter, selectedManufacturerFilter, catalogSearch, catalogSortBy]);

  const handleSelectAsicForCalc = (asicId: string, quantity = 1) => {
    setSelectedAsicId(asicId);
    setHardwareQuantity(quantity);
    setCustomPriceOverride(null);
    setViewMode('CALCULATOR');
  };

  const handleResetDefaults = () => {
    setSelectedAsicId('antminer-z15');
    setHardwareQuantity(2);
    setPowerCostInr(electricityConfig.tariffPerKwhInr);
    setPoolFeePct(1.0);
    setDifficultyMultiplier(1.0);
    setCustomPriceOverride(null);
  };

  return (
    <div className="space-y-4 font-sans select-none">
      {/* Top Banner & Mode Navigation */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#282e3e] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#f39200]/15 border border-[#f39200]/30 text-[#f39200] flex items-center justify-center">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">
                  Real-Time Mining Profitability & ASIC Intelligence
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded bg-[#00c087]/20 border border-[#00c087]/30 text-[#00c087] font-bold font-mono">
                  LIVE SPOT FEED
                </span>
              </div>
              <p className="text-xs text-[#8f9cae] mt-0.5">
                Real-time multi-coin earnings calculator with major ASIC catalog, UPPCL Prayagraj tariff modeling & payback horizon
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => refreshCryptoPrices()}
              disabled={isPricesLoading}
              className="px-3 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs text-[#8f9cae] hover:text-white rounded-md transition-colors flex items-center gap-1.5"
              title="Refresh live market prices"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isPricesLoading ? 'animate-spin text-[#f39200]' : ''}`} />
              <span className="font-mono text-[11px]">Sync Prices</span>
            </button>

            <button
              onClick={handleResetDefaults}
              className="px-3.5 py-1.5 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center bg-[#11141a] border border-[#282e3e] rounded-lg p-1 text-xs">
            <button
              onClick={() => setViewMode('CALCULATOR')}
              className={`px-4 py-2 rounded-md font-semibold transition-all flex items-center gap-2 ${
                viewMode === 'CALCULATOR'
                  ? 'bg-[#f39200] text-[#11141a] shadow-sm font-bold'
                  : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              <Calculator className="w-4 h-4" />
              <span>Fleet Profitability Calculator</span>
            </button>

            <button
              onClick={() => setViewMode('CATALOG')}
              className={`px-4 py-2 rounded-md font-semibold transition-all flex items-center gap-2 ${
                viewMode === 'CATALOG'
                  ? 'bg-[#f39200] text-[#11141a] shadow-sm font-bold'
                  : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              <Server className="w-4 h-4" />
              <span>Major ASIC Catalog ({MAJOR_ASIC_CATALOG.length} Models)</span>
            </button>

            <button
              onClick={() => setViewMode('CUSTOM_RIG')}
              className={`px-4 py-2 rounded-md font-semibold transition-all flex items-center gap-2 ${
                viewMode === 'CUSTOM_RIG'
                  ? 'bg-[#f39200] text-[#11141a] shadow-sm font-bold'
                  : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Custom Algorithm Modeler</span>
            </button>
          </div>

          <div className="text-[11px] font-mono text-[#8f9cae]">
            Exchange Benchmark: <span className="text-white font-bold">1 USD = ₹{usdToInrRate.toFixed(2)} INR</span>
          </div>
        </div>
      </div>

      {!isTariffConfigured && (
        <p role="status" className="rounded-lg border border-amber-400/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          Site tariff details are incomplete. Estimates use the calculator values shown and are not decision-ready until the provider, facility location, energy rate, and fixed charges are verified.
        </p>
      )}

      {/* ========================================================================= */}
      {/* MODE 1: FLEET PROFITABILITY CALCULATOR                                    */}
      {/* ========================================================================= */}
      {viewMode === 'CALCULATOR' && (
        <div className="space-y-4">
          {/* Hardware & Coin Preset Picker */}
          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#f39200]" />
                Select Mining ASIC & Fleet Configuration:
              </label>

              <button
                onClick={() => setViewMode('CATALOG')}
                className="text-xs text-[#f39200] hover:underline flex items-center gap-1 font-semibold"
              >
                <span>Browse All {MAJOR_ASIC_CATALOG.length} ASICs in Catalog</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Fleet Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Preset 1: Current Fleet (2x Z15 Pro) */}
              <button
                onClick={() => { setSelectedAsicId('antminer-z15-pro'); setHardwareQuantity(2); }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedAsicId === 'antminer-z15-pro' && hardwareQuantity === 2
                    ? 'bg-[#141721] border-[#f39200] shadow-[0_0_12px_rgba(243,146,0,0.2)]'
                    : 'bg-[#11141a] border-[#282e3e] hover:border-[#3b4358]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-white text-xs">2x Antminer Z15 Pro (Current Fleet)</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#00c087]/20 text-[#00c087] font-mono font-bold">ACTIVE</span>
                </div>
                <div className="text-[11px] text-[#8f9cae] font-mono">
                  1,680 kSol/s • 5,120W • Equihash (ZEC)
                </div>
              </button>

              {/* Preset 2: Antminer S21 Pro (BTC) */}
              <button
                onClick={() => { setSelectedAsicId('antminer-s21-pro'); setHardwareQuantity(1); }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedAsicId === 'antminer-s21-pro' && hardwareQuantity === 1
                    ? 'bg-[#141721] border-[#f39200] shadow-[0_0_12px_rgba(243,146,0,0.2)]'
                    : 'bg-[#11141a] border-[#282e3e] hover:border-[#3b4358]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-white text-xs">1x Antminer S21 Pro</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#f39200]/20 text-[#f39200] font-mono font-bold">BTC FLAGSHIP</span>
                </div>
                <div className="text-[11px] text-[#8f9cae] font-mono">
                  234 TH/s • 3,510W • SHA-256 (BTC)
                </div>
              </button>

              {/* Preset 3: IceRiver KS5L (KAS) */}
              <button
                onClick={() => { setSelectedAsicId('iceriver-ks5l'); setHardwareQuantity(1); }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedAsicId === 'iceriver-ks5l' && hardwareQuantity === 1
                    ? 'bg-[#141721] border-[#f39200] shadow-[0_0_12px_rgba(243,146,0,0.2)]'
                    : 'bg-[#11141a] border-[#282e3e] hover:border-[#3b4358]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-white text-xs">1x IceRiver KS5L</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 font-mono font-bold">KASPA</span>
                </div>
                <div className="text-[11px] text-[#8f9cae] font-mono">
                  12 TH/s • 3,400W • kHeavyHash (KAS)
                </div>
              </button>

              {/* Preset 4: Antminer L9 (LTC + DOGE) */}
              <button
                onClick={() => { setSelectedAsicId('antminer-l9'); setHardwareQuantity(1); }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedAsicId === 'antminer-l9' && hardwareQuantity === 1
                    ? 'bg-[#141721] border-[#f39200] shadow-[0_0_12px_rgba(243,146,0,0.2)]'
                    : 'bg-[#11141a] border-[#282e3e] hover:border-[#3b4358]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-white text-xs">1x Antminer L9</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 font-mono font-bold">SCRYPT DUAL</span>
                </div>
                <div className="text-[11px] text-[#8f9cae] font-mono">
                  16 GH/s • 3,360W • LTC + DOGE Merged
                </div>
              </button>
            </div>

            {/* Custom ASIC Selector & Unit Multiplier */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#282e3e]">
              <div className="md:col-span-2">
                <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                  Or Pick Any Major ASIC Model:
                </label>
                <select
                  value={selectedAsicId}
                  onChange={(e) => setSelectedAsicId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-white font-mono text-xs focus:border-[#f39200] outline-hidden cursor-pointer"
                >
                  {MAJOR_ASIC_CATALOG.map(asic => (
                    <option key={asic.id} value={asic.id}>
                      {asic.manufacturer} {asic.name} — [{asic.coinSymbol} / {asic.algorithm}] — {asic.hashrateDisplay} ({asic.powerWatts}W)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                  Unit Count / Fleet Quantity:
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 4, 10].map(qty => (
                    <button
                      key={qty}
                      onClick={() => setHardwareQuantity(qty)}
                      className={`flex-1 py-1.5 rounded text-xs font-mono font-bold transition-all border ${
                        hardwareQuantity === qty
                          ? 'bg-[#f39200] text-[#11141a] border-[#f39200]'
                          : 'bg-[#11141a] text-[#8f9cae] border-[#282e3e] hover:border-[#3b4358] hover:text-white'
                      }`}
                    >
                      {qty}x
                    </button>
                  ))}
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={hardwareQuantity}
                    onChange={(e) => setHardwareQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-16 px-2 py-1.5 bg-[#11141a] border border-[#282e3e] rounded text-center text-xs font-mono font-bold text-white focus:border-[#f39200] outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* Selected ASIC Spec Banner */}
            <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded bg-[#f39200]/10 border border-[#f39200]/30 text-[#f39200] flex items-center justify-center font-bold font-mono">
                  {selectedAsic.coinSymbol}
                </div>
                <div>
                  <div className="font-bold text-white flex items-center gap-2">
                    <span>{hardwareQuantity}x {selectedAsic.manufacturer} {selectedAsic.name}</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#1f2533] text-[#8f9cae] font-mono">
                      {selectedAsic.algorithm}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8f9cae] font-mono mt-0.5">
                    Fleet Hashrate: <strong className="text-white">{(selectedAsic.hashrate * hardwareQuantity).toLocaleString()} {selectedAsic.hashrateUnit}</strong> • 
                    Fleet Power: <strong className="text-white">{(calculatorResults.totalWatts / 1000).toFixed(2)} kW</strong> • 
                    Efficiency: <strong className="text-white">{selectedAsic.efficiency}</strong>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div>
                  <span className="text-[10px] text-[#8f9cae] block uppercase">Live Spot Price</span>
                  <span className="font-bold text-[#00c087]">
                    ${activeCoinLivePrice.usd.toLocaleString()} <span className="text-[10px] text-[#8f9cae] font-sans">(₹{activeCoinLivePrice.inr.toLocaleString()})</span>
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8f9cae] block uppercase">Fleet Hardware CAPEX</span>
                  <span className="font-bold text-white">
                    ₹{calculatorResults.totalHardwareCostInr.toLocaleString('en-IN')} <span className="text-[10px] text-[#8f9cae]">(${calculatorResults.totalHardwareCostUsd.toLocaleString()})</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Multi-Timeframe Breakdown Columns (1 Day, 1 Week, 1 Month, 1 Year) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1 Day Estimate */}
            <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
                <span className="text-xs font-bold text-[#8f9cae] uppercase">24 HOURS (1 DAY)</span>
                <span className="text-[11px] font-mono text-[#f39200] font-semibold">
                  {calculatorResults.netDailyCoinYield < 0.01 
                    ? calculatorResults.netDailyCoinYield.toFixed(6) 
                    : calculatorResults.netDailyCoinYield.toFixed(4)} {selectedAsic.coinSymbol}
                </span>
              </div>

              <div className="space-y-2 text-xs font-sans">
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (USD):</span>
                  <span className="font-mono font-bold text-white">${calculatorResults.totalDailyRevenueUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (INR):</span>
                  <span className="font-mono font-bold text-white">₹{calculatorResults.totalDailyRevenueInr.toFixed(1)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Electricity ({calculatorResults.dailyKwh.toFixed(1)} kWh):</span>
                  <span className="font-mono text-rose-400 font-semibold">-₹{calculatorResults.dailyPowerCostInr.toFixed(1)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                  <span className="font-bold text-white">Net Profit / 24h:</span>
                  <div className="text-right">
                    <div className={`font-mono text-lg font-bold ${calculatorResults.dailyNetProfitInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                      ₹{calculatorResults.dailyNetProfitInr.toFixed(1)}
                    </div>
                    <div className="text-[10px] text-[#8f9cae] font-mono">
                      (${calculatorResults.dailyNetProfitUsd.toFixed(2)})
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 1 Week Estimate */}
            <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
                <span className="text-xs font-bold text-[#8f9cae] uppercase">1 WEEK (7 DAYS)</span>
                <span className="text-[11px] font-mono text-[#f39200] font-semibold">
                  {(calculatorResults.netDailyCoinYield * 7).toFixed(4)} {selectedAsic.coinSymbol}
                </span>
              </div>

              <div className="space-y-2 text-xs font-sans">
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (USD):</span>
                  <span className="font-mono font-bold text-white">${(calculatorResults.totalDailyRevenueUsd * 7).toFixed(1)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (INR):</span>
                  <span className="font-mono font-bold text-white">₹{(calculatorResults.totalDailyRevenueInr * 7).toFixed(0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Electricity:</span>
                  <span className="font-mono text-rose-400 font-semibold">-₹{(calculatorResults.dailyPowerCostInr * 7).toFixed(0)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                  <span className="font-bold text-white">Net Profit / Wk:</span>
                  <div className="text-right">
                    <div className={`font-mono text-lg font-bold ${calculatorResults.weeklyNetProfitInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                      ₹{calculatorResults.weeklyNetProfitInr.toFixed(0)}
                    </div>
                    <div className="text-[10px] text-[#8f9cae] font-mono">
                      (${calculatorResults.weeklyNetProfitUsd.toFixed(1)})
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 1 Month Estimate */}
            <div className="bg-[#1a1e28] border border-[#f39200]/40 rounded-xl p-4 shadow-sm space-y-3 bg-linear-to-b from-[#1a1e28] to-[#141722]">
              <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
                <span className="text-xs font-bold text-[#f39200] uppercase flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  1 MONTH (30.5 DAYS)
                </span>
                <span className="text-[11px] font-mono text-[#f39200] font-semibold">
                  {(calculatorResults.netDailyCoinYield * MONTHLY_PROJECTION_DAYS).toFixed(4)} {selectedAsic.coinSymbol}
                </span>
              </div>

              <div className="space-y-2 text-xs font-sans">
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (USD):</span>
                  <span className="font-mono font-bold text-white">${(calculatorResults.totalDailyRevenueUsd * MONTHLY_PROJECTION_DAYS).toFixed(0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Income (INR):</span>
                  <span className="font-mono font-bold text-white">₹{(calculatorResults.totalDailyRevenueInr * MONTHLY_PROJECTION_DAYS).toFixed(0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Electricity:</span>
                  <span className="font-mono text-rose-400 font-semibold">-₹{calculatorResults.monthlyPowerCostInr.toFixed(0)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                  <span className="font-bold text-white">Net Profit / Mo:</span>
                  <div className="text-right">
                    <div className={`font-mono text-xl font-bold ${calculatorResults.monthlyNetProfitInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                      ₹{calculatorResults.monthlyNetProfitInr.toFixed(0)}
                    </div>
                    <div className="text-[10px] text-[#8f9cae] font-mono">
                      (${calculatorResults.monthlyNetProfitUsd.toFixed(0)})
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 1 Year Projection & ROI */}
            <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
                <span className="text-xs font-bold text-[#8f9cae] uppercase">1 YEAR PROJECTION</span>
                <span className="text-[11px] font-mono text-[#00c087] font-semibold">
                  {calculatorResults.profitMarginPct.toFixed(1)}% MARGIN
                </span>
              </div>

              <div className="space-y-2 text-xs font-sans">
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Annual Revenue:</span>
                  <span className="font-mono font-bold text-white">₹{(calculatorResults.totalDailyRevenueInr * 365).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Annual Power:</span>
                  <span className="font-mono text-rose-400 font-semibold">-₹{(calculatorResults.dailyPowerCostInr * 365).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8f9cae]">Payback Period:</span>
                  <span className="font-mono font-bold text-[#f39200]">
                    {calculatorResults.breakEvenDays 
                      ? `${calculatorResults.breakEvenDays} Days (~${(calculatorResults.breakEvenDays / MONTHLY_PROJECTION_DAYS).toFixed(1)} Mo)`
                      : 'Unprofitable'}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                  <span className="font-bold text-white">Annual Profit:</span>
                  <div className="text-right">
                    <div className={`font-mono text-lg font-bold ${calculatorResults.annualNetProfitInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                      ₹{calculatorResults.annualNetProfitInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </div>
                    <div className="text-[10px] text-[#8f9cae] font-mono">
                      (${calculatorResults.annualNetProfitUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })})
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Dual Merge Coin Notice (if LTC + DOGE) */}
          {secondaryCoinLivePrice && (
            <div className="p-3 bg-purple-950/20 border border-purple-500/30 rounded-lg text-xs flex items-center justify-between text-purple-200">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-400 shrink-0" />
                <span>
                  <strong>Dual Merge-Mining Stream Active:</strong> In addition to {selectedAsic.coinSymbol}, this hardware generates merged rewards in <strong>{secondaryCoinLivePrice.symbol} ({calculatorResults.netDailySecondaryYield.toFixed(2)} {secondaryCoinLivePrice.symbol}/day)</strong>, adding <strong>₹{(calculatorResults.netDailySecondaryYield * secondaryCoinLivePrice.inr).toFixed(1)}/day</strong> in revenue!
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold shrink-0">
                LTC + DOGE AUXPOW
              </span>
            </div>
          )}

          {/* Interactive Sensitivity Sliders */}
          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#f39200]" />
              Sensitivity Modeling & Live Parameters
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Slider 1: Electricity Cost */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#8f9cae]">Electricity Cost (INR / kWh):</span>
                  <span className="text-[#f39200] font-bold font-mono">₹{powerCostInr.toFixed(2)} / kWh (~${(powerCostInr / usdToInrRate).toFixed(3)}/kWh)</span>
                </div>
                <input
                  type="range"
                  min="4.0"
                  max="16.0"
                  step="0.25"
                  value={powerCostInr}
                  onChange={(e) => setPowerCostInr(parseFloat(e.target.value))}
                  className="w-full accent-[#f39200] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#5d6675] font-mono">
                  <span>Subsidized (₹4.00)</span>
                  <span>Prayagraj Base (₹8.25)</span>
                  <span>High Commercial (₹16.00)</span>
                </div>
              </div>

              {/* Slider 2: Coin Spot Price Sensitivity */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#8f9cae]">{selectedAsic.coinName} ({selectedAsic.coinSymbol}) Price:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-white font-bold font-mono">
                      ${activeCoinLivePrice.usd.toLocaleString()} (₹{activeCoinLivePrice.inr.toLocaleString()})
                    </span>
                    {customPriceOverride !== null && (
                      <button
                        onClick={() => setCustomPriceOverride(null)}
                        className="text-[10px] text-[#f39200] hover:underline font-mono"
                      >
                        [Revert Spot]
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={Math.max(0.0001, spotCoinPriceUsd * 0.4)}
                  max={Math.max(0.001, spotCoinPriceUsd * 2.5)}
                  step={Math.max(0.0001, spotCoinPriceUsd * 0.05)}
                  value={activeCoinLivePrice.usd}
                  onChange={(e) => setCustomPriceOverride(parseFloat(e.target.value))}
                  className="w-full accent-[#f39200] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#5d6675] font-mono">
                  <span>Bearish (-60%)</span>
                  <span>Live Spot</span>
                  <span>Bullish (+150%)</span>
                </div>
              </div>
            </div>

            {/* Additional parameters: Pool Fee & Network Difficulty */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#282e3e]">
              <div>
                <label className="flex justify-between text-[11px] text-[#8f9cae] mb-1 font-semibold">
                  <span>Pool Fee:</span>
                  <span className="font-mono text-white font-bold">{poolFeePct.toFixed(1)}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.5"
                  value={poolFeePct}
                  onChange={(e) => setPoolFeePct(parseFloat(e.target.value))}
                  className="w-full accent-[#f39200] cursor-pointer"
                />
              </div>

              <div>
                <label className="flex justify-between text-[11px] text-[#8f9cae] mb-1 font-semibold">
                  <span>Network Difficulty Multiplier:</span>
                  <span className="font-mono text-white font-bold">{difficultyMultiplier.toFixed(2)}x</span>
                </label>
                <input
                  type="range"
                  min="0.7"
                  max="2.0"
                  step="0.05"
                  value={difficultyMultiplier}
                  onChange={(e) => setDifficultyMultiplier(parseFloat(e.target.value))}
                  className="w-full accent-[#f39200] cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 2: MAJOR ASIC CATALOG & LEADERBOARD                                 */}
      {/* ========================================================================= */}
      {viewMode === 'CATALOG' && (
        <div className="space-y-4">
          {/* Catalog Filter Controls */}
          <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#8f9cae] absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search ASIC model, manufacturer, coin or algorithm..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-xs text-white placeholder-[#8f9cae] focus:border-[#f39200] outline-hidden"
                />
              </div>

              {/* Sort By Dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#8f9cae] font-semibold flex items-center gap-1">
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Sort:
                </span>
                <select
                  value={catalogSortBy}
                  onChange={(e) => setCatalogSortBy(e.target.value as any)}
                  className="px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-xs font-mono text-white focus:border-[#f39200] outline-hidden cursor-pointer"
                >
                  <option value="PROFIT_DESC">Highest Daily Profit (₹)</option>
                  <option value="MONTHLY_DESC">Highest Monthly Profit (₹)</option>
                  <option value="ROI_ASC">Fastest Payback (ROI Days)</option>
                  <option value="HASHRATE_DESC">Highest Raw Hashrate</option>
                  <option value="POWER_ASC">Lowest Power Draw (Watts)</option>
                </select>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#282e3e]">
              <div className="text-[11px] text-[#8f9cae] font-semibold uppercase mr-1">Coin:</div>
              {['ALL', 'BTC', 'ZEC', 'KAS', 'LTC', 'ETC', 'KDA', 'DASH', 'ALPH'].map(coin => (
                <button
                  key={coin}
                  onClick={() => setSelectedCoinFilter(coin)}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-all border ${
                    selectedCoinFilter === coin
                      ? 'bg-[#f39200] text-[#11141a] font-bold border-[#f39200]'
                      : 'bg-[#11141a] text-[#8f9cae] border-[#282e3e] hover:border-[#3b4358] hover:text-white'
                  }`}
                >
                  {coin === 'LTC' ? 'LTC+DOGE' : coin}
                </button>
              ))}

              <div className="text-[11px] text-[#8f9cae] font-semibold uppercase ml-3 mr-1">Brand:</div>
              {['ALL', 'Bitmain', 'MicroBT', 'IceRiver', 'Jasminer', 'Goldshell', 'Canaan', 'Innosilicon'].map(manuf => (
                <button
                  key={manuf}
                  onClick={() => setSelectedManufacturerFilter(manuf)}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-all border ${
                    selectedManufacturerFilter === manuf
                      ? 'bg-[#f39200] text-[#11141a] font-bold border-[#f39200]'
                      : 'bg-[#11141a] text-[#8f9cae] border-[#282e3e] hover:border-[#3b4358] hover:text-white'
                  }`}
                >
                  {manuf}
                </button>
              ))}
            </div>
          </div>

          {/* Results count & Electricity notice */}
          <div className="flex items-center justify-between text-xs text-[#8f9cae] px-1 font-mono">
            <span>Showing <strong className="text-white">{filteredCatalog.length}</strong> major ASIC models</span>
            <span>Calculated at current tariff: <strong className="text-[#f39200]">₹{powerCostInr.toFixed(2)}/kWh</strong> (Prayagraj Grid)</span>
          </div>

          {/* ASIC Listing Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCatalog.map(asic => {
              const isFleetMiner = asic.id === 'antminer-z15';
              const isProfitable = asic.dailyProfitInr > 0;

              return (
                <div
                  key={asic.id}
                  className={`bg-[#1a1e28] border rounded-xl p-4.5 flex flex-col justify-between transition-all relative ${
                    isFleetMiner
                      ? 'border-[#f39200]/70 shadow-[0_0_15px_rgba(243,146,0,0.1)]'
                      : 'border-[#282e3e] hover:border-[#3b4358]'
                  }`}
                >
                  {/* Top Bar: Brand & Algorithm */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-bold text-[#8f9cae] uppercase tracking-wider">
                        {asic.manufacturer} • {asic.releaseYear}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1f2533] text-white font-mono font-bold">
                          {asic.coinSymbol}
                        </span>
                        {isFleetMiner && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#f39200] text-[#11141a] font-bold font-mono">
                            ACTIVE FLEET
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-white font-sans">
                        {asic.name}
                      </h3>
                      <div className="text-[11px] text-[#8f9cae] font-mono">
                        {asic.algorithm} • {asic.cooling}
                      </div>
                    </div>

                    {/* Key Specs Matrix */}
                    <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#11141a] border border-[#282e3e] rounded-lg text-xs font-mono my-2.5">
                      <div>
                        <span className="text-[9px] text-[#8f9cae] block uppercase">Hashrate</span>
                        <span className="font-bold text-white text-[11px]">{asic.hashrateDisplay}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-[#8f9cae] block uppercase">Power Draw</span>
                        <span className="font-bold text-white text-[11px]">{asic.powerWatts}W</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-[#8f9cae] block uppercase">Efficiency</span>
                        <span className="font-bold text-[#f39200] text-[11px]">{asic.efficiency}</span>
                      </div>
                    </div>

                    {/* Financial Telemetry Matrix */}
                    <div className="space-y-1.5 text-xs font-sans pt-1">
                      <div className="flex justify-between">
                        <span className="text-[#8f9cae]">Daily Yield:</span>
                        <span className="font-mono text-white font-semibold">
                          {asic.dailyYieldEstimate < 0.01 
                            ? asic.dailyYieldEstimate.toFixed(6) 
                            : asic.dailyYieldEstimate.toFixed(4)} {asic.coinSymbol}
                          {asic.dualCoinYieldEstimate && ` + ${asic.dualCoinYieldEstimate.dailyYield.toFixed(1)} DOGE`}
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-[#8f9cae]">Gross Revenue:</span>
                        <span className="font-mono text-white">
                          ₹{asic.dailyGrossInr.toFixed(1)}/day (${asic.dailyGrossUsd.toFixed(2)})
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-[#8f9cae]">Electricity Cost:</span>
                        <span className="font-mono text-rose-400">
                          -₹{asic.dailyPowerInr.toFixed(1)}/day
                        </span>
                      </div>

                      <div className="flex justify-between pt-2 border-t border-[#282e3e] items-baseline">
                        <span className="font-bold text-white text-xs">Daily Profit:</span>
                        <div className="text-right">
                          <span className={`font-mono text-base font-bold ${isProfitable ? 'text-[#00c087]' : 'text-rose-400'}`}>
                            ₹{asic.dailyProfitInr.toFixed(1)}
                          </span>
                          <span className="text-[10px] text-[#8f9cae] font-mono ml-1">
                            (${asic.dailyProfitUsd.toFixed(2)})
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-between items-baseline">
                        <span className="font-semibold text-[#8f9cae] text-xs">Monthly Net:</span>
                        <span className={`font-mono text-sm font-bold ${isProfitable ? 'text-[#00c087]' : 'text-rose-400'}`}>
                          ₹{asic.monthlyProfitInr.toFixed(0)}/mo
                        </span>
                      </div>

                      <div className="flex justify-between text-[11px] pt-1">
                        <span className="text-[#8f9cae]">Hardware MSRP:</span>
                        <span className="font-mono text-white">
                          ₹{asic.retailPriceInr.toLocaleString('en-IN')} (${asic.retailPriceUsd.toLocaleString()})
                        </span>
                      </div>

                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#8f9cae]">Payback Horizon:</span>
                        <span className="font-mono font-bold text-[#f39200]">
                          {asic.paybackDays < 5000 ? `${asic.paybackDays} Days (~${(asic.paybackDays / MONTHLY_PROJECTION_DAYS).toFixed(1)} Mo)` : 'Negative ROI'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Action Button */}
                  <div className="pt-3 border-t border-[#282e3e] mt-3 flex items-center gap-2">
                    <button
                      onClick={() => handleSelectAsicForCalc(asic.id, 1)}
                      className="flex-1 py-2 bg-[#11141a] hover:bg-[#f39200] text-white hover:text-[#11141a] border border-[#282e3e] hover:border-[#f39200] rounded-lg font-bold text-xs transition-colors text-center flex items-center justify-center gap-1.5"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Calculate Fleet</span>
                    </button>
                    <button
                      onClick={() => handleSelectAsicForCalc(asic.id, 4)}
                      className="px-3 py-2 bg-[#11141a] hover:bg-[#222838] border border-[#282e3e] rounded-lg text-xs text-[#8f9cae] hover:text-white font-mono"
                      title="Model 4x Scale-Up"
                    >
                      4x
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 3: CUSTOM RIG & ALGORITHM MODELER                                   */}
      {/* ========================================================================= */}
      {viewMode === 'CUSTOM_RIG' && (
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-sm space-y-5">
          <div className="border-b border-[#282e3e] pb-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#f39200]" />
              Custom Algorithm & DIY Rig Profitability Modeler
            </h3>
            <p className="text-xs text-[#8f9cae] mt-0.5">
              Simulate any custom ASIC, GPU farm, or next-generation mining hardware with custom hashrate, power draw, and coin economics
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4 text-xs font-sans">
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                  Target Cryptocurrency & Algorithm:
                </label>
                <select
                  value={customCoinId}
                  onChange={(e) => {
                    const coin = MAJOR_COINS.find(c => c.id === e.target.value);
                    setCustomCoinId(e.target.value);
                    if (coin) setCustomHashrateUnit(coin.unit);
                  }}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-white font-mono text-xs focus:border-[#f39200] outline-hidden cursor-pointer"
                >
                  {MAJOR_COINS.filter(c => c.isMineable).map(coin => (
                    <option key={coin.id} value={coin.id}>
                      {coin.name} ({coin.symbol}) — {coin.algorithm} [{coin.unit}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                    Hashrate ({customHashrateUnit}):
                  </label>
                  <input
                    type="number"
                    value={customHashrate}
                    onChange={(e) => setCustomHashrate(Math.max(1, parseFloat(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-white font-mono text-xs focus:border-[#f39200] outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                    Power Consumption (Watts):
                  </label>
                  <input
                    type="number"
                    value={customPowerWatts}
                    onChange={(e) => setCustomPowerWatts(Math.max(1, parseFloat(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-white font-mono text-xs focus:border-[#f39200] outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1.5 uppercase font-semibold">
                  Hardware Investment Cost (USD):
                </label>
                <input
                  type="number"
                  value={customHardwareCostUsd}
                  onChange={(e) => setCustomHardwareCostUsd(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-lg text-white font-mono text-xs focus:border-[#f39200] outline-hidden"
                />
              </div>
            </div>

            {/* Custom Modeler Live Results Card */}
            {(() => {
              const coinObj = MAJOR_COINS.find(c => c.id === customCoinId) || MAJOR_COINS[0];
              const priceData = cryptoPrices[customCoinId];
              const usdPrice = priceData ? priceData.priceUsd : coinObj.defaultPriceUsd;
              const inrPrice = priceData ? priceData.priceInr : coinObj.defaultPriceInr;

              // Normalized yield benchmark against standard ASIC of matching algorithm (0 if no matching baseline ASIC)
              const baselineAsic = MAJOR_ASIC_CATALOG.find(a => a.coinId === customCoinId);
              const normalizedRatio = baselineAsic && baselineAsic.hashrate > 0 ? customHashrate / baselineAsic.hashrate : 0;
              const dailyCoins = baselineAsic ? baselineAsic.dailyYieldEstimate * normalizedRatio : 0;
              const dailyRevInr = dailyCoins * inrPrice;
              const dailyRevUsd = dailyCoins * usdPrice;

              const totalPowerWatts = calculateFleetPowerWatts([customPowerWatts]);
              const dailyKwh = (totalPowerWatts / 1000) * 24;
              const modeledTariffConfig = { ...electricityConfig, tariffPerKwhInr: powerCostInr };
              const dailyPwrInr = calculateDailyElectricityCostInr(totalPowerWatts, modeledTariffConfig);
              const monthlyPwrInr = calculateMonthlyElectricityCostInr(totalPowerWatts, modeledTariffConfig);
              const dailyPwrUsd = dailyPwrInr / usdToInrRate;

              const dailyNetInr = dailyRevInr - dailyPwrInr;
              const dailyNetUsd = dailyRevUsd - dailyPwrUsd;
              const costInr = customHardwareCostUsd * usdToInrRate;
              const paybackDays = dailyNetInr > 0 ? Math.ceil(costInr / dailyNetInr) : null;

              return (
                <div className="bg-[#11141a] border border-[#282e3e] rounded-xl p-4.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#282e3e] pb-2">
                    <span className="font-bold text-white text-xs">MODELER REAL-TIME ESTIMATES</span>
                    <span className="font-mono text-xs text-[#00c087] font-bold">
                      ${usdPrice.toLocaleString()} / {coinObj.symbol}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs font-sans">
                    <div className="flex justify-between">
                      <span className="text-[#8f9cae]">Daily Mined:</span>
                      <span className="font-mono text-white font-bold">{dailyCoins.toFixed(5)} {coinObj.symbol}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8f9cae]">Gross Revenue:</span>
                      <span className="font-mono text-white">₹{dailyRevInr.toFixed(1)} / day (${dailyRevUsd.toFixed(2)})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8f9cae]">Electricity Cost ({dailyKwh.toFixed(1)} kWh):</span>
                      <span className="font-mono text-rose-400">-₹{dailyPwrInr.toFixed(1)} / day</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                      <span className="font-bold text-white">Net Daily Profit:</span>
                      <span className={`font-mono text-lg font-bold ${dailyNetInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                        ₹{dailyNetInr.toFixed(1)} (${dailyNetUsd.toFixed(2)})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold text-white">Monthly Net Profit:</span>
                      <span className={`font-mono text-lg font-bold ${dailyNetInr >= 0 ? 'text-[#00c087]' : 'text-rose-400'}`}>
                        ₹{(dailyRevInr * MONTHLY_PROJECTION_DAYS - monthlyPwrInr).toFixed(0)} (${(dailyRevUsd * MONTHLY_PROJECTION_DAYS - monthlyPwrInr / usdToInrRate).toFixed(0)})
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-[#282e3e]">
                      <span className="text-[#8f9cae]">Break-even Payback:</span>
                      <span className="font-mono font-bold text-[#f39200]">
                        {paybackDays ? `${paybackDays} Days (~${(paybackDays / MONTHLY_PROJECTION_DAYS).toFixed(1)} Mo)` : 'Unprofitable'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Industrial Disclaimer */}
      <div className="p-3.5 bg-[#11141a] border border-[#282e3e] rounded-lg text-xs text-[#8f9cae] leading-relaxed flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-[#f39200] shrink-0 mt-0.5" />
        <div>
          <span className="text-[#f39200] font-semibold">Telemetry & Market Disclaimer:</span> 
          Mining yields and profitability figures are live calculations based on current spot crypto prices, standard network difficulty, and the selected tariff (₹{powerCostInr.toFixed(2)}/kWh) with {electricityConfig.dutyTaxPct}% duty and ₹{electricityConfig.fixedMonthlyChargesInr} monthly fixed charges. Monthly estimates use 30.5 days. Realized returns may fluctuate with network difficulty adjustments, pool luck, and local ambient temperatures.
        </div>
      </div>
    </div>
  );
};
