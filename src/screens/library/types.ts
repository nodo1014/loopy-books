import { PodcastChannel } from '../../types/podcast';

export type LibraryMenuItemId = 'shows' | 'saved' | 'downloads' | 'latest';

export interface LibraryMenuItemConfig {
  id: LibraryMenuItemId;
  label: string;
  visible: boolean;
  order: number;
}

export type ShowsSortOption = 'updated' | 'title' | 'followed';
export type ShowsViewMode = 'grid' | 'list';
export type SavedFilter = 'all' | 'favorites' | 'bookmarks';

export interface RecentlyUpdatedShow {
  channel: PodcastChannel;
  latestEpisodeTitle?: string;
  latestEpisodeDate?: string;
  updateText: string;
}
