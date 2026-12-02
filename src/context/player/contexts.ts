import { createContext, useContext } from 'react';
import type { PlayerContextValue, SeekSnap } from './types';

export interface PlayerUIContextValue {
  isPlayerExpanded: boolean;
  setPlayerExpanded: (expanded: boolean) => void;
}

export const PlayerContext = createContext<PlayerContextValue | null>(null);
export const PlayerUIContext = createContext<PlayerUIContextValue | null>(null);
export const PlayerPositionContext = createContext<number>(0);
export const PlayerCoarsePositionContext = createContext<number>(0);
export const PlayerBufferingContext = createContext<boolean>(false);
export const SeekSnapContext = createContext<SeekSnap | null>(null);

export function usePlayerPosition(): number {
  return useContext(PlayerPositionContext);
}

export function usePlayerCoarsePosition(): number {
  return useContext(PlayerCoarsePositionContext);
}

export function usePlayerBuffering(): boolean {
  return useContext(PlayerBufferingContext);
}

export function useSeekSnap(): SeekSnap | null {
  return useContext(SeekSnapContext);
}

export function usePlayerUI(): PlayerUIContextValue {
  const ctx = useContext(PlayerUIContext);
  if (!ctx) {
    throw new Error('usePlayerUI must be used within a PlayerProvider');
  }
  return ctx;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return ctx;
}
