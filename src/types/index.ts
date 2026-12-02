export interface Sentence {
  id: number;
  start: number;
  end: number;
  text: string;
  ko?: string;
  wave?: number[]; // ⭐️ 세그먼트 내부 오디오 파형 진폭 샘플 (0.0 ~ 1.0, 스크러버 파형 렌더링용)
  waveformSamples?: number[];
}

export interface CaptionTrackInfo {
  languageCode: string;
  name: string;
  isAsr?: boolean;
  vssId?: string;
  baseUrl?: string;
}

export interface VideoData {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  durationSeconds: number;
  thumb: string;
  avatar: string;
  sentences: Sentence[];
  hasPunctuation?: boolean; // 구둣점(. ? !) 반영 여부
  isManualCaption?: boolean; // ⭐️ 수동 자막 여부 (제작자 직접 등록: true, 자동 ASR: false)
  captionQuality?: CaptionQuality; // 권장 / 비권장 컨텐츠
  isShorts?: boolean; // ⭐️ 세로 영상(쇼츠/릴스) 여부
  sourceLanguage?: string; // ⭐️ 영상 원어 언어 코드 (예: 'en', 'ko', 'ja')
  availableTracks?: CaptionTrackInfo[]; // ⭐️ 유튜브에서 조회된 선택 가능 원어 자막 트랙 목록
  error?: string; // ⭐️ 자막 로드 실패 사유 (예: 429 요청 초과 등)
  localUri?: string; // ⭐️ 로컬 미디어(영상/음원) 파일 절대 경로 (file://...)
  mediaType?: 'video' | 'audio'; // ⭐️ 미디어 종류 (영상 vs 음원)
  isLocalMedia?: boolean; // ⭐️ 기기 로컬 파일 직접 재생 여부
  subtitleUri?: string; // ⭐️ 연결된 로컬 자막 파일 경로
  subtitleFormat?: 'srt' | 'smi' | 'lrc'; // ⭐️ 자막 형식
  hasRealSubtitles?: boolean; // ⭐️ 실제 자막 파일 존재 여부
  isVirtualChunk?: boolean; // ⭐️ 자막 없음 상태 여부
  isDualSubtitle?: boolean; // ⭐️ 로컬 영어+한글 2중 자막 병합 완료 여부
  url?: string; // ⭐️ 원본 웹 주소 (YouTube, Daum, Naver, Yandex 등)
  streamUrl?: string; // ⭐️ 직접 재생 가능한 비디오 스트림 주소 (HLS, MP4 등)
  isLive?: boolean; // ⭐️ 실시간 라이브 방송 또는 전체 시간 없는 무기한 스트림 여부
  lyricsText?: string; // ⭐️ 음원 내장 전체 가사 텍스트
  artist?: string; // ⭐️ 아티스트명
  album?: string; // ⭐️ 앨범명
  audioSpec?: AudioSpecInfo; // ⭐️ 오디오 코덱 / 음질 스펙 (Bitrate, Channels, SampleRate)
}

export interface AudioSpecInfo {
  codec: string;            // 'FLAC' | 'ALAC' | 'AAC' | 'MP3' | 'Opus' | 'PCM' 등
  bitrate?: string;         // '320kbps' | 'Lossless' 등
  sampleRate?: string;      // '44.1kHz' | '48kHz' | '96kHz'
  channels?: string;        // 'Stereo' | 'Mono' | '5.1ch'
  bitDepth?: string;        // '24-bit' | '16-bit'
  label: string;            // 'AAC • 320kbps • 44.1kHz • Stereo'
}

export type CaptionQuality = 'recommended' | 'unrecommended' | 'none';

export type VideoMeta = Partial<
  Pick<VideoData, 'title' | 'channel' | 'views' | 'duration' | 'durationSeconds' | 'thumb' | 'avatar' | 'hasPunctuation' | 'isManualCaption' | 'captionQuality' | 'isShorts' | 'sourceLanguage' | 'localUri' | 'mediaType' | 'isLocalMedia' | 'subtitleUri' | 'subtitleFormat' | 'hasRealSubtitles' | 'isVirtualChunk' | 'isDualSubtitle' | 'url' | 'streamUrl' | 'isLive' | 'sentences' | 'lyricsText' | 'artist' | 'album' | 'audioSpec'>
>;

export interface WordItem {
  id: number;
  word: string;
  phonetic?: string;
  meaning: string;
  example?: string;
}

export interface SavedLoop {
  id: number;
  title: string;
  start: number;
  end: number;
  label: string;
  text?: string;
  videoId?: string;
  videoTitle?: string;
  channel?: string;
  thumb?: string;
  url?: string;
  streamUrl?: string;
  createdAt?: string;
}

