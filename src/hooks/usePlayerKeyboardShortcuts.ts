import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';
import { addHardwareKeyDownListener } from '../../modules/speater-vad/src';
import type {
  KeyboardArrowsMode,
  KeyboardSecondaryMode,
} from '../services/remoteControlConfig';

type ShortcutKey = 'a' | 'd' | 's' | 'space' | 'left' | 'right' | 'escape';

interface UsePlayerKeyboardShortcutsArgs {
  enabled: boolean;
  arrowsMode: KeyboardArrowsMode;
  secondaryMode: KeyboardSecondaryMode;
  hasEpisode: boolean;
  isPlayerExpanded: boolean;
  onClosePlayer: () => void;
  onTogglePlayPause: () => Promise<void> | void;
  onQuickLoop: () => Promise<void> | void;
  onSkipForward: () => Promise<void> | void;
  onPrevAction: () => Promise<void> | void;
  onNextAction: () => Promise<void> | void;
  onToggleSegmentRepeat: () => void;
  onReplaySegment: () => Promise<void> | void;
}

function mapDomKeyboardEvent(e: KeyboardEvent): ShortcutKey | null {
  if (e.key === 'Escape') return 'escape';
  if (e.key === ' ' || e.code === 'Space') return 'space';
  if (e.key === 'ArrowLeft') return 'left';
  if (e.key === 'ArrowRight') return 'right';
  const lower = e.key.toLowerCase();
  if (e.code === 'KeyA' || lower === 'a') return 'a';
  if (e.code === 'KeyD' || lower === 'd') return 'd';
  if (e.code === 'KeyS' || lower === 's') return 's';
  return null;
}

export function usePlayerKeyboardShortcuts({
  enabled,
  arrowsMode,
  secondaryMode,
  hasEpisode,
  isPlayerExpanded,
  onClosePlayer,
  onTogglePlayPause,
  onQuickLoop,
  onSkipForward,
  onPrevAction,
  onNextAction,
  onToggleSegmentRepeat,
  onReplaySegment,
}: UsePlayerKeyboardShortcutsArgs) {
  const dispatchShortcut = useCallback(
    (key: ShortcutKey, isRepeat: boolean): boolean => {
      if (key === 'escape') {
        if (!isPlayerExpanded) return false;
        onClosePlayer();
        return true;
      }

      if (!enabled || !hasEpisode) return false;

      switch (key) {
        case 'space':
          if (isRepeat) return true;
          void onTogglePlayPause();
          return true;
        case 'left':
          if (arrowsMode === 'study') {
            void onPrevAction();
          } else {
            void onQuickLoop();
          }
          return true;
        case 'right':
          if (arrowsMode === 'study') {
            void onNextAction();
          } else {
            void onSkipForward();
          }
          return true;
        case 'a':
          void onPrevAction();
          return true;
        case 'd':
          void onNextAction();
          return true;
        case 's':
          if (isRepeat) return true;
          if (secondaryMode === 'replay') {
            void onReplaySegment();
          } else {
            onToggleSegmentRepeat();
          }
          return true;
        default:
          return false;
      }
    },
    [
      enabled,
      arrowsMode,
      secondaryMode,
      hasEpisode,
      isPlayerExpanded,
      onClosePlayer,
      onNextAction,
      onPrevAction,
      onQuickLoop,
      onReplaySegment,
      onSkipForward,
      onTogglePlayPause,
      onToggleSegmentRepeat,
    ]
  );

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') return;
      const handleKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toUpperCase();
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const mapped = mapDomKeyboardEvent(e);
        if (!mapped) return;
        if (dispatchShortcut(mapped, e.repeat)) {
          e.preventDefault();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }

    if (!enabled) return;
    const sub = addHardwareKeyDownListener((event) => {
      dispatchShortcut(event.key, Boolean(event.repeat));
    });
    return () => {
      sub?.remove();
    };
  }, [dispatchShortcut, enabled]);
}
