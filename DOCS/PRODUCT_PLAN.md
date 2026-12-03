# Podcast Books (`podcast_books`) 제품 기획서

> **한 줄 정의**: 브라우징·임의 URL 등록·로컬 파일 없이, **팟캐스트식 목적별·교재형 유튜브 피드**와 검증된 **정밀 루프·쉐도잉 플레이어**를 모바일과 웹앱으로 함께 제공하는 무료 영어 훈련 서비스

---

## 1. 배경 및 문제 정의

### 1.1 기존 시장의 두 가지 공백
1. **기존 유튜브 어학 앱의 한계**
   - 대부분 “URL 붙여넣기” 또는 “아무 유튜브 브라우징” 방식이라, 앱을 켰을 때 학습자가 뭘 봐야 할지 막막하고(빈 화면 마찰), 인앱 브라우저는 쇼츠·추천 알고리즘·광고 등 산만한 요소와 웹 DOM 유지보수 비용을 유발한다.
2. **목적별 영어 학습 큐레이션 부재**
   - 유튜브에는 출판사·강사·뉴스 채널의 양질의 영어 학습 시리즈가 많지만, 일반 유튜브 UI에서는 **기초회화·패턴·비즈니스·토익/텝스/수능** 등 학습 목적별로 팟캐스트처럼 차분하게 모아놓고 회차별로 완주·반복하기 어렵다.

- **핵심 해결책**:
  - **100% 유튜브 팟캐스트 피드 전용 (PDF / 로컬 MP3 / 임의 URL 등록 미취급)**: 산만한 웹 탐색, 임의 유튜브 URL 붙여넣기, PDF/MP3 파일 관리 UI를 모두 배제하고 **사전 검증된 유튜브 교재·강의 피드**만 제공한다.
  - **모바일 + 웹앱 병행**: Expo / React Native Web 기반으로 iOS·Android 앱과 데스크톱·모바일 웹앱을 함께 제공한다. (웹 브라우저 CORS 제약을 고려해 웹 자막은 피드 JSON 캐시 또는 경량 자막 프록시 API 연동)
- **플레이어 엔진 재사용 (`../ytlooper`)**: `ytlooper`에서 검증된 네이티브/웹 플레이어(`HybridYouTubePlayer`, `LoopyPlayerView`, 문장 단위 정밀 루프, 0.8x 스마트 반복, 트랙마크, 쉐도잉 녹음, 복습 퀴즈)를 그대로 활용한다.
- **팟캐스트 UI 재사용 (`../podcast`)**: 형제 프로젝트 `../podcast`에 완성된 Apple Podcasts 스타일 화면(`MyHomeScreen`, `HomeScreen`, `ShowDetailScreen`, `LibraryMainScreen`, `SettingsScreen`, `MiniPlayer`)과 `ui_guide.md` / `curation_architecture.md`의 설계 자산·시행착오 교훈을 UI/탐색 뼈대로 적극 참조·이식한다.
- **피드/알고리즘 고도화 집중**: 플레이어와 팟캐스트 UI가 이미 검증돼 있는 만큼, 신규 공수는 **출판사·크리에이터 유튜브 피드 DB 구축·품질 평가·맞춤 큐레이션 알고리즘**에 집중한다.

---

## 2. 제품 포지셔닝 및 타겟 전략

- **핵심 타겟**:
  1. 기초회화·패턴·비즈니스 영어 교재(“무작정 따라하기” 계열 등)로 반복 훈련하려는 직장인·성인 학습자
  2. 토익(TOEIC)·텝스(TEPS)·수능·오픽 등 목적별 리스닝/어휘 집중 훈련자
- **포지셔닝 원칙**:
  - **겉모습(브랜딩 & 피드)**: 100% **팟캐스트식 교재·커리큘럼·목적별 영어 유튜브 훈련 서비스**
  - **콘텐츠 소스**: **오직 검증된 유튜브 영상(`youtubeId`)만 취급** (PDF/로컬 MP3 미취급)

---

## 3. 팟캐스트식 다차원 분류 체계 (Taxonomy)

