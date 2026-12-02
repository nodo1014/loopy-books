import type {
  LevelCode,
  PrimaryCategoryCode,
  SkillCode,
  SubCategoryCode,
} from '../constants/taxonomy';

export type PodcastLanguage = 'ko' | 'en' | 'ja' | 'ambient' | (string & {});
export type AmbientCategory = 'study-focus' | 'relax' | 'cafe' | 'music';

export type VoiceGender = '남성' | '여성' | '혼성';
export type VoiceAge = '20·30대' | '40·50대+';
export type HostFormat = '단독' | '더블';

export type VoiceToneCategory = 'calm' | 'bright' | 'trust';
export type VoiceToneFilter = '전체' | VoiceToneCategory;

export type ChartCategory =
  | 'late-night'
  | 'humanities'
  | 'business-tech'
  | 'news-daily'
  | 'comedy-talk';

export interface PodcastChannel {
  id: string;
  title: string;
  author: string;
  language: PodcastLanguage;
  country?: string;
  mood?: string;
  voiceGender?: VoiceGender;
  voiceAge?: VoiceAge;
  hostFormat?: HostFormat;
  voiceTone?: string;
  voiceDescription?: string;
  toneCategory?: VoiceToneCategory;
  isKids?: boolean;
  isHoneyVoice?: boolean;
  isLegend?: boolean;
  isArchival?: boolean;
  isEnded?: boolean;
  isCurated?: boolean;
  isBooks?: boolean;
  is19?: boolean;
  isTheater?: boolean;
  isVoiceActor?: boolean;
  hasTranscript?: boolean;
  hasDai?: boolean;
  primaryCategory?: PrimaryCategoryCode;
  subCategory?: SubCategoryCode;
  level?: LevelCode;
  skills?: SkillCode[];
  publisherName?: string;
  episodeCount?: number;
  price?: string;
  isbn?: string;
  publicationDate?: string;
  pageCount?: string;
  bookLevelLabel?: string;
  bookIntro?: string;
  tableOfContents?: string;
  feedUrl: string;
  artworkUrl: string;
}

export interface PodcastEpisode {
  id: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  audioUrl: string;
  artworkUrl: string;
  durationSec: number;
  publishedAt: string;
  episodeNumber?: number;
  transcriptUrl?: string;
  transcriptType?: string;
}

export interface TranscriptWord {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptCue {
  startSec: number;
  endSec: number;
  text: string;
  words?: TranscriptWord[];
}

export interface BookmarkItem {
  id: string;
  episodeId: string;
  episodeTitle: string;
  channelTitle: string;
  audioUrl: string;
  artworkUrl: string;
  positionSec: number;
  title?: string;
  createdAt: number;
}

export interface AbLoop {
  startSec: number;
  endSec: number;
  active: boolean;
}

export interface SavedAbLoop {
  id: string;
  episodeId: string;
  startSec: number;
  endSec: number;
  createdAt: number;
}

export interface RecentPlayItem {
  episode: PodcastEpisode;
  channel: PodcastChannel | null;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}

export interface YearCount {
  year: string;
  count: number;
}
