import { AppSettings } from '../../types';

export type SettingsTab = 'general' | 'playback' | 'subtitles';

export interface SettingsTabItem {
  key: SettingsTab;
  label: string;
  icon: string;
  activeIcon: string;
}

export interface SharedTabProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  styles: any;
  colors: any;
  isDark: boolean;
}

export interface SettingsGeneralTabProps extends SharedTabProps {
  isActiveScreen?: boolean;
}

export interface SettingsPlaybackTabProps extends SharedTabProps {
  playerViewMode: 'all' | 'immersive';
}

export type SettingsSubtitlesTabProps = SharedTabProps;