단일 태그(`초보`, `토익`, `비즈니스`) 혼재를 막기 위해, **Apple Podcasts형 2단 트리(Primary > Subcategory)**와 **속성 코드(Skill, Level)**를 분리하여 DB화한다. (구현 초안: [src/constants/taxonomy.ts](../src/constants/taxonomy.ts))

| Primary Category | Subcategories |
| :--- | :--- |
| **기초 · 어휘 (`FOUNDATIONS`)** | 왕초보 · 발음 (`STARTER_PHONICS`), 핵심 어휘 · 구동사 (`VOCAB_IDIOMS`), 필수 문법 · 구문 (`GRAMMAR_SYNTAX`) |
| **회화 · 패턴 (`SPEAKING`)** | 일상 회화 (`DAILY_CONVERSATION`), 패턴 따라하기 (`PATTERN_DRILL`), 여행 · 상황별 (`TRAVEL_SITUATIONAL`) |
| **비즈니스 (`BUSINESS`)** | 회의 · 오피스 (`BIZ_CONVERSATION`), 이메일 · 발표 (`EMAIL_PRESENTATION`), 직무 · IT 영어 (`TECH_CAREER`) |
| **시험 대비 (`TEST_PREP`)** | 토익 (`TOEIC`), 텝스 (`TEPS`), 수능 · 내신 (`SUNEUNG`), 오픽 · 토스 (`OPIC_TOS`) |
| **뉴스 · 컬처 (`NEWS_CULTURE`)** | 영어 뉴스 (`NEWS_BRIEFING`), 강연 · 팟캐스트 (`TALKS_PODCAST`), 스크린 영어 (`SCREEN_ENGLISH`), 엔터 · 인터뷰 (`ENTERTAINMENT`) |

- **추가 속성 태그**:
  - **스킬 (`SkillCode`)**: `VOCAB`, `PATTERN`, `LISTENING`, `SPEAKING`, `GRAMMAR`
  - **난이도 (`LevelCode`)**: `LV1_STARTER`(입문), `LV2_BASIC`(초급), `LV3_INTERMEDIATE`(중급), `LV4_ADVANCED`(실전)
  - **자동 산출 지표**: `wpm` (분당 단어 수), `durationSeconds`, `captionQuality`, `isManualCaption`, `hasPunctuation`, `embeddable`

---

## 4. 핵심 데이터 모델 (Show → Episode → PDF)

팟캐스트 구조와 동일하게 **출판사/채널 → 교재/시리즈(`BookShow`) → 개별 강의/트랙(`BookEpisode`)** 3계층으로 관리한다. (타입 정의: [src/types/feed.ts](../src/types/feed.ts))

- **`Publisher`**: 출판사/교육 크리에이터 마스터 (`youtubeChannelId`, `siteUrl`, `rssUrl`, `partnershipStatus`)
- **`BookShow`**: 교재 1권 또는 유튜브 재생목록 단위 (`primaryCategory`, `subCategory`, `skills`, `level`, `defaultPdf`, `bookPurchaseUrl`, `isSponsored`)
- **`BookEpisode`**: 개별 영상 또는 오디오 트랙
  - `sourceType`: `'youtube' | 'podcast_rss_mp3' | 'local_mp3'`
  - `pdf`: 에피소드별 연결 학습지/단어장 PDF (`remoteUrl` 또는 사용자 로컬 첨부 `localUri`)
  - 품질 메타데이터: `embeddable`, `captionQuality`, `isManualCaption`, `hasPunctuation`, `wpm`, `qualityScore`

---

## 5. 핵심 사용자 경험 (Apple Podcasts UI 기반 4-Tab)

영어 교재·강의 채널이 대부분 **시리즈(`Show`) → 여러 에피소드(`Episode`)** 구조이므로, 유튜브 UI가 아닌 **Apple Podcasts UI를 그대로 차용한 차분한 iOS 네이티브 서재 구조**로 설계한다.

