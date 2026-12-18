import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { RefreshCw } from 'lucide-react';
import { MAJOR_COINS } from '../../data/asicCatalog';

export const CryptoTickerBar: React.FC = () => {
  const { 
    cryptoPrices, 
    usdToInrRate, 
    isPricesLoading, 
    lastPriceFetchTime, 
    refreshCryptoPrices,
    cryptoPriceSource
  } = useMineriot();

  const [currencyMode, setCurrencyMode] = useState<'BOTH' | 'USD' | 'INR'>('BOTH');

  // Format INR nicely with lakhs / thousands
  const formatInr = (val: number) => {
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
    if (val >= 1000) return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
    if (val < 1) return `₹${val.toFixed(2)}`;
    return `₹${val.toFixed(2)}`;
  };

  const formatUsd = (val: number) => {
    if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
    if (val < 0.01) return `$${val.toFixed(4)}`;
    return `$${val.toFixed(2)}`;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0) {
      e.currentTarget.scrollLeft += e.deltaY;
    }
  };

  return (
    <div className="crypto-ticker-bar bg-[#151922] border-b border-[#282e3e] text-xs select-none">
      <div className="crypto-ticker-meta px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#222838]/60 bg-[#11141a]/60">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="crypto-ticker-muted text-[#8f9cae] font-mono">
            1 USD = <span className="crypto-ticker-strong text-white font-bold">₹{usdToInrRate.toFixed(2)}</span> INR
          </span>
          <span className="text-[#5d6675]">•</span>
          <span className="crypto-ticker-source text-[10px] px-1.5 py-0.5 rounded bg-[#00c087]/15 border border-[#00c087]/30 text-[#00c087] font-mono font-semibold">
            {cryptoPriceSource === 'COINGECKO_LIVE' ? 'LIVE MARKET DATA' : 'CACHED MARKET DATA'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Currency switch */}
          <div className="crypto-ticker-switch flex items-center bg-[#1a1e28] border border-[#282e3e] rounded p-0.5 text-[10px] font-mono">
            <button
              onClick={() => setCurrencyMode('BOTH')}
              className={`px-2 py-0.5 rounded transition-all ${
                currencyMode === 'BOTH' ? 'bg-[#f39200] text-[#11141a] font-bold' : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              USD + INR
            </button>
            <button
              onClick={() => setCurrencyMode('INR')}
              className={`px-2 py-0.5 rounded transition-all ${
                currencyMode === 'INR' ? 'bg-[#f39200] text-[#11141a] font-bold' : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              INR (₹)
            </button>
            <button
              onClick={() => setCurrencyMode('USD')}
              className={`px-2 py-0.5 rounded transition-all ${
                currencyMode === 'USD' ? 'bg-[#f39200] text-[#11141a] font-bold' : 'text-[#8f9cae] hover:text-white'
              }`}
            >
              USD ($)
            </button>
          </div>

          <span className="crypto-ticker-muted text-[11px] text-[#8f9cae] font-mono hidden sm:inline">
            Updated: <strong className="crypto-ticker-strong text-white font-mono">{lastPriceFetchTime}</strong>
          </span>

          <button
            onClick={() => refreshCryptoPrices()}
            disabled={isPricesLoading}
            className="crypto-ticker-btn flex items-center gap-1 px-2 py-1 bg-[#1a1e28] hover:bg-[#222838] border border-[#282e3e] hover:border-[#f39200] text-[#8f9cae] hover:text-white text-[11px] rounded transition-all disabled:opacity-50"
            title="Refresh Live Crypto Market Prices"
          >
            <RefreshCw className={`w-3 h-3 ${isPricesLoading ? 'animate-spin text-[#f39200]' : ''}`} />
            <span className="font-mono text-[10px]">SYNC NOW</span>
          </button>
        </div>
      </div>

      {/* Horizontal scrolling ticker items */}
      <div 
        onWheel={handleWheel}
        className="px-2 py-1.5 flex items-center gap-3 overflow-x-auto no-scrollbar font-mono text-[11px] cursor-grab active:cursor-grabbing"
      >
        {MAJOR_COINS.map(coin => {
          const priceObj = cryptoPrices[coin.id];
          const usdPrice = priceObj ? priceObj.priceUsd : coin.defaultPriceUsd;
          const inrPrice = priceObj ? priceObj.priceInr : coin.defaultPriceInr;
          const change24h = priceObj ? priceObj.change24h : 0;
          const isUp = change24h >= 0;

          return (
            <div
              key={coin.id}
              className="crypto-ticker-item flex items-center gap-2 shrink-0 px-2.5 py-1 bg-[#11141a] border border-[#282e3e] hover:border-[#3b4358] rounded transition-all"
            >
              <div className="flex items-center gap-1.5">
                <span className="crypto-ticker-symbol font-bold text-white text-xs tracking-tight">
                  {coin.symbol}
                </span>
                <span className="crypto-ticker-algo text-[9px] px-1 py-0.2 bg-[#1f2533] text-[#8f9cae] rounded font-sans uppercase">
                  {coin.algorithm}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {currencyMode === 'BOTH' ? (
                  <>
                    <span className="crypto-ticker-strong font-bold text-white">
                      {formatUsd(usdPrice)}
                    </span>
                    <span className="crypto-ticker-muted text-[#8f9cae] text-[10px]">
                      ({formatInr(inrPrice)})
                    </span>
                  </>
                ) : currencyMode === 'INR' ? (
                  <span className="crypto-ticker-strong font-bold text-white">
                    {formatInr(inrPrice)}
                  </span>
                ) : (
                  <span className="crypto-ticker-strong font-bold text-white">
                    {formatUsd(usdPrice)}
                  </span>
                )}

                <span
                  className={`text-[10px] font-bold flex items-center ${
                    isUp ? 'crypto-ticker-up text-[#00c087]' : 'crypto-ticker-down text-rose-400'
                  }`}
                >
                  {isUp ? '+' : ''}{change24h.toFixed(1)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
