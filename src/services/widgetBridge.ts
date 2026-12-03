import { updateNativeWidget, getNativeWidgetData, reloadNativeWidget, WidgetPayload } from '../../modules/podnyangi-widget/src';
import type { RecentPlayItem } from '../types/podcast';

/**
 * Synchronize playback state to native Widget (iOS WidgetKit & Android AppWidget).
 * Called whenever an episode starts, pauses, or saves progress.
 */
export function syncWidgetPlaybackData(item: RecentPlayItem): void {
  if (!item || !item.episode) return;

  const durationSec = Math.max(1, item.durationSec || item.episode.durationSec || 1);
  const positionSec = Math.max(0, Math.min(item.positionSec, durationSec));
  const progressPercent = Math.min(100, Math.max(0, Math.round((positionSec / durationSec) * 100)));
  const remainingSec = Math.max(0, durationSec - positionSec);
  const remainingMinutes = Math.ceil(remainingSec / 60);

  const payload: WidgetPayload = {
    episodeId: item.episode.id,
    episodeTitle: item.episode.title,
    channelTitle: item.channel?.title || item.episode.channelTitle || 'Podcast Books',
    artworkUrl: item.episode.artworkUrl || item.channel?.artworkUrl || undefined,
    positionSec,
    durationSec,
    progressPercent,
    remainingMinutes,
    updatedAt: Date.now(),
  };

  updateNativeWidget(payload);
}

export { getNativeWidgetData, reloadNativeWidget };
export type { WidgetPayload };
