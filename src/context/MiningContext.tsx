import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { useMineriot } from './MineriotContext';
import type { LiveTelemetrySample } from '../types/mineriot';

interface MiningState {
  samples: LiveTelemetrySample[];
  elapsedSeconds: number;
}

type MiningAction = {
  type: 'second';
  sample?: LiveTelemetrySample;
  elapsedSeconds: number;
};

interface MiningContextValue extends MiningState {
  tick: number;
}

const HISTORY_LIMIT = 60;
const MiningContext = createContext<MiningContextValue | null>(null);

function reducer(state: MiningState, action: MiningAction): MiningState {
  return {
    samples: action.sample
      ? [...state.samples, action.sample].slice(-HISTORY_LIMIT)
      : state.samples,
    elapsedSeconds: action.elapsedSeconds,
  };
}

export const MiningProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { miners, isLiveTickerActive, isMockMinerMode } = useMineriot();
  const minersRef = useRef(miners);
  const startedAtRef = useRef(Date.now());
  const tickRef = useRef(0);
  const [state, dispatch] = useReducer(reducer, { samples: [], elapsedSeconds: 0 });

  minersRef.current = miners;

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const currentMiners = minersRef.current;
      const isRunning = isLiveTickerActive && (isMockMinerMode || currentMiners.length > 0);
      if (!isRunning) return;
      const active = currentMiners.filter(miner =>
        miner.status === 'ONLINE' || miner.status === 'WARNING' || miner.status === 'CRITICAL',
      );
      const sample = {
        timestamp: Date.now(),
        hashrateKSol: active.reduce((sum, miner) => sum + miner.hashrateKSol, 0),
        powerWatts: currentMiners.reduce((sum, miner) => sum + miner.powerWatts, 180),
        temperatureC: active.length > 0
          ? active.reduce((sum, miner) => sum + miner.avgTempC, 0) / active.length
          : 0,
      };

      tickRef.current += 1;
      dispatch({
        type: 'second',
        sample,
        elapsedSeconds: Math.floor((Date.now() - startedAtRef.current) / 1000),
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isLiveTickerActive, isMockMinerMode]);

  const value = useMemo(() => ({
    ...state,
    tick: tickRef.current,
  }), [state]);

  return <MiningContext.Provider value={value}>{children}</MiningContext.Provider>;
};

export function useMining(): MiningContextValue {
  const context = useContext(MiningContext);
  if (!context) throw new Error('useMining must be used within a MiningProvider.');
  return context;
}