> **UI 디자인 절대 원칙 (Apple iOS 순정 테마)**:
> - **순정 iOS 미학**: Large Title(`34pt` Bold), 본문 `17pt`, 최소 `12pt` 이상 정수 폰트만 사용 (**작은 폰트 절대 금지**).
> - **Zero Filler Copy**: 복잡한 설명문, 부연 서브텍스트, 툴팁, 장식용 칩 나열을 **절대 금지**하고 핵심 단어/1줄 메타만 노출한다.
> - **순정 컴포넌트 & 여백**: Apple Podcasts 스타일 정사각 커버 아트, `StyleSheet.hairlineWidth` 구분선, `44×44pt` 이상 터치 타겟, 바텀 시트(`slide`) 및 순정 액션 시트를 사용한다.

### 5.1 하단 독 메뉴 (`홈 - 탐색 - 보관함 - 설정`) & 미니 플레이어
- **탭 바 바로 위 고정 미니바 (`BooksMiniPlayer`)**: 탭하면 풀스크린 `LoopyPlayerView`가 열림. (PC 웹에서는 사이드바 + 최대 콘텐츠 폭 레이아웃 병행)
1. **`홈` (Apple Podcasts ‘홈/지금 듣기’ 모델)**
   - **이어서 학습하기**: 가장 최근에 듣던 에피소드(현재 문장/남은 시간) & 다음 Unit 자동 연결
   - **맞춤 추천 섹션**: 내 목표 일치 시리즈, **유사 카테고리 교차 추천**, 5분 스낵 패턴, 다음 단계 스텝업
   - **오늘의 복습 카드**: 저장한 문장/루프 빠른 복습 진입
2. **`탐색` (Apple Podcasts ‘둘러보기’ 모델)**
   - 최상단 iOS 검색 바 (시리즈·출판사·키워드 통합 검색)
   - `PODCAST_TAXONOMY` 기반 카테고리 그리드 및 출판사/저자별 채널 탐색
3. **`보관함` (Apple Podcasts ‘보관함’ + 어학 학습함 통합)**
   - 팔로우한 유튜브 시리즈 목록
   - **저장한 문장 · 구간 루프 · 복습 퀴즈(`ReviewScreen`)** 통합 관리
4. **`설정`**
   - 학습 목표/난이도 재설정(추천 피드 기준), 재생·루프 기본값(배속, 반복 횟수 등), 자막/번역, Pro/백업, 선택적 유튜브 계정 연결

### 5.2 시리즈 상세 (`ShowDetail`) & 전용 플레이어 (`LoopyPlayerView`)
- **시리즈 상세 화면 (채널 홈 + 에피소드 리스트)**: 정사각형 교재 커버 + 제목 + 출판사/저자 + `[팔로우]` + `[처음부터/최신순]` + 에피소드 리스트(길이·자막·진도율 모노톤 메타)
- **전용 플레이어**:
  - 기존 `ytlooper` 루프/자막/쉐도잉/트랙마크 엔진 100% 유지

---

## 6. 피드 관리, 품질 평가 및 알고리즘 고도화 전략

### 6.1 기술·저작권 안전 원칙
1. **음원/영상 무단 재호스팅 금지**:
   - 초기 피드는 **유튜브 공식 채널 공개 영상(임베드)**과 **공개 영어 교육 팟캐스트 RSS**로만 구성한다.
   - 출판사 사이트의 무료 MP3는 초기에는 **사용자가 직접 받은 ZIP/파일을 앱에 불러오는 편의 기능**으로 풀고, 정식 제휴 이후 출판사 승인 공식 URL을 피드에 연결한다.
2. **InnerTube 의존도 최소화 및 폴백**:
   - **재생**: `RealYouTubePlayer`(공식 YouTube IFrame) 폴백을 항상 유지하고, `remoteConfig` 플래그로 직접 스트림 추출(`fetchStreamUrl`)을 원격 제어(Kill Switch)할 수 있게 둔다. (Google Play 정책 대응 포함)
   - **자막**: 수동 URL 추가 시 InnerTube + `timedtext` 폴백을 유지하되, 피드/수집 검증 단계에서 자막 품질을 사전 판별해 둔다.

