import { EpisodeSortOrder } from '../../db/storage';
import {
  AmbientCategory,
  HostFormat,
  PodcastChannel,
  VoiceGender,
  VoiceToneFilter,
} from '../../types/podcast';

export type VoiceGenderFilter = '전체' | VoiceGender;
export type VoiceTargetFilter = '전체' | 'kids';
export type VoiceHostFilter = '전체' | HostFormat;

export interface UnifiedEntry {
  ch: PodcastChannel;
  rank: number | null;
}

export const AMBIENT_TABS: { key: 'all' | AmbientCategory; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'music', label: '음악 · 로파이' },
  { key: 'cafe', label: '카페 · 앰비언스' },
  { key: 'study-focus', label: '스터디 · 포커스' },
  { key: 'relax', label: '휴식 · 자연' },
];

export const AMBIENT_SECTIONS: { key: AmbientCategory; label: string }[] = [
  { key: 'music', label: '음악 · 로파이' },
  { key: 'cafe', label: '카페 · 앰비언스' },
  { key: 'study-focus', label: '스터디 · 포커스' },
  { key: 'relax', label: '휴식 · 자연' },
];

export const CHANNEL_SORT_SETTINGS: Array<{
  key: EpisodeSortOrder;
  title: string;
  subtitle: string;
}> = [
  {
    key: 'oldest',
    title: '정주행 모드',
    subtitle: '1트랙부터 순서대로 표시 및 재생',
  },
];

export const CHANNEL_RATES: Array<number | null> = [null, 0.8, 1.0, 1.2, 1.5, 2.0];

export const VOICE_FILTERS: VoiceGenderFilter[] = ['전체', '여성', '남성'];

export const TARGET_FILTERS: Array<{ key: VoiceTargetFilter; label: string }> = [
  { key: '전체', label: '전체' },
  { key: 'kids', label: '키즈' },
];

export const TONE_FILTERS: Array<{
  key: VoiceToneFilter;
  label: string;
  icon: string;
}> = [
  { key: '전체', label: '전체', icon: '' },
];

export const TOPIC_MOOD_SETS = {
  talk: new Set([
    '일상 대화',
    '일상·토크',
    '일상·위로',
    '아침·토크',
    '음악·토크',
    '유머·톡',
  ]),
  night: new Set(['심야·힐링']),
  humanities: new Set(['인문·스토리', '도서·인문', '영화·문화']),
  tech: new Set(['시사·테크']),
  theater: new Set(['오디오 극장']),
};