export interface AudiobookHistoryItem {
  id?: string;
  videoId: string;
  title: string;
  channel?: string;
  thumb?: string;
  lastTime: number;
  duration?: string;
  durationSeconds?: number;
  sentenceCount?: number;
  lastViewedAt?: string;
}

export interface SentenceBookmark {
  id: string;
  videoId: string;
  videoTitle: string;
  channel?: string;
  thumb?: string;
  url?: string;
  streamUrl?: string;
  text: string;
  ko?: string;
  start: number;
  end: number;
  label: string;
  createdAt: string;
}

// ⭐️ Trackmark (트랙마크)
export interface Trackmark {
  id: number;
  videoId?: string; // ⭐️ 특정 영상에 종속되도록 videoId 추가
  videoTitle?: string;
  channel?: string;
  thumb?: string;
  index: number;
  time: number;
  timeLabel: string;
  dateLabel: string;
  text: string;
  sentenceIndex?: number;
  sentenceId?: number;
}

// ⭐️ 학습 가치 높은 문장 (High-Value Sentence) DB 스키마
export interface HighValueSentence {
  id: number;                 // 문장 고유 ID
  videoId: string;            // 소속 영상 ID
  start: number;              // 시작 타임스탬프 (초)
  end: number;                // 종료 타임스탬프 (초)
  text: string;               // 영문 자막 원문
  ko?: string;                // 한국어 번역
  valueScore: number;         // 학습 가치 점수
  targetWord: string;         // 핵심 공략 최고 난도 어휘 (빈칸 타겟)
  targetWordClean: string;    // 특수문자 제거된 순수 소문자 어휘
  targetWordIndex: number;    // 문장 내 단어 인덱스
  distractors: string[];      // 오답 보기 3개
  options: string[];          // 정답 1개 + 오답 3개가 무작위 셔플된 4개 보기 칩
  keywords: string[];         // ⭐️ 문장에 사용된 핵심 힌트 단어들 (한글 보고 문장 말해보기용)
}

export type ControlMode = 'auto' | 'basic' | 'advanced';
export type SubtitleFontSize = 'small' | 'medium' | 'large' | 'xlarge'; // ⭐️ 자막 크기

export interface SubtitleFontSizeConfig {
  key: SubtitleFontSize;
  label: string;
  scale: string;
  enPt: number;
  koPt: number;
}

export const SUBTITLE_FONT_SIZES: SubtitleFontSizeConfig[] = [
  { key: 'small', label: '90%', scale: '작게', enPt: 15, koPt: 14 },
  { key: 'medium', label: '100%', scale: '보통', enPt: 17, koPt: 15 },
  { key: 'large', label: '110%', scale: '크게', enPt: 19, koPt: 17 },
  { key: 'xlarge', label: '120%', scale: '아주 크게', enPt: 21, koPt: 18 }
];

export type SubtitleTextColor = 'white' | 'gray' | 'gold' | 'sky'; // ⭐️ 자막 글자 색상

export interface SubtitleTextColorConfig {
  key: SubtitleTextColor;
  label: string;
  color: string;
}

export const SUBTITLE_TEXT_COLORS: SubtitleTextColorConfig[] = [
  { key: 'white', label: '화이트', color: '#FFFFFF' },
  { key: 'gray', label: '회색', color: '#94A3B8' },
  { key: 'gold', label: '골드', color: '#F59E0B' },
  { key: 'sky', label: '스카이', color: '#38BDF8' },
];

export const getSubtitleTextColorHex = (color?: SubtitleTextColor): string => {
  switch (color) {
    case 'gray':
      return '#94A3B8';
    case 'gold':
      return '#F59E0B';
    case 'sky':
      return '#38BDF8';
    case 'white':
    default:
      return '#FFFFFF';
  }
};
export type SubtitleFontFamily = 'pretendard' | 'system' | 'serif' | 'rounded' | 'monospace'; // ⭐️ 자막 글꼴 스타일
export type SubtitleBackgroundStyle = 'outline' | 'box'; // ⭐️ 자막 배경 스타일 ('outline': 영화 자막 테두리(기본) | 'box': 유튜브 자막 텍스트 박스)
export type TargetLanguage = 'system' | 'ko' | 'en' | 'ja'; // ⭐️ 기본 번역 언어 (시스템 설정 언어 | 한국어 | 영어 | 일본어)
export type BrowserLearningLang = 'en' | 'ja' | 'ko' | 'off'; // ⭐️ 브라우저 어학 몰입 타겟 언어 (영어 | 일본어 | 한국어 | 끄기)
export type PreferredAudioLanguage = 'original' | 'en' | 'ja' | 'ko'; // ⭐️ 선호 오디오 언어 (오리지널 원음 | 영어 | 일본어 | 한국어)
export type AudioLanguageCode =
  | 'original'
  | 'ko'
  | 'en'
  | 'ja'
  | 'es'
  | 'fr'
  | 'de'
  | 'zh'; // ⭐️ 오디오 언어 코드

