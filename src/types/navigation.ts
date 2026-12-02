import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { PodcastChannel, PodcastEpisode } from './podcast';

export type RootTabParamList = {
  HomeTab: undefined;
  VoiceTab: undefined;
  BookmarksTab: undefined;
  LibraryTab: undefined;
  SettingsTab: undefined;
};

export type StackParamList = {
  HomeMain: undefined;
  VoiceMain: undefined;
  BookmarksMain: undefined;
  LibraryMain: undefined;
  LibraryShows: undefined;
  LibrarySaved: undefined;
  LibraryDownloads: { channelTitle?: string; folderName?: string } | undefined;
  LibraryLatest: undefined;
  SettingsMain: undefined;
  ShowDetail: { channel: PodcastChannel };
  EpisodeDetail: { channel: PodcastChannel; episode: PodcastEpisode };
};

export type ShowDetailNavigationProp = NativeStackNavigationProp<
  StackParamList,
  'ShowDetail'
>;

export type ShowDetailRouteProp = RouteProp<StackParamList, 'ShowDetail'>;

export type EpisodeDetailNavigationProp = NativeStackNavigationProp<
  StackParamList,
  'EpisodeDetail'
>;

export type EpisodeDetailRouteProp = RouteProp<StackParamList, 'EpisodeDetail'>;
