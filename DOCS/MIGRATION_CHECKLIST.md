# 듀얼 이식 체크리스트 (`../podcast` UI + `../ytlooper` 어학 플레이어)

`ytlooper_books`는 두 형제 프로젝트의 강점을 결합하여 구성합니다.
- **UI · 네비게이션 · 팟캐스트 탐색 골격**: `/home/kang/react-native/podcast`
- **유튜브/로컬 재생 · 정밀 루프 · 자막 · 쉐도잉 · 복습 · PDF 뷰어**: `/home/kang/react-native/ytlooper`

---

## 0. `../podcast`에서 참조/이식할 Apple Podcasts UI 모듈

- **디자인 & 아키텍처 가이드**:
  - `../podcast/ui_guide.md` (Light-First 모노톤 컬러, 타이포 스케일, 44×44pt 터치, 칩 나열 금지 등 HIG 규칙)
  - `../podcast/curation_architecture.md` (단일 통합 그리드, 문자열 추측 분류기 한계 교훈, 시리즈별 정렬/번역 캐시 등)
- **네비게이션 & 화면 골격**:
  - `../podcast/App.tsx` (4탭 BottomTabNavigator + 탭별 NativeStackNavigator + `MiniPlayer` / `FullPlayerModal` 동선)
  - `../podcast/src/screens/MyHomeScreen.tsx`, `../podcast/src/screens/myHome/MyHomeScreenContent.tsx` (`홈` 탭)
  - `../podcast/src/screens/HomeScreen.tsx`, `../podcast/src/screens/home/` (`탐색` 탭)
  - `../podcast/src/screens/show/ShowDetailScreen.tsx`, `../podcast/src/screens/episode/EpisodeDetailScreen.tsx` (시리즈/에피소드 상세)
  - `../podcast/src/screens/library/LibraryMainScreen.tsx`, `LibraryShowsScreen.tsx`, `LibraryLatestScreen.tsx`, `LibrarySavedScreen.tsx`, `LibraryDownloadsScreen.tsx` (`보관함` 탭)
  - `../podcast/src/screens/SettingsScreen.tsx` (`설정` 탭)
- **공통 UI 컴포넌트 & 큐레이션 서비스**:
  - `../podcast/src/components/MiniPlayer.tsx`, `../podcast/src/components/BottomSheet.tsx`
  - `../podcast/src/components/player/MiniPlayerControls.tsx`, `MiniPlayerMeta.tsx`, `MiniPlayerProgressBar.tsx`
  - `../podcast/src/services/curatedService.ts`, `curationPluginService.ts` (큐레이션 피드 구조 참조)
  - *(참고)* `../podcast/src/services/rss/` — 추후 영어 교육용 공개 팟캐스트 RSS 직결 연동 시 재사용 가능

---

## 1. `../ytlooper`에서 그대로 가져갈 어학/플레이어 모듈 (재사용 핵심)

### 1.1 재생 · 플레이어 UI (`src/components/`)
- `HybridYouTubePlayer.tsx`, `HybridYouTubePlayer.native.tsx`, `HybridYouTubePlayer.web.tsx`
  - *주의*: `HybridYouTubePlayer.native.tsx` 내부의 `BrowserPlaylistCacheService` 참조만 제거하거나 범용 오프라인 캐시 서비스로 교체
- `RealYouTubePlayer.tsx`, `RealYouTubePlayer.native.tsx`, `RealYouTubePlayer.web.tsx`
- `LoopyPlayerView.tsx`, `LoopyPlayerView.styles.ts`, `LoopyFullscreenHUD.tsx`
- `src/components/player/` 전체 (`PlayerContext`, `PlayerControlDeck`, `PlayerSubtitleOverlay`, `PlayerQueueTrackmarkModal` 등)
- `SeekBar.tsx`, `SpeedPickerModal.tsx`, `RepeatCountPickerModal.tsx`, `SubtitleModeModal.tsx`, `VideoGestureController.tsx`, `ScreenActionHud.tsx`, `NowPlayingMiniBar.tsx`, `NowPlayingMiniBarContainer.tsx`