export interface AudioLanguageDefinition {
  code: AudioLanguageCode;
  label: string;
  subLabel: string;
}
export type TimelineSpanOption = 'auto' | 20 | 30 | 60; // ⭐️ 자막 구간박스 표시 범위 (자동 | 20초 | 30초 | 60초)
export type AddressBarPosition = 'top' | 'bottom'; // ⭐️ 주소창 / 스마트 바 위치 (최상단 vs 하단)
export type BrowserHandedness = 'right' | 'left';
export type PlayerBottomBarHeight = 'normal' | 'bottom'; // ⭐️ 플레이어 최하단 바 높이
export type PlayerControlDeckTheme = 'compact' | 'spacious' | 'minimal'; // ⭐️ 플레이어 컨트롤 덱 테마 ('compact': 슬림 기본 | 'spacious': 여유형 오디오 | 'minimal': 초슬림 세로영상)
export type MediaSeekSeconds = 3 | 5 | 10 | 15 | 30; // ⭐️ 미디어 모드 시간 이동 단위 (3초 | 5초 | 10초 | 15초 | 30초)
export type RewindThresholdSeconds = 0.3 | 0.5 | 0.8 | 1.5 | 3.0; // ⭐️ 스마트 다시듣기 / 되감기 분기 임계값 (초, 기본값: 0.8)
export type PlayButtonHoldSpeed = 0 | 0.5 | 0.7 | 0.8 | 1.0 | 1.2 | 1.5; // ⭐️ 중앙 재생버튼 길게 누름 임시 배속 (0: 끄기, 기본값: 0.8)
export type TrackSkipHoldDuration = 0 | 0.4 | 0.5 | 0.7; // ⭐️ 구간 버튼 길게 눌러 곡 이동 인식 시간 (초, 0: 끄기, 기본값: 0.5)
export type PreferredVideoQuality = 'auto' | 'hd720' | 'hd1080'; // ⭐️ 선호 동영상 화질 (자동, 720p, 1080p)
export type ThemeMode = 'system' | 'light' | 'dark'; // ⭐️ 앱 전체 테마 모드 (플레이어 제외: 시스템 설정 따름 | 라이트 | 다크)
export type LandscapeViewMode = 'all' | 'immersive' | 'no-playbar'; // ⭐️ 플레이어 공통 컨트롤 표시 모드
export type PlayerDisplayMode = 'smartfit' | 'original' | 'audioOnly'; // ⭐️ 플레이어 화면 크기/표시 모드 ('smartfit': 스마트핏 | 'original': 원본 비율 | 'audioOnly': 오디오만 듣기)