### 6.2 자동 검증 · 맞춤 큐레이션 알고리즘 3단계 로드맵
- **Phase 1 (수집·품질 게이트 자동화)**:
  - 출판사 채널·재생목록 마스터를 두고 수집 CLI 스크립트가 `embeddable === true`, 수동 자막/구두점 유무, `wpm`, 영상 길이를 자동 평가해 `qualityScore` 산출.
  - 주 1회 헬스체크로 삭제·비공개·임베드 차단 영상 자동 비노출.
- **Phase 2 (로컬 규칙 + 유사 카테고리 교차 추천 엔진 — `feedRanker.ts`)**:
  - 온보딩에서 선택한 목적(`SubCategoryCode`)·난이도(`LevelCode`)와 영상의 `qualityScore`·`wpm`·길이를 조합해 초기 피드 랭킹 제공.
  - **유사 카테고리 매트릭스**: 예) `TOEIC` → `BIZ_CONVERSATION`·`VOCAB_IDIOMS` 추천, `PATTERN_DRILL` → `DAILY_CONVERSATION`·`TRAVEL_SITUATIONAL` 추천, `STARTER_PHONICS` → 입문/저속(`wpm`) 패턴 영상 추천.
  - **로컬 행동 가중치 & 스텝업**: 팔로우·완주·문장 북마크·수동 추가 URL 키워드로 관심 벡터를 실시간 보정하고, 현재 레벨 시리즈 다수 완주 시 다음 레벨(`+1`) 콘텐츠를 자동 제안.
- **Phase 3 (행동 데이터 기반 협업 필터링 고도화)**:
  - 익명화된 학습 지표(완주율, 문장 반복 횟수, 북마크 빈도, 유저가 수동으로 많이 추가하는 인기 영상 ID)를 집계해 랭킹 및 “이 교재를 본 학습자가 다음으로 구독한 시리즈” 추천 고도화.

---

## 7. 비즈니스 및 출판사·저자 협업 모델

1. **무료 배포로 학습자 모수(MAU) 확보 (모바일 + 웹앱)**
   - 기본 피드 학습, 구간 반복, 유튜브 에피소드 재생은 무료 제공 → 높은 체류 시간과 웹 검색/공유 유입 확보.
2. **출판사 · 저자 윈윈 협업**
   - **공식 교재 피드 / 스폰서드 추천**: 신간 교재, 공식 유튜브 강좌, 도서 구매 링크를 학습 맥락에 맞춰 자연스럽게 노출(광고·제휴 수익).
3. **B2C 프리미엄 확장 (선택)**
   - 무제한 쉐도잉 비교, 클라우드 진도 동기화 등 심화 학습 기능을 Pro로 확장 가능.

---

## 8. 개발 마일스톤

1. **M1. 듀얼 코어 이식 (`../podcast` UI + `../ytlooper` 플레이어/어학 엔진)**
   - `../podcast`에서 4탭 네비게이션·`MyHomeScreen`·`HomeScreen`·`ShowDetailScreen`·`Library`·`SettingsScreen`·`MiniPlayer` UI 뼈대 이식
   - `../ytlooper`에서 브라우저 모듈을 제외한 플레이어·자막·복습·PDF 뷰어 코어 이식 ([MIGRATION_CHECKLIST.md](./MIGRATION_CHECKLIST.md) 참조)
2. **M2. 팟캐스트형 피드 탐색 & 수동 URL/MP3 ZIP 입수**
   - `PODCAST_TAXONOMY` 기반 피드 화면, `CuratedCatalogFeed` 로더, URL/재생목록/Share Intent/MP3 ZIP Import 구현
3. **M3. 교재 특화 UX (인앱 PDF 분할/탭 + Gap 모드 + 회독 트래커)**
   - 플레이어 내 교재 PDF 뷰어 연동, 시리즈별 정렬(`처음부터`/`최신순`) 및 진도/회독 관리
4. **M4. 피드 수집·자동 평가 파이프라인 & `feedRanker` 고도화**
   - 출판사 채널/재생목록 수집, 자막·WPM·임베드 헬스체크 CLI 자동화 및 유사 카테고리 교차 추천 적용