### 1.2 학습 · 라이브러리 · 복습 · PDF 뷰어 (`src/components/`)
- `FileViewerModal.tsx` (인앱 `PdfViewer` 포함 — 교재 PDF 통합 핵심)
- `ReviewScreen.tsx`, `src/components/review/`
- `BookmarkScreen.tsx`, `src/components/bookmark/`
- `src/components/sentenceBookmarks/`
- `LibraryScreen.tsx`, `LibraryScreen.styles.ts`, `LibrarySortModal.tsx`, `LibraryFileDetailsModal.tsx`, `libraryUtils.ts`, `src/components/library/` (로컬 MP3 / 교재 폴더 관리용 — 웹 플레이리스트 모달 등 불필요한 부분만 정리)
- `ExportModal.tsx`, `OnboardingModal.tsx`, `PaywallModal.tsx`
- `SettingsModal.tsx`, `SettingsContent.tsx`, `src/components/settings/` (`SettingsBrowserTab.tsx`만 제외)
- *(선택)* `YouTubeLoginModal.tsx`, `YouTubeLoginModal.native.tsx`, `YouTubeLoginModal.web.tsx` (설정 내 선택적 계정 연결 안전망으로 유지 여부 결정)

### 1.3 플레이어 · 학습 훅 (`src/hooks/`)
- `src/hooks/player/` 전체 (`usePlayerLoopEngine.ts`, `usePlayerPlayback.ts`, `usePlayerQueue.ts`, `usePlayerSentenceNav.ts`, `useLocalMediaPlayback.ts`, `useRemoteMediaPlayback.ts` 등)
- `usePlayerWorkflow.ts`, `usePlayerGestures.ts`, `usePlayerLayoutMetrics.ts`, `usePlayerOrientation.ts`, `usePlayerToast.ts`
- `useSubtitleWorkflow.ts`, `useTranslationWorkflow.ts`, `useTrackmarks.ts`, `useTimerWorkflow.ts`, `useVolumeControl.ts`
- `useShareIntentHandler.ts`, `useMediaImporter.ts`, `useMediaActions.ts`, `useAudiobookWorkflow.ts`, `useLibraryTreeState.ts`, `useLibrarySubtitleOpener.ts`, `useLibraryMediaThumbnails.ts`
- `useAppStorage.ts`, `useAppOrientation.ts`, `useAppModalState.ts`

### 1.4 순수 어학 · 미디어 코어 (`src/core/`)
- 자막/문장 처리: `sentenceSplitter.ts`, `subtitlePipeline.ts`, `subtitleValidator.ts`, `subtitleDisplayMode.ts`, `subtitleStyle.ts`, `srtManager.ts`, `lrcParser.ts`, `smiParser.ts`, `localSubtitleMatcher.ts`, `onDeviceSubtitleGenerator.ts`, `noSubLoopRange.ts`
- 학습/내보내기: `quizEngine.ts`, `recentBookmark.ts`, `scriptExporter.ts`, `trackmarkTimeUtils.ts`
- 오디오/로컬 파일/시스템: `appleMediaPipeline.ts`, `audioMetadataHelper.ts`, `audioSpecHelper.ts`, `localMediaManager.ts`, `localMediaUriResolver.ts`, `fullscreenNotchMetrics.ts`, `gestureSettingsHelper.ts`, `safeHaptics.ts`