export interface AppSettings {
  oneClickDirectEntry: boolean; // 원클릭 전용 플레이어 직행 진입
  autoPronounce?: boolean;      // (Legacy 호환용) 단어 탭 시 네이티브 발음
  repeatCount: number;          // 기본 반복 횟수
  squareCrop?: boolean;         // ⭐️ 세로모드 4:3 크롭 확대 기본 보기 모드 (쇼츠는 4:5 유지)
  playerDisplayMode?: PlayerDisplayMode; // ⭐️ 플레이어 화면 크기 모드 ('smartfit' | 'original' | 'audioOnly')
  landscapeViewMode?: LandscapeViewMode; // ⭐️ 플레이어 기본 컨트롤 표시 모드
  controlMode?: ControlMode;    // ⭐️ 기본 모드(구간 3버튼) vs 고급 모드(트랙마크+구간 5버튼)
  timelineSpan?: TimelineSpanOption | number; // ⭐️ 자막 구간박스 표시 범위 (기본값: 'auto' | 20 | 30 | 60)
  repeatMode?: RepeatMode;      // ⭐️ 2단계 반복 모드 ('off' | 'all')
  isSmartShadowing?: boolean;   // ⭐️ 지능형 쉐도잉 (레거시 호환)
  autoParseSubtitles?: boolean; // ⭐️ 유튜브 자막 자동 수집 및 문장 파싱 (기본값: false — 강의형 영상 방해 방지)
  subtitleMode?: SubtitleMode; // ⭐️ 자막 보기 모드 ('hidden' | 'dual' | 'en' | 'ko', 기본값: 'hidden')
  subtitleFontSize?: SubtitleFontSize; // ⭐️ 자막 크기 ('small' | 'medium' | 'large' | 'xlarge')
  subtitlePrimaryColor?: SubtitleTextColor; // ⭐️ 1자막 폰트 색상 ('white' | 'gray' | 'gold' | 'sky', 기본값: 'white')
  subtitleSecondaryColor?: SubtitleTextColor; // ⭐️ 2자막 폰트 색상 ('white' | 'gray' | 'gold' | 'sky', 기본값: 'gray')
  subtitleSpacingWide?: boolean; // ⭐️ 자막 사이 여백 넓히기 (기본값: false, 3pt vs 10pt)
  subtitleFontFamily?: SubtitleFontFamily; // ⭐️ 자막 글꼴 ('pretendard' | 'system' | 'serif' | 'rounded' | 'monospace')
  subtitleBackgroundStyle?: SubtitleBackgroundStyle; // ⭐️ 자막 배경 스타일 ('outline': 영화 자막 테두리 | 'box': 유튜브 텍스트 박스)
  targetLanguage?: TargetLanguage; // ⭐️ 기본 번역 언어 ('system' | 'ko' | 'en' | 'ja', 기본값: 'system')
  antiTrackingEnabled?: boolean;   // ⭐️ 개인정보 보호 / 제3자 트래커 및 분석 스크립트 차단 (기본값: true)
  adBlockEnabled?: boolean;        // ⭐️ 웹 콘텐츠 필터링 / 클린 브라우징 모드 (기본값: false, 심사 안전 분리 운영)
  autoSkipAds?: boolean;           // ⭐️ 미디어 재생 연속성 최적화 (기본값: false, 심사 안전 분리 운영)
  blockAppRedirects?: boolean;     // ⭐️ 외부 앱 강제 이동 차단 (기본값: true)
  clipboardDetection?: boolean;    // ⭐️ 클립보드 유튜브 링크 감지 (기본값: true)
  blockShorts?: boolean;           // ⭐️ 유튜브 쇼츠(Shorts) 숨김 및 차단 (기본값: false)
  blockRecommended?: boolean;      // ⭐️ 홈 피드 및 추천 영상 숨김 (도파민 방지, 기본값: false)
  blockDistractions?: boolean;     // ⭐️ 댓글 및 주의 분산 요소 숨김 (기본값: false)
  backgroundAudio?: boolean;       // ⭐️ 백그라운드 오디오 재생 유지 (기본값: true)
  autoPipEnabled?: boolean;        // ⭐️ 브라우저 자동 PiP(화면 속 화면, 기본값: true)
  desktopMode?: boolean;           // ⭐️ 데스크톱 사이트 요청 (기본값: false)
  fastBrowsingEnabled?: boolean;   // ⭐️ 고속 브라우징 가속 모드 (DNS Preconnect, 네이티브 캐시, 트래커 조기 차단, 기본값: true)
  addressBarPosition?: AddressBarPosition; // ⭐️ 주소창 / 스마트 바 위치 ('top' | 'bottom', 기본값: 'top')
  browserHandedness?: BrowserHandedness; // 브라우저 주소창 & 미디어독 버튼 배치 손 방향 (기본값: 오른손)
  playerHandedness?: 'right' | 'left'; // ⭐️ 플레이어 최하단 독 L-R 버튼 배치 손 방향 (기본값: 오른손)
  playerBottomBarHeight?: PlayerBottomBarHeight; // ⭐️ 플레이어 최하단 독 높이 (기본값: 'normal')
  playerControlDeckTheme?: PlayerControlDeckTheme; // ⭐️ 플레이어 컨트롤 덱 테마 ('compact': 슬림 기본 | 'spacious': 여유형 오디오 | 'minimal': 초슬림 세로영상)
  mediaSeekSeconds?: MediaSeekSeconds; // ⭐️ 미디어 모드 시간 이동 단위 (기본값: 3)
  rewindThresholdSeconds?: RewindThresholdSeconds; // ⭐️ 스마트 되감기 임계값 (초, 기본값: 0.8) - 이전 구간과 현재구간 이동을 버튼 한 개(|◀)로 대체하는 기능 (다음 구간엔 적용 불가)
  playButtonHoldSpeed?: PlayButtonHoldSpeed; // ⭐️ 중앙 재생/정지 버튼 롱프레스 시 적용할 배속 (0: 끄기, 기본값: 0.8)
  trackSkipHoldDuration?: TrackSkipHoldDuration; // ⭐️ 구간 이동 버튼 롱프레스 시 곡 이동 인식 시간(초, 0: 끄기, 기본값: 0.5)
  showBrowserSimpleBar?: boolean; // ⭐️ 브라우징 하단 미디어 독 상시 표시 (showBrowserPlaybar와 연동)
  showBrowserPlaybar?: boolean;   // ⭐️ 브라우징 하단 미디어 독 표시 (기본값: true)
  blockWebAutoplay?: boolean;     // ⭐️ YouTube 외 일반 웹 HTML5 비디오 자동재생 차단 (기본값: true)
  scrollAutoplay?: boolean;       // ⭐️ 유튜브 피드 스크롤 시 소리와 함께 인라인 자동 재생 (기본값: true)
  blockRotationFullscreen?: boolean; // ⭐️ 화면 회전 시 자동 전체화면/PiP 전환 방지 (기본값: true)

