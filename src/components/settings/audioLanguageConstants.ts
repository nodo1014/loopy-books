import { AudioLanguageCode, AudioLanguageDefinition } from '../../types';

export const ALL_AUDIO_LANGUAGES: AudioLanguageDefinition[] = [
  { code: 'original', label: '오리지널', subLabel: '제작자 원본 음성 (Original Audio)' },
  { code: 'ko', label: '한국어', subLabel: 'Korean' },
  { code: 'en', label: 'English', subLabel: '영어' },
  { code: 'ja', label: '日本語', subLabel: '일본어 (Japanese)' },
  { code: 'es', label: 'Español', subLabel: '스페인어 (Spanish)' },
  { code: 'fr', label: 'Français', subLabel: '프랑스어 (French)' },
  { code: 'de', label: 'Deutsch', subLabel: '독일어 (German)' },
  { code: 'zh', label: '中文', subLabel: '중국어 (Chinese)' },
];

export function getAudioLanguageDefinition(code: AudioLanguageCode): AudioLanguageDefinition {
  return (
    ALL_AUDIO_LANGUAGES.find((item) => item.code === code) || {
      code,
      label: code.toUpperCase(),
      subLabel: code,
    }
  );
}

export function formatAudioLanguageOrderSummary(order?: AudioLanguageCode[]): string {
  const list: AudioLanguageCode[] =
    order && order.length > 0 ? order : (['original', 'en', 'ko', 'ja'] as AudioLanguageCode[]);
  return list
    .slice(0, 3)
    .map((code) => getAudioLanguageDefinition(code).label)
    .join(', ');
}
