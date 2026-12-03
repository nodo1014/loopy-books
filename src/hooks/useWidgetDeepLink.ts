import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { usePlayer, usePlayerUI } from '../context/PlayerContext';
import { getRecentPlays } from '../db/playback';

/**
 * Handle incoming widget deep links (podcastbooks://resume or podcastbooks://play; legacy podnyangi:// supported).
 * Resumes the last played episode with smart resume position.
 */
export function useWidgetDeepLink() {
  const { playEpisode, isPlaying, togglePlayPause, currentEpisode } = usePlayer();
  const { setPlayerExpanded } = usePlayerUI();
  const isHandlingRef = useRef(false);

  useEffect(() => {
    async function handleUrl(url: string | null | undefined) {
      if (!url) return;
      if (isHandlingRef.current) return;

      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'podcastbooks:' && parsed.protocol !== 'podnyangi:') return;

        // Action: resume or play
        const action = parsed.hostname || parsed.pathname.replace(/^\/\//, '');

        if (action === 'resume' || action === 'play') {
          isHandlingRef.current = true;

          // If the player already has the current episode loaded but is paused, just play
          if (currentEpisode && !isPlaying) {
            await togglePlayPause();
            setPlayerExpanded(true);
            return;
          }

          // Otherwise, find the latest played item from local SQLite
          const recents = getRecentPlays(1);
          if (recents.length > 0) {
            const item = recents[0];
            // playEpisode automatically applies calculateSmartResumePosition when startAtSec is undefined
            await playEpisode(item.episode, undefined, item.channel ?? undefined);
            setPlayerExpanded(true);
          }
        }
      } catch (e) {
        console.warn('[useWidgetDeepLink] Failed to parse URL:', url, e);
      } finally {
        setTimeout(() => {
          isHandlingRef.current = false;
        }, 1000);
      }
    }

    // 1. App opened from cold start via widget deep link
    void Linking.getInitialURL().then((url) => {
      if (url) void handleUrl(url);
    });

    // 2. App opened from background/inactive via widget deep link
    const subscription = Linking.addEventListener('url', ({ url }) => {
      void handleUrl(url);
    });

    return () => {
      subscription.remove();
    };
  }, [playEpisode, isPlaying, togglePlayPause, currentEpisode, setPlayerExpanded]);
}