### 1.5 서비스 · 테마 · 상수 (`src/services/`, `src/theme/`, `src/constants/`, `src/types/`)
- `src/services/youtube.ts` (자막·메타데이터·검색 추출 코어 + 추후 피드 수집/검증 CLI와 로직 공유 가능)
- `src/services/remoteConfigService.ts` (원격 피드 JSON 동기화 패턴으로 확장 — 내부의 광고차단 필터 관련 로직만 제거)
- `src/services/storage.ts`, `translation.ts`, `recordingTranscription.ts`, `exportService.ts`, `thumbnailService.ts`, `sleepTimerManager.ts`, `timerAlarmService.ts`, `appAudioShareService.ts`, `globalStatus.tsx`
- `src/injectedScripts/youtubePlayerScripts.ts` (`RealYouTubePlayer.native.tsx`가 사용하는 임베드 제어 스크립트만 유지)
- `src/theme/` 전체 (`tokens.ts`, `typography.ts`, `ThemeContext.tsx`, `index.ts`)
- `src/constants/playbackSpeed.ts`, `src/types/gestures.ts`, `src/types/index.ts` (브라우저 전용 타입만 정리)

---

## 2. 제거할 브라우저/웹 관련 모듈 (이식 제외)

- **브라우저 화면 & UI**:
  - `YouTubeBrowserScreen.tsx`, `YouTubeBrowserScreen.native.tsx`, `YouTubeBrowserScreen.web.tsx`, `YouTubeBrowserScreen.styles.ts`
  - `BrowserAddressBar.tsx`, `BrowserAddressBar.styles.ts`, `BrowserQuickNavModal.tsx`, `FloatingBrowserPlaybar.tsx`
  - `src/components/browser/` 전체
  - `src/components/webLibrary/` 전체 (필요 시 URL/링크 저장 패턴만 별도 단순화)
  - `src/components/dock/BrowserDockBar.tsx`, `BottomTwoTierDock.tsx` (새 4탭 네비게이션으로 재구성)
- **브라우저 인젝션**:
  - `src/injectedScripts/braveShieldScripts.ts`, `src/injectedScripts/modules/`, `src/injectedScripts/sources/`
  - `package.json`의 `build:scripts`, `check:scripts`
- **브라우저 훅 & 코어 & 서비스**:
  - `src/hooks/browser/` 전체
  - `src/hooks/useBrowser*.ts` 전체, `useAddressBarSubtitles.ts`, `useFloatingBrowserSubtitles.ts`, `useWebLibraryState.ts`, `useWebResourceDownloader.ts`
  - `src/core/browser*.ts`, `src/core/videoSitePolicy.ts`
  - `src/services/adGuardFilterParser.ts`, `browserHistoryService.ts`, `browserPlaylistCacheService.ts`, `tabPreviewService.ts`, `webResourceDownloadService.ts`, `vimeoService.ts`, `vkVideoService.ts`, `webLinkService.ts`
- **기타 선택 제외 대상**:
  - 웹 기사 리더(`LoopyReaderModal.tsx`, `src/components/reader/`, `src/hooks/reader/`)
  - Wi-Fi 파일 서버(`SmartphoneServerModal.tsx`, `SmartphoneServerModal.styles.ts`, `wifiFileServerService.ts`) — 필요 없으면 제외, 로컬 MP3 전송용으로 원하면 선택 유지

---

## 3. 새로 작성할 모듈 (`ytlooper_books` 전용)

1. **피드 분류 & 스키마**: `src/constants/taxonomy.ts`, `src/types/feed.ts` *(스캐폴딩 완료)*
2. **피드 저장소 & 추천 엔진**: `src/services/catalogFeedService.ts`, `src/core/feedRanker.ts`
3. **피드/시리즈 화면**: `DiscoverScreen.tsx` (카테고리 > 서브카테고리 탐색 + 추천 피드), `ShowDetailScreen.tsx` (시리즈/에피소드 목록 + PDF 열기)
4. **URL & MP3 ZIP 빠른 입수기**: `src/services/bookImporter.ts` (`youtu.be`/`watch`/`playlist` 파싱 + `jszip` MP3 코스 생성)
5. **피드 수집/검증 스크립트**: `scripts/validate-feed.ts` (채널/재생목록 수집 + `embeddable`/자막 품질/`wpm` 자동 산출)
