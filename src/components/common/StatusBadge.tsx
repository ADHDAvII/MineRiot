import React from 'react';
import { MinerStatus } from '../../types/mineriot';

interface StatusBadgeProps {
  status: MinerStatus | 'NOMINAL' | 'FAULT' | 'CONFIRMED' | 'PENDING' | 'SIMULATED' | 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'INFO' | 'MINING' | 'STOPPED';
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  let colorStyles = '';
  let dotColor = '';
  let label = status;

  if (status === 'ONLINE' || status === 'MINING' || status === 'HEALTHY' || status === 'CONFIRMED' || status === 'NOMINAL') {
    colorStyles = 'border-[#00c087]/30 bg-[#00c087]/10 text-[#00c087] font-semibold';
    dotColor = 'bg-[#00c087] shadow-[0_0_8px_#00c087]';
    if (status === 'ONLINE') label = 'MINING';
  } else if (status === 'WARNING' || status === 'DEGRADED' || status === 'PENDING') {
    colorStyles = 'border-[#f39200]/30 bg-[#f39200]/10 text-[#f39200] font-semibold';
    dotColor = 'bg-[#f39200] shadow-[0_0_8px_#f39200]';
  } else if (status === 'RESTARTING') {
    colorStyles = 'border-amber-500/30 bg-amber-500/10 text-amber-400 font-semibold';
    dotColor = 'bg-amber-400 animate-spin';
    label = 'RESTARTING';
  } else if (status === 'CRITICAL' || status === 'FAULT' || status === 'DOWN') {
    colorStyles = 'border-rose-500/40 bg-rose-500/15 text-rose-400 font-semibold';
    dotColor = 'bg-rose-500 animate-pulse';
  } else if (status === 'INFO') {
    colorStyles = 'border-sky-500/30 bg-sky-500/10 text-sky-400 font-semibold';
    dotColor = 'bg-sky-400';
  } else if (status === 'SIMULATED') {
    colorStyles = 'border-[#8f9cae]/30 bg-[#8f9cae]/10 text-[#8f9cae] font-semibold';
    dotColor = 'bg-[#8f9cae]';
  } else {
    // OFFLINE / STOPPED
    colorStyles = 'border-[#333a4d] bg-[#1f2430] text-[#8f9cae]';
    dotColor = 'bg-[#5d6675]';
    if (status === 'OFFLINE') label = 'STOPPED';
  }

  const sizeStyles = size === 'sm' 
    ? 'text-[10px] px-2 py-0.5 tracking-wide rounded-sm' 
    : 'text-[11px] px-2.5 py-1 tracking-wide rounded-md';

  return (
    <span
      className={`inline-flex items-center gap-1.5 border font-sans select-none ${colorStyles} ${sizeStyles}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
      <span>{label}</span>
    </span>
  );
};