  // ⭐️ 어학 몰입 & 유튜브 알고리즘 역이용 특화 옵션
  browserLearningLang?: BrowserLearningLang; // ⭐️ 학습 목표 언어 ('en' | 'ja' | 'ko' | 'off', 기본값: 'en')
  browserFilterTitles?: boolean;            // ⭐️ 비학습 언어 제목 피드 사전 숨김 (기본값: false)
  browserAutoSkipShorts?: boolean;          // ⭐️ 비학습 언어 쇼츠 초고속 자동 넘기기 (알고리즘 역이용, 기본값: false)
  browserForceOriginalTitles?: boolean;     // ⭐️ 유튜브 자동 번역 제목 무력화 & 현지 원문 유지 (기본값: true)
  browserFilterComments?: boolean;          // ⭐️ 댓글창 비학습 언어 댓글 숨김 (기본값: false)
  browserCcOnly?: boolean;                  // ⭐️ 공식 자막(CC) 지원 영상 우선/강조 (기본값: false)
  browserShortsVoiceOnly?: boolean;         // ⭐️ 쇼츠 음성 감지 필터 (말소리 없는 BGM/단순 영상 자동 스킵, 기본값: true)
  browserShortsFloatingSubtitles?: boolean; // ⭐️ 쇼츠 플로팅 영어 자동자막(ASR HUD) 표시 (기본값: true)
  forceOriginalAudio?: boolean;             // ⭐️ 원본 오디오 우선 (자동 더빙 회피, 브라우저 + 전용 플레이어 공통, 기본값: true)
  preferredAudioLanguage?: PreferredAudioLanguage; // ⭐️ 선호 오디오 언어 우선순위 ('original' | 'en' | 'ja' | 'ko', 기본값: 'original')
  audioLanguageOrder?: AudioLanguageCode[]; // ⭐️ 선호 오디오 언어 우선순위 목록 (기본값: ['original', 'en', 'ko', 'ja'])
  preferredQuality?: PreferredVideoQuality; // ⭐️ 선호 동영상 화질 ('auto' | 'hd720' | 'hd1080', 기본값: 'auto')
  browserLoopRewindSeconds?: number;        // ⭐️ 브라우저 반복 재생 시 종료 선제 되돌림 시간(초, 기본값: 3)
  loopPostWaitSeconds?: number;             // ⭐️ 모든 반복(문장/A-B/전체) 공통: 재생 후 대기시간(초, 기본값: 0=즉시 반복)
  themeMode?: ThemeMode;                    // ⭐️ 테마 모드 ('system' | 'light' | 'dark', 기본값: 'system')
  browserStartPageMode?: BrowserStartPageMode; // ⭐️ 브라우저 시작 화면 ('dashboard' | 'youtube' | 'last_page', 기본값: 'dashboard')
  browserSearchEngine?: BrowserSearchEngine; // ⭐️ 기본 검색 사이트 ('google' | 'naver' | 'yandex')
  browserWebTranslateEnabled?: boolean;     // ⭐️ 웹페이지 보이는 대로 번역 기능 사용 여부 (기본값: true)
  browserAutoTranslateArticles?: boolean;   // ⭐️ 기사 웹페이지 진입 시 스마트폰 내장 엔진으로 자동 번역 (기본값: false)

  // ⭐️ 화면 제스처 & 무선 이어폰 리모컨 커스터마이징
  gestureSettings?: import('./gestures').PlayerGestureSettings;
  earphoneSettings?: import('./gestures').EarphoneRemoteSettings;
}

