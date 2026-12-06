export type InboxFilter = 'all' | 'transcript' | 'downloaded';

export interface OnboardingFeature {
  key: string;
  title: string;
  desc: string;
  accent: string;
  icon: 'book' | 'listOrdered' | 'target' | 'script' | 'waveform' | 'hand' | 'languages';
  isPro?: boolean;
}

export const ONBOARDING_FEATURES: OnboardingFeature[] = [
  {
    key: 'publisher_mp3',
    title: '대표 출판사 고품질 MP3 오디오',
    desc: '길벗·다락원·넥서스 등 대표 어학 출판사의 고품질 정식 교재 MP3를 별도 파일 정리 없이 바로 재생하고 오프라인 저장할 수 있습니다.',
    accent: '#30D158',
    icon: 'book',
  },
  {
    key: 'curriculum',
    title: '목차 연동 · 진도 중심 학습',
    desc: '교재 목차(Day/Unit)와 MP3 트랙을 자동으로 연결해 오늘 학습할 위치로 즉시 이동하고 완주율과 학습 흐름을 깔끔하게 유지합니다.',
    accent: '#FF9F0A',
    icon: 'listOrdered',
  },
  {
    key: 'focus_efficiency',
    title: '실효성 중심 집중 반복 훈련',
    desc: '구간 되감기, A·B 루프, 배속 조절, 첫 트랙부터 순차 재생으로 흘려듣기가 아닌 입과 귀에 남는 반복 학습에 집중합니다.',
    accent: '#F59E0B',
    icon: 'target',
  },
  {
    key: 'transcript',
    title: '온디바이스 대본 · 원어/번역 학습',
    desc: '기기 내장 음성 인식과 온디바이스 번역으로 원문과 번역을 나란히 확인하며 오프라인에서도 몰입감 있게 정독할 수 있습니다.',
    accent: '#BF5AF2',
    icon: 'script',
  },
];

export const PRO_FEATURES: OnboardingFeature[] = [
  {
    key: 'pro_vad',
    title: '집중모드 · 반복 문장 파형 분석',
    desc: '온디바이스 음성 파형(VAD)으로 문장 경계를 정밀하게 분할해, 파형을 보며 원하는 문장 단위로 즉시 이동하고 반복 청취합니다.',
    accent: '#0EA5E9',
    icon: 'waveform',
    isPro: true,
  },
  {
    key: 'pro_gesture',
    title: '제스처 기반 집중모드',
    desc: '다크 절전 화면 위에서 탭(재생)·좌우 스와이프(문장 이동)·위(다시 듣기)·아래(연속 반복) 제스처로 화면을 보지 않고도 반복 훈련합니다.',
    accent: '#06B6D4',
    icon: 'hand',
    isPro: true,
  },
  {
    key: 'pro_bilingual',
    title: '이북 정독 리더 · 일괄 저장',
    desc: '원어·번역 2중 자막과 이북 정독 뷰어, PDF 인쇄, 교재 트랙 일괄 다운로드로 고밀도 어학 학습 환경을 완성합니다.',
    accent: '#6366F1',
    icon: 'languages',
    isPro: true,
  },
];
