export type InboxFilter = 'all' | 'transcript' | 'downloaded';

export interface OnboardingFeature {
  key: string;
  title: string;
  desc: string;
  accent: string;
  icon: 'calendar' | 'users' | 'sparkles' | 'script' | 'waveform' | 'repeat' | 'languages';
  isPro?: boolean;
}

export const ONBOARDING_FEATURES: OnboardingFeature[] = [
  {
    key: 'archive',
    title: '연도별 에피소드 탐색 & 일괄 저장',
    desc: '수백 화가 쌓인 채널도 연도 선택과 검색으로 바로 찾고, 선택·페이지·전체 다운로드로 한 번에 오프라인 저장할 수 있습니다.',
    accent: '#30D158',
    icon: 'calendar',
  },
  {
    key: 'curation',
    title: '카테고리 맞춤 추천',
    desc: '카테고리 칩과 국가별 큐레이션으로 취향과 학습 목적에 맞는 팟캐스트를 쉽고 빠르게 찾아들을 수 있습니다.',
    accent: '#FF9F0A',
    icon: 'users',
  },
  {
    key: 'honey_legends',
    title: '국가별 꿀보이스 · 레전드 채널 소개',
    desc: '한국·미국·영국·일본의 대표 꿀보이스 호스트와 꼭 소장해 들을 만한 레전드 명작·오디오 극화 채널을 국가별로 엄선해 소개합니다.',
    accent: '#F59E0B',
    icon: 'sparkles',
  },
  {
    key: 'transcript',
    title: '고품질 온디바이스 번역 지원',
    desc: '기기 내장 온디바이스 번역과 로컬 캐시로 대본을 빠르고 자연스럽게 번역해 오프라인에서도 끊김 없이 읽을 수 있습니다.',
    accent: '#BF5AF2',
    icon: 'script',
  },
];

export const PRO_FEATURES: OnboardingFeature[] = [
  {
    key: 'pro_vad',
    title: '음성 분석',
    desc: '온디바이스 VAD 파형 분석으로 발화 구간을 정밀하게 나누어 타임라인 탐색과 구간 이동을 지원합니다.',
    accent: '#0EA5E9',
    icon: 'waveform',
    isPro: true,
  },
  {
    key: 'pro_repeat',
    title: '학습 모드 구간 자동 반복',
    desc: '현재 문장 자동 반복, A·B 구간 루프, 0.7배속 재생으로 쉐도잉과 집중 듣기 학습을 도와줍니다.',
    accent: '#06B6D4',
    icon: 'repeat',
    isPro: true,
  },
  {
    key: 'pro_bilingual',
    title: '실시간 2중 언어 스크립트',
    desc: '원문과 번역을 전체화면 분할 이북 뷰어에 함께 띄우고 재생 위치에 맞춰 실시간 하이라이트·자동 스크롤합니다.',
    accent: '#6366F1',
    icon: 'languages',
    isPro: true,
  },
];