// ⭐️ YouTube URL Bookmark (유튜브 즐겨찾기)
export interface BookmarkFolderItem {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export interface BookmarkItem {
  id: string;
  youtubeId: string;
  url: string;
  title: string;
  channel?: string;
  category: string;
  notes?: string;
  addedAt: string;
  thumb?: string;
  folderId?: string | null; // ⭐️ 소속 북마크 폴더 ID
}

// ⭐️ 시청 및 학습 히스토리 (History)
export interface HistoryItem {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  duration?: string;
  durationSeconds?: number;
  thumb?: string;
  lastViewedAt: string;
  lastTime?: number; // ⭐️ 마지막 시청 재생 위치 (초)
  localUri?: string; // ⭐️ 로컬 미디어 재생 경로
  mediaType?: 'video' | 'audio'; // ⭐️ 영상 또는 음원
  isLocalMedia?: boolean; // ⭐️ 로컬 파일 여부
  subtitleUri?: string; // ⭐️ 연결된 자막 경로
  subtitleFormat?: 'srt' | 'smi' | 'lrc';
  url?: string; // ⭐️ 원본 웹 주소 (YouTube, Daum, Naver, Yandex 등)
  streamUrl?: string; // ⭐️ 직접 재생 가능한 비디오 스트림 주소 (HLS, MP4 등)
  isLive?: boolean; // ⭐️ 실시간 라이브 스트림 여부
  lyricsText?: string; // ⭐️ 음원 내장 가사 텍스트
  artist?: string; // ⭐️ 아티스트
  album?: string; // ⭐️ 앨범
}

// ⭐️ 보관함/파일함에 저장된 항목 (Exported & Local Media/Subtitles)
export interface FolderItem {
  id: string;              // 폴더 고유 식별자 (e.g. 'folder-1700000000000')
  name: string;            // 폴더 이름 (e.g. '영어 회화')
  parentId: string | null; // 상위 폴더 ID (null이면 루트 최상위)
  createdAt: number;       // 생성 타임스탬프
}

export interface ExportedFileItem {
  id: string;
  fileName: string;
  format: 'txt' | 'csv' | 'pdf' | 'epub' | 'srt' | 'smi' | 'lrc' | 'video' | 'audio';
  fileUri?: string;
  content?: string;
  fileSize?: string;
  createdAt: number; // timestamp
  videoTitle: string;
  channel?: string; // ⭐️ 채널명 / 출처 사이트명
  url?: string; // ⭐️ 원본 웹페이지 URL
  sentenceCount: number;
  sentences?: Sentence[];
  captionQuality?: CaptionQuality;
  isManualCaption?: boolean;
  youtubeId?: string;
  mediaType?: 'video' | 'audio';
  durationSeconds?: number;
  duration?: string;
  pairedSubtitleId?: string;
  pairedSubtitleUri?: string;
  pairedSubtitleFormat?: 'srt' | 'smi' | 'lrc';
  folderId?: string | null; // ⭐️ 소속 폴더 ID (null이면 루트 최상위)
  thumb?: string; // ⭐️ 비디오/미디어 썸네일 URI
  isFavorite?: boolean; // ⭐️ 즐겨찾기 등록 여부
  favoritedAt?: number; // ⭐️ 즐겨찾기 등록 시각
  isLive?: boolean; // ⭐️ 실시간 라이브 스트림 여부
  artist?: string; // ⭐️ 음원 아티스트
  album?: string; // ⭐️ 음원 앨범
  lyricsText?: string; // ⭐️ 음원 가사 텍스트
  audioSpec?: AudioSpecInfo; // ⭐️ 오디오 코덱 / 음질 스펙
}

// ⭐️ 로컬 미디어 플레이리스트 (Local Media Playlist)
export interface LocalPlaylist {
  id: string;              // 'system-favorites' | 'playlist-1700000000000'
  name: string;            // 플레이리스트 제목 (e.g. '즐겨찾기', '영어 쉐도잉')
  isSystem?: boolean;      // true면 시스템 스마트 플레이리스트 (삭제/이름수정 불가)
  fileIds: string[];       // 소속된 파일 ID 목록 (순서 보장)
  createdAt: number;       // 생성 타임스탬프
  updatedAt: number;       // 수정 타임스탬프
}

// ⭐️ 웹 링크 보관함 항목 (Web Video Link Item)
export interface WebLinkItem {
  id: string;              // 'weblink-1700000000000'
  url: string;             // 'https://www.youtube.com/watch?v=...'
  youtubeId?: string;      // 'dQw4w9WgXcQ'
  title: string;           // 비디오 제목
  channelTitle: string;    // 채널명 (폴더 분류 기준)
  channelId?: string;      // 채널 핸들 또는 채널 ID
  duration?: string;       // e.g. '14:20'
  durationSeconds?: number;// 초 단위 길이
  thumb?: string;          // 썸네일 이미지 URI
  streamUrl?: string;      // ⭐️ 추출된 직접 비디오 스트림 주소 (HLS .m3u8, MP4 등)
  addedAt: number;         // 추가 시점 타임스탬프
  folderId?: string | null;// 채널 폴더 ID
  isFavorite?: boolean;    // 즐겨찾기 여부
  favoritedAt?: number;
  lastPlayedAt?: number;
  notes?: string;
  isShorts?: boolean;      // ⭐️ 유튜브 쇼츠 여부
  isLive?: boolean;        // ⭐️ 실시간 라이브 스트림 여부
}

// ⭐️ 웹 링크 채널 폴더 (Channel Folder - 자동 생성 및 분류)
export interface WebChannelFolder {
  id: string;              // 'channel-1700000000000'
  name: string;            // 채널 이름 (e.g. 'BBC Learning English')
  channelId?: string;
  createdAt: number;
  isPinned?: boolean;      // ⭐️ 채널 상단 고정 여부
  pinnedAt?: number;       // ⭐️ 상단 고정 시각
}

// ⭐️ 웹 브라우저 방문 히스토리 (일반 웹페이지 탐색 기록)
export interface BrowserHistoryItem {
  id: string;              // 'bhistory-1700000000000-xyz'
  url: string;             // 방문 URL
  title: string;           // 페이지 제목
  domain: string;          // 도메인 (예: naver.com, youtube.com)
  visitedAt: number;       // 방문 일시 타임스탬프
}

// ⭐️ 플레이어 곡 반복 모드 (3단계: 전체 순차 재생(기본) → 1곡 100회 반복 → 셔플)
// - BrowserLoopMode(1/10/100)는 브라우저 문장 반복 카운트용과 분리
export type PlayerLoopMode = 'all' | '100x' | 'shuffle';

// ⭐️ 플레이어 재생목록(연속 재생) 큐 항목 (유튜브 또는 로컬 미디어)
export interface PlayerQueueItem {
  youtubeId?: string;      // 유튜브 영상 ID (유튜브 항목)
  localId?: string;        // 로컬 미디어 파일 ID (로컬 항목)
  localUri?: string;       // ⭐️ 웹/로컬 미디어 직접 스트림/파일 URI
  title: string;
  channelTitle?: string;
  duration?: string;
  durationSeconds?: number;
  thumb?: string;
  mediaType?: 'video' | 'audio'; // ⭐️ 로컬 항목 표시용 (오디오/비디오)
  url?: string; // ⭐️ 원본 웹페이지 URL
  streamUrl?: string; // ⭐️ 직접 재생 가능한 비디오 스트림 주소
  isShorts?: boolean; // ⭐️ 유튜브 쇼츠(세로 영상) 여부
  isLive?: boolean; // ⭐️ 실시간 라이브 스트림 여부
}

// ⭐️ 플레이어 재생목록 큐 상태 (index = 현재 재생 중 항목)
export interface PlayerQueueState {
  name: string;
  items: PlayerQueueItem[];
  index: number;
}

export type RepeatMode = 'off' | 'all';
export type BrowserLoopMode = 'once' | '10x' | '100x' | 'off';
// ⭐️ 브라우저(웹) 영상 반복 모드: 1곡 무한 루프 ↔ 사이트 기본 재생
// - 'off': 사이트 및 브라우저 기본 동작 유지 (유튜브 자체 연속재생/쇼츠루프 등 미간섭, 기본값)
// - '100x': 단일 영상 무한 루프 (1을 둘러싼 루프 아이콘)
export type BrowserPlaybackMode = '100x' | 'off' | 'once';
export type SubtitleDisplayState = 'off' | 'on' | 'blur';
export type SubtitleLanguage = 'original' | 'translation';
export type SubtitleMode =
  | 'dual'
  | 'en'
  | 'ko'
  | 'blur'
  | 'hidden'
  | 'original-on-translation-blur'
  | 'original-blur-translation-on'
  | 'original-off-translation-blur'
  | 'original-blur-translation-off';

export type SubtitleCardHeightPreset = 'compact' | 'standard' | 'expanded' | 'large';

export const SUBTITLE_CARD_HEIGHTS: Record<SubtitleCardHeightPreset, number> = {
  compact: 56,   // 1줄 모드
  standard: 88,  // 2줄 모드 (기본값)
  expanded: 136, // 3줄 모드
  large: 192,    // 4줄 모드 (최대)
};

export const SUBTITLE_CARD_HEIGHT_OPTIONS: { key: SubtitleCardHeightPreset; label: string }[] = [
  { key: 'standard', label: '2줄' },
  { key: 'expanded', label: '3줄' },
  { key: 'large', label: '4줄' },
];

export type AppScreen = 'home' | 'browser' | 'split' | 'player' | 'bookmarks' | 'review' | 'library' | 'webLibrary' | 'sentenceBookmarks' | 'settings';

export type BrowserContentType = 'vod' | 'live' | 'article' | 'web';

export interface PageContentInfo {
  contentType: BrowserContentType;
  title?: string;
  url?: string;
  hasVideo?: boolean;
  isLive?: boolean;
  currentTime?: number;
  duration?: number;
  isArticle?: boolean;
  articleText?: string;
  articleParagraphs?: string[];
}

export interface DetectedVideoInfo {
  videoId: string;
  title: string;
  currentTime: number;
  channel?: string;
  isShorts?: boolean;
  isEnglish?: boolean;
  origLang?: string | null;
  videoSrc?: string;
  thumb?: string;
  duration?: string;
  durationSeconds?: number;
  url?: string;
  isLive?: boolean;
  hasCaptions?: boolean;
  sentences?: Sentence[];
  captionQuality?: CaptionQuality;
  isManualCaption?: boolean;
}

// ⭐️ 로컬 DB/캐시에 저장된 구독 채널 항목
export interface CachedSubscriptionChannel {
  handle: string; // e.g. '@EnglishwithLucy'
  name?: string;   // e.g. 'English with Lucy'
  avatar?: string;
  cachedAt?: number;
}

// ⭐️ 브라우저 탭 관리 (Multi-tab management)
export interface BrowserTab {
  id: string;
  url: string;
  title: string;
  createdAt: number;
  previewImage?: string; // ⭐️ Yandex 스타일 마지막 화면 캡처 스크린샷 로컬 URI
  lastScrollY?: number; // ⭐️ 가상 탭 세션 복원용 스크롤 Y 좌표 (pt)
  lastCurrentTime?: number; // ⭐️ 동영상 시청 중 탭 전환 시 재생 시점 (초)
}

// ⭐️ Brave 스타일 브라우저 재생 큐
export interface BrowserPlaylistItem {
  id: string;
  videoId: string;
  url: string;
  /** ⭐️ 실제 비디오 미디어 스트림 주소 (.m3u8 또는 .mp4). Yandex/VK/일반 웹 등에서 추출된 주소 */
  streamUrl?: string;
  title: string;
  channel?: string;
  thumb?: string;
  durationSeconds?: number;
  addedAt: number;
  /** 소속 폴더 ID (없으면 기본 폴더 '플레이리스트') */
  folderId?: string;
}

// ⭐️ Brave 스타일 플레이리스트 폴더
export interface BrowserPlaylistFolder {
  id: string;
  name: string;
  createdAt: number;
}

export type BrowserSearchEngine = 'google' | 'naver' | 'yandex';

export interface SpeedDialItem {
  id: string;
  title: string;
  url: string;
  icon?: string;
  badge?: string;
  category?: 'search' | 'media' | 'learn' | 'news' | 'community' | 'custom';
  isHome?: boolean;
}

/**
 * ⭐️ 브라우저 대시보드(New Tab Page) 및 원격 설정 관련 타입 정의
 */

export type BrowserStartPageMode = 'dashboard' | 'youtube' | 'google' | 'naver' | 'last_page';

export type NoticeType = 'tip' | 'notice' | 'update';

export interface BrowserHomeNotice {
  id: string;
  type: NoticeType;
  title: string;
  message: string;
  badge?: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
  priority?: number;
  dismissible?: boolean;
}

export interface LifetimeShieldStats {
  totalBlockedCount: number;
  totalSavedSeconds: number;
  lastUpdatedDate: string;
}

export interface RemoteAdblockRules {
  version: number;
  updatedAt: string;
  blockedDomains: string[];
  cosmeticCssSelectors: string[];
  domainFilters?: Record<string, string[]>;
}

export * from './gestures';

// ⭐️ 웹 리소스 일괄 다운로더 타입
export type PageResourceCategory = 'all' | 'media' | 'document' | 'image';

export interface PageResourceItem {
  id: string;
  url: string;
  name: string;
  category: 'media' | 'document' | 'image';
  extension: string;
  sizeBytes?: number;
  thumbnailUrl?: string;
  isWebP?: boolean;
}

export interface PageResourcesDetectedEvent {
  type: 'PAGE_RESOURCES_DETECTED';
  resources: PageResourceItem[];
  cookies?: string;
  pageUrl: string;
  pageTitle?: string;
}


