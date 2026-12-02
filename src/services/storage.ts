import AsyncStorage from '@react-native-async-storage/async-storage';
import { WordItem, SavedLoop, AudiobookHistoryItem, AppSettings, BookmarkItem, BookmarkFolderItem, Trackmark, SentenceBookmark, HistoryItem, ExportedFileItem, FolderItem, CachedSubscriptionChannel, SpeedDialItem, BrowserSearchEngine, BrowserTab, BrowserPlaylistItem, BrowserPlaylistFolder, PlayerQueueState, LocalPlaylist, WebLinkItem, WebChannelFolder, LifetimeShieldStats, BrowserStartPageMode, DEFAULT_GESTURE_SETTINGS, DEFAULT_EARPHONE_SETTINGS } from '../types';

const BROWSER_SEARCH_ENGINES: { id: BrowserSearchEngine; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'naver', label: '네이버' },
  { id: 'yandex', label: '얀덱스' },
];
const DEFAULT_BROWSER_SEARCH_ENGINE: BrowserSearchEngine = 'google';
const DEFAULT_SPEED_DIALS: SpeedDialItem[] = [];

// ⭐️ 이전 버전의 기본 스피드 다이얼 (사용자가 수정하지 않은 경우에만 새 기본값으로 1회 교체)
const LEGACY_DEFAULT_SPEED_DIAL_IDS_V1 = [
  'naver', 'chzzk', 'chzzk-clips', 'youtube', 'reddit', 'google', 'naver-news',
  'brunch', 'ted', 'soop', 'dcinside', 'x', 'wikipedia', 'cambridge', 'bbc', 'vimeo'
];
const LEGACY_DEFAULT_SPEED_DIAL_IDS_V2 = ['youtube', 'google', 'naver'];
const LEGACY_DEFAULT_SPEED_DIAL_IDS_V3 = ['youtube', 'ted', 'vimeo', 'archive', 'naver', 'google'];
const LEGACY_DEFAULT_SPEED_DIAL_IDS_V4 = ['youtube', 'yandex-video', 'ted', 'vimeo', 'archive', 'naver', 'google'];

function isUntouchedLegacySpeedDials(items: SpeedDialItem[]): boolean {
  if (items.length === LEGACY_DEFAULT_SPEED_DIAL_IDS_V1.length) {
    return items.every((item, index) => item.id === LEGACY_DEFAULT_SPEED_DIAL_IDS_V1[index]);
  }
  if (items.length === LEGACY_DEFAULT_SPEED_DIAL_IDS_V2.length) {
    return items.every((item, index) => item.id === LEGACY_DEFAULT_SPEED_DIAL_IDS_V2[index]);
  }
  if (items.length === LEGACY_DEFAULT_SPEED_DIAL_IDS_V3.length) {
    return items.every((item, index) => item.id === LEGACY_DEFAULT_SPEED_DIAL_IDS_V3[index]);
  }
  if (items.length === LEGACY_DEFAULT_SPEED_DIAL_IDS_V4.length) {
    return items.every((item, index) => item.id === LEGACY_DEFAULT_SPEED_DIAL_IDS_V4[index]);
  }
  return false;
}

const KEYS = {
  VOCAB: 'loopy_vocab_words',
  SAVED_LOOPS: 'loopy_saved_loops',
  BOOKMARKS: 'loopy_youtube_bookmarks',
  BOOKMARK_FOLDERS: 'loopy_bookmark_folders',
  TRACKMARKS: 'loopy_trackmarks',
  SENTENCE_BOOKMARKS: 'loopy_sentence_bookmarks',
  HISTORY: 'loopy_watch_history',
  AUDIOBOOK_HISTORY: 'loopy_audiobook_history',
  EXPORTS: 'loopy_exported_files',
  FOLDERS: 'loopy_folders',
  SETTINGS: 'loopy_settings',
  IS_PRO: 'loopy_is_pro',
  RECENT_SEARCHES: 'loopy_recent_searches',
  BROKEN_CHANNELS: 'loopy_broken_channels',
  CACHED_SUBSCRIPTIONS: 'loopy_cached_subscriptions',
  UNSUBSCRIBED_BACKUP: 'loopy_unsubscribed_backup',
  HAS_SEEN_ONBOARDING: 'loopy_has_seen_onboarding',
  SPEED_DIALS: 'loopy_browser_speed_dials',
  BROWSER_HOMEPAGE: 'loopy_browser_homepage',
  BROWSER_SEARCH_ENGINE: 'loopy_browser_search_engine',
  BROWSER_TABS: 'loopy_browser_tabs',
  BROWSER_ACTIVE_TAB_ID: 'loopy_browser_active_tab_id',
  BROWSER_PLAYLIST: 'loopy_browser_playlist',
  BROWSER_PLAYLIST_FOLDERS: 'loopy_browser_playlist_folders',
  PLAYER_QUEUE: 'loopy_player_queue',
  PLAYER_WEB_QUEUE: 'loopy_player_web_queue',
  PLAYER_LOCAL_QUEUE: 'loopy_player_local_queue',
  PLAYER_QUEUE_MODE: 'loopy_player_queue_mode',
  LOCAL_PLAYLISTS: 'loopy_local_playlists',
  WEB_LINKS: 'loopy_web_links',
  WEB_CHANNELS: 'loopy_web_channels',
  LIFETIME_SHIELD_STATS: 'loopy_lifetime_shield_stats',
  BROWSER_START_PAGE_MODE: 'loopy_browser_start_page_mode',
  DISMISSED_NOTICES: 'loopy_dismissed_notices',
  REMOTE_NOTICES_CACHE: 'loopy_remote_notices_cache',
  REMOTE_ADBLOCK_CACHE: 'loopy_remote_adblock_cache'
};

// ⭐️ Live 등 유튜브 시스템 메뉴 및 비채널 링크 판별
export const isSystemMenuOrTopic = (channel: { handle?: string; name?: string }): boolean => {
  const h = (channel.handle || '').toLowerCase().replace(/[@\s]/g, '');
  const n = (channel.name || '').toLowerCase().trim();
  if (h === 'live' || n === 'live' || n === '라이브' || n === '실시간' || n.includes('실시간')) return true;
  if (h === 'trending' || n === 'trending' || n === '인기' || n.includes('인기 급상승')) return true;
  if (h === 'subscriptions' || h === 'feed' || h === 'channels' || h === 'explore' || h === 'shorts') return true;
  return false;
};

/**
 * 🛡️ 앱스토어 심사 및 배포 분리 운영 정책 (Apple App Store Guideline 2.5.2 / 5.2.2):
 * - 타사 서비스 약관 위배 및 임의 간섭 리젝을 원천 방지하기 위해 초기 설치 기본값을 분리 운영합니다.
 * - 신규 설치 기본값은 false(사용자 직접 활성화 Opt-in)로 안전하게 격리되며,
 *   사용자가 주소창 또는 설정에서 클린 브라우징 모드를 켜면 로컬 스토리지에 영구 보존됩니다.
 */
export const CONTENT_FILTER_DEFAULTS = {
  antiTrackingEnabled: true, // ⭐️ 개인정보 보호 / 제3자 추적기 및 분석 스크립트 차단 (기본 ON)
  adBlockEnabled: false, // ⭐️ 클린 브라우징 모드 (웹 콘텐츠 필터) 기본값: 분리 운영 (기본 OFF)
  autoSkipAds: false,    // ⭐️ 미디어 재생 연속성 최적화 기본값: 분리 운영 (기본 OFF)
};

// ⭐️ 고유한 브라우저 탭 ID 생성 (타임스탬프 + 6자리 랜덤으로 동시 생성 시 충돌 방지)
export function generateUniqueTabId(prefix: string = 'tab'): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${timestamp}_${random}`;
}

const browserTabsListeners = new Set<(tabs: BrowserTab[]) => void>();
const browserActiveTabListeners = new Set<(activeTabId: string | null) => void>();
const sentenceBookmarksListeners = new Set<(bookmarks: SentenceBookmark[]) => void>();

export const StorageService = {
  async getVocabulary(): Promise<WordItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.VOCAB);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveWord(word: Omit<WordItem, 'id'>): Promise<WordItem[]> {
    const list = await this.getVocabulary();
    const exists = list.some(w => w.word.toLowerCase() === word.word.toLowerCase());
    if (!exists) {
      const updated = [{ ...word, id: Date.now() }, ...list];
      await AsyncStorage.setItem(KEYS.VOCAB, JSON.stringify(updated));
      return updated;
    }
    return list;
  },

  async removeWord(id: number): Promise<WordItem[]> {
    const list = await this.getVocabulary();
    const updated = list.filter(w => w.id !== id);
    await AsyncStorage.setItem(KEYS.VOCAB, JSON.stringify(updated));
    return updated;
  },

  async getSavedLoops(): Promise<SavedLoop[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.SAVED_LOOPS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveLoop(loop: Omit<SavedLoop, 'id'>): Promise<SavedLoop[]> {
    const list = await this.getSavedLoops();
    // 동일 영상에서 시작/끝 시간이 0.4초 이내로 겹치는 기존 루프 필터링 (중복 누적 방지)
    const filtered = list.filter(l =>
      !(l.videoId === loop.videoId && Math.abs(l.start - loop.start) < 0.4 && Math.abs(l.end - loop.end) < 0.4)
    );
    const updated = [{ ...loop, id: Date.now() }, ...filtered];
    await AsyncStorage.setItem(KEYS.SAVED_LOOPS, JSON.stringify(updated));
    return updated;
  },

  async updateSavedLoopThumb(id: number, thumbUri: string): Promise<SavedLoop[]> {
    const list = await this.getSavedLoops();
    const updated = list.map(l => (l.id === id ? { ...l, thumb: thumbUri } : l));
    await AsyncStorage.setItem(KEYS.SAVED_LOOPS, JSON.stringify(updated));
    return updated;
  },

  async removeLoop(id: number): Promise<SavedLoop[]> {
    const list = await this.getSavedLoops();
    const updated = list.filter(l => l.id !== id);
    await AsyncStorage.setItem(KEYS.SAVED_LOOPS, JSON.stringify(updated));
    return updated;
  },

  async removeLoops(ids: number[]): Promise<SavedLoop[]> {
    const idSet = new Set(ids);
    const list = await this.getSavedLoops();
    const updated = list.filter(l => !idSet.has(l.id));
    await AsyncStorage.setItem(KEYS.SAVED_LOOPS, JSON.stringify(updated));
    return updated;
  },

  // ⭐️ YouTube Bookmarks (유튜브 주소 즐겨찾기)
  async getBookmarks(): Promise<BookmarkItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BOOKMARKS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveBookmark(item: Omit<BookmarkItem, 'id' | 'addedAt'>): Promise<BookmarkItem[]> {
    const list = await this.getBookmarks();
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const newBm: BookmarkItem = {
      ...item,
      id: `bm-${Date.now()}`,
      addedAt: dateStr,
      thumb: item.thumb || (item.youtubeId && !item.youtubeId.startsWith('web-') ? `https://img.youtube.com/vi/${item.youtubeId}/hqdefault.jpg` : undefined)
    };
    const updated = [
      newBm,
      ...list.filter((b) => {
        if (item.youtubeId && b.youtubeId && !item.youtubeId.startsWith('web-') && !b.youtubeId.startsWith('web-')) {
          return b.youtubeId !== item.youtubeId;
        }
        return b.url !== item.url;
      })
    ];
    await AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(updated));
    return updated;
  },

  async removeBookmark(id: string): Promise<BookmarkItem[]> {
    const list = await this.getBookmarks();
    const updated = list.filter(b => b.id !== id);
    await AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(updated));
    return updated;
  },

  async updateBookmark(id: string, updates: Partial<BookmarkItem>): Promise<BookmarkItem[]> {
    const list = await this.getBookmarks();
    const updated = list.map(b => b.id === id ? { ...b, ...updates } : b);
    await AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(updated));
    return updated;
  },

  // ── ⭐️ 북마크 폴더 관리 ──
  async getBookmarkFolders(): Promise<BookmarkFolderItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BOOKMARK_FOLDERS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveBookmarkFolder(name: string, parentId: string | null = null): Promise<BookmarkFolderItem[]> {
    const list = await this.getBookmarkFolders();
    const newFolder: BookmarkFolderItem = {
      id: `bm-folder-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: name.trim() || '새 폴더',
      parentId,
      createdAt: Date.now(),
    };
    const updated = [...list, newFolder];
    await AsyncStorage.setItem(KEYS.BOOKMARK_FOLDERS, JSON.stringify(updated));
    return updated;
  },

  async removeBookmarkFolder(folderId: string): Promise<{ folders: BookmarkFolderItem[]; bookmarks: BookmarkItem[] }> {
    const folders = await this.getBookmarkFolders();
    const bookmarks = await this.getBookmarks();
    const targetFolderIds = new Set<string>([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of folders) {
        if (f.parentId && targetFolderIds.has(f.parentId) && !targetFolderIds.has(f.id)) {
          targetFolderIds.add(f.id);
          added = true;
        }
      }
    }
    const updatedFolders = folders.filter(f => !targetFolderIds.has(f.id));
    const updatedBookmarks = bookmarks.filter(b => !b.folderId || !targetFolderIds.has(b.folderId));
    await Promise.all([
      AsyncStorage.setItem(KEYS.BOOKMARK_FOLDERS, JSON.stringify(updatedFolders)),
      AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(updatedBookmarks)),
    ]);
    return { folders: updatedFolders, bookmarks: updatedBookmarks };
  },

  // ⭐️ 유튜브 '좋아요 표시한 동영상' (Liked Videos) 일괄 동기화 및 캐싱
  async syncLikedVideos(items: (Partial<BookmarkItem> & { youtubeId: string; title: string })[]): Promise<BookmarkItem[]> {
    if (!items || items.length === 0) return await this.getBookmarks();
    const list = await this.getBookmarks();
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const existingMap = new Map<string, BookmarkItem>();
    list.forEach(b => existingMap.set(b.youtubeId, b));

    const newOrUpdated: BookmarkItem[] = items.map((it, idx) => {
      const existing = existingMap.get(it.youtubeId);
      if (existing) {
        return {
          ...existing,
          title: it.title || existing.title,
          channel: it.channel || existing.channel,
          thumb: it.thumb || existing.thumb,
          category: it.category || existing.category || 'regular'
        };
      }
      return {
        id: `liked-${it.youtubeId}-${Date.now()}-${idx}`,
        youtubeId: it.youtubeId,
        url: it.url || `https://youtu.be/${it.youtubeId}`,
        title: it.title,
        channel: it.channel || '',
        category: it.category || 'regular',
        addedAt: dateStr,
        thumb: it.thumb || `https://img.youtube.com/vi/${it.youtubeId}/hqdefault.jpg`
      };
    });

    const syncedIds = new Set(newOrUpdated.map(v => v.youtubeId));
    const preserved = list.filter(b => !syncedIds.has(b.youtubeId));
    const merged = [...newOrUpdated, ...preserved];

    await AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(merged));
    return merged;
  },

  getDefaultSettings(): AppSettings {
    return {
      oneClickDirectEntry: true, // ⭐️ 영상 기본값: 전용 플레이어로 열기 기본 ON
      autoPronounce: true,
      repeatCount: 5,
      squareCrop: true, // ⭐️ 초기 기본값을 스마트 핏(4:3)으로 설정
      playerDisplayMode: 'smartfit',
      landscapeViewMode: 'immersive', // ⭐️ 가로모드 보기 모드 기본값: 전부 숨김 (몰입 모드)
      controlMode: 'auto',
      timelineSpan: 'auto', // ⭐️ 자막 구간박스 기본 범위 (기본값: 'auto', 아이폰 XS 세로 375pt 기준 ±30s)
      repeatMode: 'off', // ⭐️ 2단계 반복 모드: 기본값 'off'
      isSmartShadowing: false, // ⭐️ 자막 기반 지능형 쉐도잉 기본값 OFF
      autoParseSubtitles: false, // ⭐️ 강의형 영상 자막 자동 파싱 기본값 OFF
      subtitleFontSize: 'medium',
      subtitlePrimaryColor: 'white',
      subtitleSecondaryColor: 'gray',
      subtitleSpacingWide: false,
      subtitleFontFamily: 'pretendard',
      subtitleMode: 'hidden', // ⭐️ 자막 오버레이 기본값 OFF
      targetLanguage: 'ko',
      antiTrackingEnabled: CONTENT_FILTER_DEFAULTS.antiTrackingEnabled,
      adBlockEnabled: CONTENT_FILTER_DEFAULTS.adBlockEnabled,
      autoSkipAds: CONTENT_FILTER_DEFAULTS.autoSkipAds,
      blockAppRedirects: true,
      clipboardDetection: true,
      blockShorts: false,
      blockRecommended: false,
      blockDistractions: false,
      backgroundAudio: true,
      autoPipEnabled: true,
      desktopMode: false,
      fastBrowsingEnabled: true,
      addressBarPosition: 'bottom',
      browserHandedness: 'right',
      playerHandedness: 'right',
      playerControlDeckTheme: 'spacious', // ⭐️ 기본값: 1단계 풀 어학 모드 (웨이브폼/구간/녹음 펼침)
      mediaSeekSeconds: 3,
      rewindThresholdSeconds: 0.8,
      playButtonHoldSpeed: 0.7,
      trackSkipHoldDuration: 0.5,
      showBrowserSimpleBar: true,
      showBrowserPlaybar: true,
      blockWebAutoplay: true,
      scrollAutoplay: true,
      blockRotationFullscreen: true,
      browserLearningLang: 'en',
      browserFilterTitles: false,
      browserAutoSkipShorts: false,
      browserForceOriginalTitles: true,
      browserFilterComments: false,
      browserCcOnly: false,
      browserShortsVoiceOnly: true,
      browserShortsFloatingSubtitles: false,
      forceOriginalAudio: true,
      preferredAudioLanguage: 'original',
      audioLanguageOrder: ['original', 'en', 'ko', 'ja'],
      preferredQuality: 'auto',
      browserLoopRewindSeconds: 0.5,
      loopPostWaitSeconds: 0,
      themeMode: 'system',
      browserStartPageMode: 'dashboard',
      browserSearchEngine: DEFAULT_BROWSER_SEARCH_ENGINE,
      browserWebTranslateEnabled: true,
      browserAutoTranslateArticles: false,
      gestureSettings: DEFAULT_GESTURE_SETTINGS,
      earphoneSettings: DEFAULT_EARPHONE_SETTINGS
    };
  },

  /**
   * ⚡️ 고속 앱 스타트업: 6번의 개별 네이티브 브릿지 호출을 1회의 multiGet으로 압축하여
   * 앱 최초 기동 속도(Cold Start)를 극대화하고 React 렌더링 스래싱을 방지합니다.
   */
  async getInitialAppData(): Promise<{
    savedLoops: SavedLoop[];
    bookmarks: BookmarkItem[];
    bookmarkFolders: BookmarkFolderItem[];
    sentenceBookmarks: SentenceBookmark[];
    exportedFiles: ExportedFileItem[];
    folders: FolderItem[];
    history: HistoryItem[];
    audiobookHistory: AudiobookHistoryItem[];
    settings: AppSettings;
    hasSeenOnboarding: boolean;
    localPlaylists: LocalPlaylist[];
    webLinks: WebLinkItem[];
    webChannels: WebChannelFolder[];
  }> {
    const defaults = this.getDefaultSettings();
    try {
      const pairs = await AsyncStorage.multiGet([
        KEYS.SAVED_LOOPS,
        KEYS.BOOKMARKS,
        KEYS.BOOKMARK_FOLDERS,
        KEYS.SENTENCE_BOOKMARKS,
        KEYS.EXPORTS,
        KEYS.FOLDERS,
        KEYS.HISTORY,
        KEYS.AUDIOBOOK_HISTORY,
        KEYS.SETTINGS,
        KEYS.HAS_SEEN_ONBOARDING,
        KEYS.LOCAL_PLAYLISTS,
        KEYS.WEB_LINKS,
        KEYS.WEB_CHANNELS
      ]);

      const map: Record<string, string | null> = {};
      for (const [k, v] of pairs) {
        map[k] = v;
      }

      const parseJson = (val: string | null | undefined, fallback: any) => {
        if (!val) return fallback;
        try {
          return JSON.parse(val);
        } catch {
          return fallback;
        }
      };

      const settingsRaw = parseJson(map[KEYS.SETTINGS], null);
      const settings = settingsRaw ? { ...defaults, ...settingsRaw } : defaults;

      return {
        savedLoops: parseJson(map[KEYS.SAVED_LOOPS], []),
        bookmarks: parseJson(map[KEYS.BOOKMARKS], []),
        bookmarkFolders: parseJson(map[KEYS.BOOKMARK_FOLDERS], []),
        sentenceBookmarks: parseJson(map[KEYS.SENTENCE_BOOKMARKS], []),
        exportedFiles: parseJson(map[KEYS.EXPORTS], []),
        folders: parseJson(map[KEYS.FOLDERS], []),
        history: parseJson(map[KEYS.HISTORY], []),
        audiobookHistory: parseJson(map[KEYS.AUDIOBOOK_HISTORY], []),
        settings,
        hasSeenOnboarding: map[KEYS.HAS_SEEN_ONBOARDING] === 'true',
        localPlaylists: parseJson(map[KEYS.LOCAL_PLAYLISTS], []),
        webLinks: parseJson(map[KEYS.WEB_LINKS], []),
        webChannels: parseJson(map[KEYS.WEB_CHANNELS], [])
      };
    } catch {
      return {
        savedLoops: [],
        bookmarks: [],
        bookmarkFolders: [],
        sentenceBookmarks: [],
        exportedFiles: [],
        folders: [],
        history: [],
        audiobookHistory: [],
        settings: defaults,
        hasSeenOnboarding: false,
        localPlaylists: [],
        webLinks: [],
        webChannels: []
      };
    }
  },

  async getSettings(): Promise<AppSettings> {
    try {
      const data = await AsyncStorage.getItem(KEYS.SETTINGS);
      if (data) {
        const parsed = JSON.parse(data);
        return {
          ...this.getDefaultSettings(),
          ...parsed
        };
      }
    } catch {}
    return this.getDefaultSettings();
  },

  async getTrackmarks(): Promise<Trackmark[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.TRACKMARKS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveTrackmark(trackmark: Trackmark): Promise<Trackmark[]> {
    const list = await this.getTrackmarks();
    const updated = [trackmark, ...list.filter(t => t.id !== trackmark.id)];
    await AsyncStorage.setItem(KEYS.TRACKMARKS, JSON.stringify(updated));
    return updated;
  },

  async updateTrackmarkThumb(id: number, thumbUri: string): Promise<Trackmark[]> {
    const list = await this.getTrackmarks();
    const updated = list.map(item => (item.id === id ? { ...item, thumb: thumbUri } : item));
    await AsyncStorage.setItem(KEYS.TRACKMARKS, JSON.stringify(updated));
    return updated;
  },

  async removeTrackmark(id: number): Promise<Trackmark[]> {
    const list = await this.getTrackmarks();
    const updated = list.filter(t => t.id !== id);
    await AsyncStorage.setItem(KEYS.TRACKMARKS, JSON.stringify(updated));
    return updated;
  },

  async saveAllTrackmarks(trackmarks: Trackmark[]): Promise<Trackmark[]> {
    await AsyncStorage.setItem(KEYS.TRACKMARKS, JSON.stringify(trackmarks));
    return trackmarks;
  },

  addSentenceBookmarksListener(listener: (bookmarks: SentenceBookmark[]) => void): () => void {
    sentenceBookmarksListeners.add(listener);
    return () => {
      sentenceBookmarksListeners.delete(listener);
    };
  },

  notifySentenceBookmarksChanged(bookmarks: SentenceBookmark[]): void {
    sentenceBookmarksListeners.forEach((fn) => {
      try {
        fn(bookmarks);
      } catch {}
    });
  },

  async getSentenceBookmarks(): Promise<SentenceBookmark[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.SENTENCE_BOOKMARKS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveSentenceBookmark(bookmark: SentenceBookmark): Promise<SentenceBookmark[]> {
    const list = await this.getSentenceBookmarks();
    const alreadyExists = list.some(item =>
      item.videoId === bookmark.videoId &&
      Math.abs(item.start - bookmark.start) < 0.15 &&
      (item.text === bookmark.text || Math.abs(item.end - bookmark.end) < 0.15)
    );

    if (alreadyExists) return list;

    const updated = [bookmark, ...list];
    await AsyncStorage.setItem(KEYS.SENTENCE_BOOKMARKS, JSON.stringify(updated));
    this.notifySentenceBookmarksChanged(updated);
    return updated;
  },

  async removeSentenceBookmark(id: string): Promise<SentenceBookmark[]> {
    const list = await this.getSentenceBookmarks();
    const updated = list.filter(item => item.id !== id);
    await AsyncStorage.setItem(KEYS.SENTENCE_BOOKMARKS, JSON.stringify(updated));
    this.notifySentenceBookmarksChanged(updated);
    return updated;
  },

  async updateSentenceBookmarkThumb(id: string, thumbUri: string): Promise<SentenceBookmark[]> {
    const list = await this.getSentenceBookmarks();
    const updated = list.map(item => (item.id === id ? { ...item, thumb: thumbUri } : item));
    await AsyncStorage.setItem(KEYS.SENTENCE_BOOKMARKS, JSON.stringify(updated));
    this.notifySentenceBookmarksChanged(updated);
    return updated;
  },

  async saveSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
    const updated = { ...current, ...settings };
    await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(updated));
    return updated;
  },

  // ⭐️ 시청 및 학습 히스토리 (History)
  async getHistory(): Promise<HistoryItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.HISTORY);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveHistory(item: Omit<HistoryItem, 'id' | 'lastViewedAt'>): Promise<HistoryItem[]> {
    const list = await this.getHistory();
    const existing = list.find(h => h.youtubeId === item.youtubeId);
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const h = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const dateStr = `${y}.${m}.${d} ${h}:${min}`;
    const newEntry: HistoryItem = {
      ...item,
      id: `hist-${Date.now()}`,
      lastViewedAt: dateStr,
      lastTime: item.lastTime !== undefined ? item.lastTime : (existing?.lastTime ?? 0)
    };
    // 동일 영상 중복 제거 후 최신 항목을 맨 앞에 추가 (최대 30개 보관)
    const updated = [newEntry, ...list.filter(h => h.youtubeId !== item.youtubeId)].slice(0, 30);
    await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(updated));
    return updated;
  },

  async updateHistoryTime(youtubeId: string, time: number): Promise<void> {
    try {
      const list = await this.getHistory();
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const h = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const dateStr = `${y}.${m}.${d} ${h}:${min}`;
      const updated = list.map(item =>
        item.youtubeId === youtubeId ? { ...item, lastTime: Math.round(time), lastViewedAt: dateStr } : item
      );
      await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(updated));
    } catch {}
  },

  async clearHistory(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.HISTORY);
    } catch {}
  },

  async removeHistoryItem(youtubeId: string): Promise<HistoryItem[]> {
    try {
      const list = await this.getHistory();
      const updated = list.filter(item => item.youtubeId !== youtubeId);
      await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  // ⭐️ 최근 오디오북 청취 히스토리 (Audiobook History: iBooks 스타일 책장)
  async getAudiobookHistory(): Promise<AudiobookHistoryItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.AUDIOBOOK_HISTORY);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveAudiobookHistory(item: Omit<AudiobookHistoryItem, 'id' | 'lastViewedAt'>): Promise<AudiobookHistoryItem[]> {
    const list = await this.getAudiobookHistory();
    const existing = list.find(h => h.videoId === item.videoId);
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const h = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const dateStr = `${y}.${m}.${d} ${h}:${min}`;
    const newEntry: AudiobookHistoryItem = {
      ...existing,
      ...item,
      id: `audiobook-${Date.now()}`,
      lastViewedAt: dateStr,
      lastTime: item.lastTime !== undefined ? item.lastTime : (existing?.lastTime ?? 0),
      duration: item.duration || existing?.duration,
      durationSeconds: item.durationSeconds || existing?.durationSeconds,
      sentenceCount: item.sentenceCount !== undefined ? item.sentenceCount : existing?.sentenceCount,
      thumb: item.thumb || existing?.thumb,
      channel: item.channel || existing?.channel,
      title: item.title || existing?.title || '오디오북',
    };
    // 동일 영상 중복 제거 후 최신 항목을 맨 앞에 추가 (최대 10개 보관)
    const updated = [newEntry, ...list.filter(h => h.videoId !== item.videoId)].slice(0, 10);
    await AsyncStorage.setItem(KEYS.AUDIOBOOK_HISTORY, JSON.stringify(updated));
    return updated;
  },

  async updateAudiobookHistoryTime(videoId: string, time: number, durationSeconds?: number, sentenceCount?: number): Promise<AudiobookHistoryItem[]> {
    try {
      const list = await this.getAudiobookHistory();
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const h = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const dateStr = `${y}.${m}.${d} ${h}:${min}`;
      const updated = list.map(item => {
        if (item.videoId === videoId) {
          return {
            ...item,
            lastTime: Math.round(time),
            lastViewedAt: dateStr,
            durationSeconds: durationSeconds || item.durationSeconds,
            sentenceCount: sentenceCount !== undefined ? sentenceCount : item.sentenceCount,
          };
        }
        return item;
      });
      await AsyncStorage.setItem(KEYS.AUDIOBOOK_HISTORY, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  async clearAudiobookHistory(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.AUDIOBOOK_HISTORY);
    } catch {}
  },

  async removeAudiobookHistoryItem(videoId: string): Promise<AudiobookHistoryItem[]> {
    try {
      const list = await this.getAudiobookHistory();
      const updated = list.filter(item => item.videoId !== videoId);
      await AsyncStorage.setItem(KEYS.AUDIOBOOK_HISTORY, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  // ⭐️ 보관함 저장 자막 파일 (Exported Files)
  async getExportedFiles(): Promise<ExportedFileItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.EXPORTS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveExportedFile(item: Omit<ExportedFileItem, 'id' | 'createdAt'>): Promise<ExportedFileItem[]> {
    const list = await this.getExportedFiles();
    const newEntry: ExportedFileItem = {
      ...item,
      id: `export-${Date.now()}`,
      createdAt: Date.now()
    };
    const updated = [newEntry, ...list.filter(f => f.fileName !== item.fileName)];
    await AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updated));
    return updated;
  },

  async removeExportedFile(id: string): Promise<ExportedFileItem[]> {
    const list = await this.getExportedFiles();
    const updated = list.filter(f => f.id !== id);
    await AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updated));
    return updated;
  },

  async removeExportedFiles(ids: string[]): Promise<ExportedFileItem[]> {
    const idSet = new Set(ids);
    const list = await this.getExportedFiles();
    const updated = list.filter(f => !idSet.has(f.id));
    await AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updated));
    return updated;
  },

  async updateExportedFile(id: string, updates: Partial<ExportedFileItem>): Promise<ExportedFileItem[]> {
    const list = await this.getExportedFiles();
    const updated = list.map(f => (f.id === id ? { ...f, ...updates } : f));
    await AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updated));
    return updated;
  },

  // ── 📁 트리형 폴더 관리 (Folder Management) ──
  async getFolders(): Promise<FolderItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.FOLDERS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveFolder(name: string, parentId: string | null = null): Promise<FolderItem[]> {
    const list = await this.getFolders();
    const newFolder: FolderItem = {
      id: `folder-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: name.trim() || '새 폴더',
      parentId,
      createdAt: Date.now(),
    };
    const updated = [...list, newFolder];
    await AsyncStorage.setItem(KEYS.FOLDERS, JSON.stringify(updated));
    return updated;
  },

  async updateFolder(id: string, updates: Partial<FolderItem>): Promise<FolderItem[]> {
    const list = await this.getFolders();
    const updated = list.map(f => (f.id === id ? { ...f, ...updates } : f));
    await AsyncStorage.setItem(KEYS.FOLDERS, JSON.stringify(updated));
    return updated;
  },

  async removeFolder(folderId: string): Promise<{ folders: FolderItem[]; files: ExportedFileItem[] }> {
    const folders = await this.getFolders();
    const files = await this.getExportedFiles();

    // 재귀적으로 하위 모든 폴더 ID 수집
    const targetFolderIds = new Set<string>([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of folders) {
        if (f.parentId && targetFolderIds.has(f.parentId) && !targetFolderIds.has(f.id)) {
          targetFolderIds.add(f.id);
          added = true;
        }
      }
    }

    const updatedFolders = folders.filter(f => !targetFolderIds.has(f.id));
    const updatedFiles = files.filter(f => !f.folderId || !targetFolderIds.has(f.folderId));

    await Promise.all([
      AsyncStorage.setItem(KEYS.FOLDERS, JSON.stringify(updatedFolders)),
      AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updatedFiles)),
    ]);

    return { folders: updatedFolders, files: updatedFiles };
  },

  async moveItems(
    fileIds: string[],
    folderIds: string[],
    targetFolderId: string | null
  ): Promise<{ files: ExportedFileItem[]; folders: FolderItem[] }> {
    const [files, folders] = await Promise.all([
      this.getExportedFiles(),
      this.getFolders(),
    ]);

    const fileIdSet = new Set(fileIds);
    const folderIdSet = new Set(folderIds);

    // 순환 참조 방지: targetFolderId가 이동하려는 folderId나 그 하위 폴더라면 이동 불가
    if (targetFolderId) {
      const getAncestorIds = (fId: string): string[] => {
        const ancestors: string[] = [];
        let curr = folders.find(f => f.id === fId);
        while (curr && curr.parentId) {
          ancestors.push(curr.parentId);
          curr = folders.find(f => f.id === curr!.parentId);
        }
        return ancestors;
      };
      const ancestorsOfTarget = getAncestorIds(targetFolderId);
      for (const fId of folderIds) {
        if (fId === targetFolderId || ancestorsOfTarget.includes(fId)) {
          folderIdSet.delete(fId);
        }
      }
    }

    const updatedFiles = files.map(f => (fileIdSet.has(f.id) ? { ...f, folderId: targetFolderId } : f));
    const updatedFolders = folders.map(f => (folderIdSet.has(f.id) ? { ...f, parentId: targetFolderId } : f));

    await Promise.all([
      AsyncStorage.setItem(KEYS.EXPORTS, JSON.stringify(updatedFiles)),
      AsyncStorage.setItem(KEYS.FOLDERS, JSON.stringify(updatedFolders)),
    ]);

    return { files: updatedFiles, folders: updatedFolders };
  },

  // ── 📑 로컬 미디어 플레이리스트 관리 (Local Playlist Management) ──
  async getLocalPlaylists(): Promise<LocalPlaylist[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.LOCAL_PLAYLISTS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveLocalPlaylists(playlists: LocalPlaylist[]): Promise<LocalPlaylist[]> {
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(playlists));
    return playlists;
  },

  async createLocalPlaylist(name: string, fileIds: string[] = []): Promise<LocalPlaylist[]> {
    const list = await this.getLocalPlaylists();
    const cappedFileIds = fileIds.length > 100 ? fileIds.slice(fileIds.length - 100) : fileIds;
    const newPlaylist: LocalPlaylist = {
      id: `playlist-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: name.trim() || '새 재생목록',
      fileIds: cappedFileIds,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated = [...list, newPlaylist];
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(updated));
    return updated;
  },

  async updateLocalPlaylist(id: string, updates: Partial<LocalPlaylist>): Promise<LocalPlaylist[]> {
    const list = await this.getLocalPlaylists();
    const updated = list.map(p =>
      p.id === id ? { ...p, ...updates, updatedAt: Date.now() } : p
    );
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(updated));
    return updated;
  },

  async deleteLocalPlaylist(id: string): Promise<LocalPlaylist[]> {
    const list = await this.getLocalPlaylists();
    const updated = list.filter(p => p.id !== id);
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(updated));
    return updated;
  },

  async addFilesToLocalPlaylist(playlistId: string, fileIds: string[]): Promise<LocalPlaylist[]> {
    const list = await this.getLocalPlaylists();
    const updated = list.map(p => {
      if (p.id === playlistId) {
        const existingSet = new Set(p.fileIds);
        const toAdd = fileIds.filter(id => !existingSet.has(id));
        const merged = [...p.fileIds, ...toAdd];
        const capped = merged.length > 100 ? merged.slice(merged.length - 100) : merged;
        return {
          ...p,
          fileIds: capped,
          updatedAt: Date.now(),
        };
      }
      return p;
    });
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(updated));
    return updated;
  },

  async removeFileFromLocalPlaylist(playlistId: string, fileId: string): Promise<LocalPlaylist[]> {
    const list = await this.getLocalPlaylists();
    const updated = list.map(p => {
      if (p.id === playlistId) {
        return {
          ...p,
          fileIds: p.fileIds.filter(id => id !== fileId),
          updatedAt: Date.now(),
        };
      }
      return p;
    });
    await AsyncStorage.setItem(KEYS.LOCAL_PLAYLISTS, JSON.stringify(updated));
    return updated;
  },

  async getRecentExportCount(withinHours: number = 24): Promise<number> {
    const list = await this.getExportedFiles();
    const threshold = Date.now() - withinHours * 60 * 60 * 1000;
    return list.filter(f => f.createdAt > threshold).length;
  },

  async isYouTubeLoggedIn(): Promise<boolean> {
    try {
      const val = await AsyncStorage.getItem('loopy_yt_logged_in');
      return val === 'true';
    } catch {
      return false;
    }
  },

  async setYouTubeLoggedIn(loggedIn: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem('loopy_yt_logged_in', loggedIn ? 'true' : 'false');
    } catch {}
  },

  // ⭐️ Liked Videos (좋아요 누른 영상 ID 목록)
  async getLikedVideos(): Promise<string[]> {
    try {
      const data = await AsyncStorage.getItem('loopy_liked_videos');
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async toggleLikeVideo(videoId: string): Promise<{ liked: boolean; list: string[] }> {
    const list = await this.getLikedVideos();
    const isLiked = list.includes(videoId);
    const updated = isLiked ? list.filter(id => id !== videoId) : [...list, videoId];
    await AsyncStorage.setItem('loopy_liked_videos', JSON.stringify(updated));
    return { liked: !isLiked, list: updated };
  },

  // ⭐️ Subscribed Channels (구독 채널 목록)
  async getSubscribedChannels(): Promise<string[]> {
    try {
      const data = await AsyncStorage.getItem('loopy_subscribed_channels');
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async toggleSubscribeChannel(channelName: string): Promise<{ subscribed: boolean; list: string[] }> {
    const list = await this.getSubscribedChannels();
    const isSub = list.includes(channelName);
    const updated = isSub ? list.filter(c => c !== channelName) : [...list, channelName];
    await AsyncStorage.setItem('loopy_subscribed_channels', JSON.stringify(updated));
    return { subscribed: !isSub, list: updated };
  },

  // ⭐️ Recent Searches (최근 검색어)
  async getRecentSearches(): Promise<string[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.RECENT_SEARCHES);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async addRecentSearch(query: string): Promise<string[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    try {
      const list = await this.getRecentSearches();
      const filtered = list.filter(q => q.toLowerCase() !== trimmed.toLowerCase());
      const updated = [trimmed, ...filtered].slice(0, 15);
      await AsyncStorage.setItem(KEYS.RECENT_SEARCHES, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  async removeRecentSearch(query: string): Promise<string[]> {
    try {
      const list = await this.getRecentSearches();
      const updated = list.filter(q => q.toLowerCase() !== query.toLowerCase());
      await AsyncStorage.setItem(KEYS.RECENT_SEARCHES, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  async clearRecentSearches(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.RECENT_SEARCHES);
    } catch {}
  },

  // ⭐️ Broken / Deleted Channels Self-Healing DB (유효하지 않은 채널 블랙리스트)
  async getBrokenChannels(): Promise<string[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BROKEN_CHANNELS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async addBrokenChannel(handle: string): Promise<string[]> {
    try {
      const list = await this.getBrokenChannels();
      const cleanHandle = handle.trim().toLowerCase();
      if (!list.map(h => h.toLowerCase()).includes(cleanHandle)) {
        const updated = [...list, handle.trim()];
        await AsyncStorage.setItem(KEYS.BROKEN_CHANNELS, JSON.stringify(updated));
        console.log(`📱 [StorageService] 유효하지 않은 채널 블랙리스트 등록: ${handle.trim()}`);
        return updated;
      }
      return list;
    } catch {
      return [];
    }
  },

  async removeBrokenChannel(handle: string): Promise<string[]> {
    try {
      const list = await this.getBrokenChannels();
      const updated = list.filter(h => h.trim().toLowerCase() !== handle.trim().toLowerCase());
      await AsyncStorage.setItem(KEYS.BROKEN_CHANNELS, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  // ⭐️ 구독 채널 로컬 DB / 캐시 관리 (매번 웹페이지 쿼리 부하 방지)
  async getCachedSubscriptions(): Promise<CachedSubscriptionChannel[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.CACHED_SUBSCRIPTIONS);
      if (data) {
        const list: CachedSubscriptionChannel[] = JSON.parse(data);
        return list
          .filter((c) => !isSystemMenuOrTopic(c))
          .map((c) => {
            let av = c.avatar || '';
            if (av.startsWith('//')) av = `https:${av}`;
            if (av.startsWith('data:')) av = '';
            return { ...c, avatar: av };
          });
      }
    } catch {}
    return [];
  },

  async saveCachedSubscriptions(channels: CachedSubscriptionChannel[], overwrite = false): Promise<CachedSubscriptionChannel[]> {
    try {
      const existing = overwrite ? [] : await this.getCachedSubscriptions();
      const map = new Map<string, CachedSubscriptionChannel>();

      // 기존 캐시 등록 (시스템 메뉴/토픽 배제)
      existing.filter((c) => !isSystemMenuOrTopic(c)).forEach(c => map.set(c.handle.toLowerCase().trim(), c));
      
      // 새 채널 병합 (새로 탐색된 순서가 최신으로 보장되도록 역순 인덱스 가중치 부여, 시스템 메뉴 배제)
      const baseTime = Date.now();
      channels.filter((c) => !isSystemMenuOrTopic(c)).forEach((c, idx) => {
        const key = c.handle.toLowerCase().trim();
        let av = c.avatar || map.get(key)?.avatar || '';
        if (av.startsWith('//')) av = `https:${av}`;
        if (av.startsWith('data:')) av = '';
        map.set(key, {
          handle: c.handle.trim(),
          name: c.name || map.get(key)?.name || c.handle,
          avatar: av,
          cachedAt: baseTime - idx * 10
        });
      });

      const updated = Array.from(map.values())
        .sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0))
        .slice(0, 500);
      await AsyncStorage.setItem(KEYS.CACHED_SUBSCRIPTIONS, JSON.stringify(updated));
      console.log(`📱 [StorageService] 구독 채널 로컬 캐시 ${updated.length}개 저장 완료`);
      return updated;
    } catch {
      return [];
    }
  },

  async removeCachedSubscriptions(handles: string[]): Promise<CachedSubscriptionChannel[]> {
    try {
      const existing = await this.getCachedSubscriptions();
      const targets = handles.map(h => h.toLowerCase().trim());
      const updated = existing.filter(c => !targets.includes(c.handle.toLowerCase().trim()));
      await AsyncStorage.setItem(KEYS.CACHED_SUBSCRIPTIONS, JSON.stringify(updated));
      console.log(`📱 [StorageService] 구독 취소된 채널 캐시 제거 완료 (${handles.length}개 제거, 잔여: ${updated.length}개)`);
      return updated;
    } catch {
      return [];
    }
  },

  async clearCachedSubscriptions(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.CACHED_SUBSCRIPTIONS);
    } catch {}
  },

  // ⭐️ 취소된 구독 채널 백업 & 복구 관리 (실수로 취소했거나 나중에 복구할 수 있는 안전망)
  async getUnsubscribedBackup(): Promise<CachedSubscriptionChannel[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.UNSUBSCRIBED_BACKUP);
      if (data) {
        const list: CachedSubscriptionChannel[] = JSON.parse(data);
        return list.filter((c) => !isSystemMenuOrTopic(c));
      }
    } catch {}
    return [];
  },

  async addUnsubscribedBackup(channels: CachedSubscriptionChannel[]): Promise<CachedSubscriptionChannel[]> {
    try {
      const existing = await this.getUnsubscribedBackup();
      const map = new Map<string, CachedSubscriptionChannel>();
      const now = Date.now();

      // 최신 항목이 상단에 오도록 신규 취소 채널 먼저 추가 (시스템 메뉴/토픽 배제)
      channels.filter((c) => !isSystemMenuOrTopic(c)).forEach((c, idx) => {
        const key = c.handle.toLowerCase().trim();
        map.set(key, { ...c, cachedAt: now - idx });
      });

      existing.filter((c) => !isSystemMenuOrTopic(c)).forEach((c) => {
        const key = c.handle.toLowerCase().trim();
        if (!map.has(key)) {
          map.set(key, c);
        }
      });

      const updated = Array.from(map.values()).slice(0, 500);
      await AsyncStorage.setItem(KEYS.UNSUBSCRIBED_BACKUP, JSON.stringify(updated));
      console.log(`📱 [StorageService] 취소 채널 백업 보관함 ${updated.length}개 갱신 완료`);
      return updated;
    } catch {
      return [];
    }
  },

  async removeUnsubscribedBackup(handles: string[]): Promise<CachedSubscriptionChannel[]> {
    try {
      const existing = await this.getUnsubscribedBackup();
      const targets = handles.map((h) => h.toLowerCase().trim());
      const updated = existing.filter((c) => !targets.includes(c.handle.toLowerCase().trim()));
      await AsyncStorage.setItem(KEYS.UNSUBSCRIBED_BACKUP, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  async clearUnsubscribedBackup(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.UNSUBSCRIBED_BACKUP);
    } catch {}
  },

  async getHasSeenOnboarding(): Promise<boolean> {
    try {
      const val = await AsyncStorage.getItem(KEYS.HAS_SEEN_ONBOARDING);
      return val === 'true';
    } catch {
      return false;
    }
  },

  async setHasSeenOnboarding(seen: boolean): Promise<void> {
    try {
      if (seen) {
        await AsyncStorage.setItem(KEYS.HAS_SEEN_ONBOARDING, 'true');
      } else {
        await AsyncStorage.removeItem(KEYS.HAS_SEEN_ONBOARDING);
      }
    } catch {}
  },

  // ⭐️ 스피드 다이얼 및 브라우저 시작/홈페이지 관리
  async getSpeedDials(): Promise<SpeedDialItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.SPEED_DIALS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // 사용자가 손대지 않은 예전 기본 목록은 YouTube 홈 + Google + 네이버 구성으로 1회 마이그레이션
          if (isUntouchedLegacySpeedDials(parsed)) {
            await this.saveSpeedDials(DEFAULT_SPEED_DIALS);
            await this.setBrowserHomepage('https://m.youtube.com');
            return DEFAULT_SPEED_DIALS;
          }
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_SPEED_DIALS;
  },

  async saveSpeedDials(items: SpeedDialItem[]): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.SPEED_DIALS, JSON.stringify(items));
    } catch {}
  },

  async getBrowserHomepage(): Promise<string> {
    try {
      const startMode = await this.getBrowserStartPageMode();
      const home = await AsyncStorage.getItem(KEYS.BROWSER_HOMEPAGE);

      // ⭐️ 시작 화면이 '대시보드'인 경우 기본 홈페이지는 대시보드(about:blank)여야 함
      if (startMode === 'dashboard') {
        // 사용자가 명시적으로 커스텀 스피드다이얼을 홈페이지로 지정한 경우가 아니라면 대시보드 반환
        if (home && home !== 'https://m.youtube.com' && home !== 'about:blank' && home.trim().length > 0) {
          return home.trim();
        }
        return 'about:blank';
      }

      if (startMode === 'google') return 'https://www.google.com';
      if (startMode === 'naver') return 'https://m.naver.com';
      if (startMode === 'youtube') return 'https://m.youtube.com';

      if (home && home.trim().length > 0) {
        return home.trim();
      }
    } catch {}
    return 'about:blank';
  },

  async setBrowserHomepage(url: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.BROWSER_HOMEPAGE, url);
    } catch {}
  },

  async getBrowserSearchEngine(): Promise<BrowserSearchEngine> {
    try {
      const value = await AsyncStorage.getItem(KEYS.BROWSER_SEARCH_ENGINE);
      const matched = BROWSER_SEARCH_ENGINES.find((engine) => engine.id === value)?.id;
      if (matched) return matched;
      const rawSettings = await AsyncStorage.getItem(KEYS.SETTINGS);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        const fromSettings = BROWSER_SEARCH_ENGINES.find((engine) => engine.id === parsed?.browserSearchEngine)?.id;
        if (fromSettings) return fromSettings;
      }
      return DEFAULT_BROWSER_SEARCH_ENGINE;
    } catch {
      return DEFAULT_BROWSER_SEARCH_ENGINE;
    }
  },

  async setBrowserSearchEngine(engine: BrowserSearchEngine): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.BROWSER_SEARCH_ENGINE, engine);
    } catch {}
  },

  /**
   * 스피드 다이얼 아이템을 홈페이지로 지정하고 가장 앞으로 이동시킵니다.
   */
  async setSpeedDialAsHomepage(id: string): Promise<SpeedDialItem[]> {
    const list = await this.getSpeedDials();
    const targetIdx = list.findIndex((item) => item.id === id);
    if (targetIdx === -1) return list;

    const targetItem: SpeedDialItem = { ...list[targetIdx], isHome: true };
    const remaining = list
      .filter((_, idx) => idx !== targetIdx)
      .map((item) => ({ ...item, isHome: false }));
    const updated = [targetItem, ...remaining];

    await this.saveSpeedDials(updated);
    await this.setBrowserHomepage(targetItem.url);
    return updated;
  },

  /**
   * 기본 스피드 다이얼 목록으로 초기화 복원
   */
  async resetSpeedDialsToDefault(): Promise<SpeedDialItem[]> {
    await this.saveSpeedDials(DEFAULT_SPEED_DIALS);
    await this.setBrowserHomepage('https://m.youtube.com');
    return DEFAULT_SPEED_DIALS;
  },

  // ⭐️ Brave Shield 누적 통계 (차단된 광고 수 & 절약된 시간)
  async getLifetimeShieldStats(): Promise<LifetimeShieldStats> {
    try {
      const data = await AsyncStorage.getItem(KEYS.LIFETIME_SHIELD_STATS);
      if (data) {
        const parsed = JSON.parse(data);
        if (typeof parsed.totalBlockedCount === 'number') {
          return parsed;
        }
      }
    } catch {}
    return {
      totalBlockedCount: 0,
      totalSavedSeconds: 0,
      lastUpdatedDate: new Date().toISOString().split('T')[0]
    };
  },

  async addLifetimeShieldBlockedCount(addedCount: number): Promise<LifetimeShieldStats> {
    if (addedCount <= 0) return this.getLifetimeShieldStats();
    try {
      const current = await this.getLifetimeShieldStats();
      const updated: LifetimeShieldStats = {
        totalBlockedCount: current.totalBlockedCount + addedCount,
        totalSavedSeconds: current.totalSavedSeconds + (addedCount * 5), // 광고당 약 5초 절약 추산
        lastUpdatedDate: new Date().toISOString().split('T')[0]
      };
      await AsyncStorage.setItem(KEYS.LIFETIME_SHIELD_STATS, JSON.stringify(updated));
      return updated;
    } catch {
      return this.getLifetimeShieldStats();
    }
  },

  // ⭐️ 브라우저 시작 화면 모드 ('dashboard' | 'youtube' | 'google' | 'naver' | 'last_page')
  async getBrowserStartPageMode(): Promise<BrowserStartPageMode> {
    try {
      const mode = await AsyncStorage.getItem(KEYS.BROWSER_START_PAGE_MODE);
      if (
        mode === 'youtube' ||
        mode === 'dashboard' ||
        mode === 'last_page' ||
        mode === 'google' ||
        mode === 'naver'
      ) {
        return mode as BrowserStartPageMode;
      }
      const rawSettings = await AsyncStorage.getItem(KEYS.SETTINGS);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        if (parsed?.browserStartPageMode) {
          return parsed.browserStartPageMode as BrowserStartPageMode;
        }
      }
    } catch {}
    return 'dashboard';
  },

  async setBrowserStartPageMode(mode: BrowserStartPageMode): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.BROWSER_START_PAGE_MODE, mode);
    } catch {}
  },

  // ⭐️ 닫은 공지/팁 ID 목록
  async getDismissedNoticeIds(): Promise<string[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.DISMISSED_NOTICES);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async dismissNoticeId(id: string): Promise<void> {
    try {
      const ids = await this.getDismissedNoticeIds();
      if (!ids.includes(id)) {
        ids.push(id);
        await AsyncStorage.setItem(KEYS.DISMISSED_NOTICES, JSON.stringify(ids));
      }
    } catch {}
  },

  // ⭐️ 브라우저 재생 큐 (Brave Playlist 스타일 · 최대 100개 제한)
  async getBrowserPlaylist(): Promise<BrowserPlaylistItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BROWSER_PLAYLIST);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return parsed.length > 100 ? parsed.slice(parsed.length - 100) : parsed;
        }
      }
    } catch {}
    return [];
  },

  async saveBrowserPlaylist(items: BrowserPlaylistItem[]): Promise<void> {
    try {
      const capped = items.length > 100 ? items.slice(items.length - 100) : items;
      await AsyncStorage.setItem(KEYS.BROWSER_PLAYLIST, JSON.stringify(capped));
    } catch {}
  },

  async getBrowserPlaylistFolders(): Promise<BrowserPlaylistFolder[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BROWSER_PLAYLIST_FOLDERS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  },

  async saveBrowserPlaylistFolders(folders: BrowserPlaylistFolder[]): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.BROWSER_PLAYLIST_FOLDERS, JSON.stringify(folders));
    } catch {}
  },

  // ⭐️ 플레이어 연속 재생 큐 (앱 재시작 시 복원용 · 최대 100개 제한)
  async getPlayerQueue(): Promise<PlayerQueueState | null> {
    try {
      const data = await AsyncStorage.getItem(KEYS.PLAYER_QUEUE);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          const items = [...parsed.items];
          let validIndex =
            typeof parsed.index === 'number' && parsed.index >= 0 && parsed.index < items.length
              ? parsed.index
              : 0;
          while (items.length > 100) {
            if (validIndex > 0) {
              items.shift();
              validIndex -= 1;
            } else {
              items.pop();
            }
          }
          return {
            name: parsed.name || '재생목록',
            items,
            index: validIndex,
          };
        }
      }
    } catch {}
    return null;
  },

  async savePlayerQueue(queue: PlayerQueueState | null): Promise<void> {
    try {
      if (!queue || !Array.isArray(queue.items) || queue.items.length === 0) {
        await AsyncStorage.removeItem(KEYS.PLAYER_QUEUE);
      } else {
        const items = [...queue.items];
        let validIndex =
          typeof queue.index === 'number' && queue.index >= 0 && queue.index < items.length
            ? queue.index
            : 0;
        while (items.length > 100) {
          if (validIndex > 0) {
            items.shift();
            validIndex -= 1;
          } else {
            items.pop();
          }
        }
        await AsyncStorage.setItem(
          KEYS.PLAYER_QUEUE,
          JSON.stringify({ ...queue, items, index: validIndex })
        );
      }
    } catch {}
  },

  // ⭐️ 웹 플레이리스트 큐(webQueue)와 로컬 플레이리스트 큐(localQueue) 분리 저장 및 복원
  async getPlayerDualQueues(): Promise<{
    mode: 'web' | 'local';
    webQueue: PlayerQueueState | null;
    localQueue: PlayerQueueState | null;
  }> {
    const parseAndSanitize = (raw: string | null, fallbackName: string): PlayerQueueState | null => {
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          const items = [...parsed.items];
          let validIndex =
            typeof parsed.index === 'number' && parsed.index >= 0 && parsed.index < items.length
              ? parsed.index
              : 0;
          while (items.length > 100) {
            if (validIndex > 0) {
              items.shift();
              validIndex -= 1;
            } else {
              items.pop();
            }
          }
          return {
            name: parsed.name || fallbackName,
            items,
            index: validIndex,
          };
        }
      } catch {}
      return null;
    };

    try {
      const [webRaw, localRaw, modeRaw] = await Promise.all([
        AsyncStorage.getItem(KEYS.PLAYER_WEB_QUEUE),
        AsyncStorage.getItem(KEYS.PLAYER_LOCAL_QUEUE),
        AsyncStorage.getItem(KEYS.PLAYER_QUEUE_MODE),
      ]);

      let webQueue = parseAndSanitize(webRaw, '웹 재생목록');
      let localQueue = parseAndSanitize(localRaw, '로컬 재생목록');
      let mode: 'web' | 'local' = modeRaw === 'local' ? 'local' : 'web';

      // 레거시 단일 큐(loopy_player_queue)가 존재하고 분리 큐가 아직 없는 경우 자동 분리 마이그레이션
      if (!webQueue && !localQueue) {
        const legacy = await this.getPlayerQueue();
        if (legacy && legacy.items.length > 0) {
          const isLocalItem = (it: any) => {
            const id = it?.localId || it?.youtubeId || '';
            if (id.startsWith('web-')) return false;
            const uri = it?.localUri || it?.streamUrl || '';
            if (uri.startsWith('http://') || uri.startsWith('https://')) return false;
            if (uri.startsWith('file://') || (uri.startsWith('/') && !uri.startsWith('//'))) return true;
            return (
              id.startsWith('file-') ||
              id.startsWith('export-') ||
              id.startsWith('local-') ||
              id.startsWith('wifi-')
            );
          };

          const localItems = legacy.items.filter(isLocalItem);
          const webItems = legacy.items.filter((it) => !isLocalItem(it));
          if (localItems.length > 0) {
            localQueue = { name: '로컬 재생목록', items: localItems.slice(0, 100), index: 0 };
          }
          if (webItems.length > 0) {
            webQueue = {
              name: legacy.name === '로컬 재생목록' ? '웹 재생목록' : legacy.name || '웹 재생목록',
              items: webItems.slice(0, 100),
              index: 0,
            };
          }
          const activeItem = legacy.items[legacy.index] || legacy.items[0];
          mode = isLocalItem(activeItem) ? 'local' : 'web';
        }
      }

      return { mode, webQueue, localQueue };
    } catch {
      return { mode: 'web', webQueue: null, localQueue: null };
    }
  },

  async savePlayerDualQueues(data: {
    mode: 'web' | 'local';
    webQueue: PlayerQueueState | null;
    localQueue: PlayerQueueState | null;
  }): Promise<void> {
    const serializeQueue = (q: PlayerQueueState | null): string | null => {
      if (!q || !Array.isArray(q.items) || q.items.length === 0) return null;
      const items = [...q.items];
      let validIndex =
        typeof q.index === 'number' && q.index >= 0 && q.index < items.length ? q.index : 0;
      while (items.length > 100) {
        if (validIndex > 0) {
          items.shift();
          validIndex -= 1;
        } else {
          items.pop();
        }
      }
      return JSON.stringify({ ...q, items, index: validIndex });
    };

    try {
      const webStr = serializeQueue(data.webQueue);
      const localStr = serializeQueue(data.localQueue);

      await Promise.all([
        webStr
          ? AsyncStorage.setItem(KEYS.PLAYER_WEB_QUEUE, webStr)
          : AsyncStorage.removeItem(KEYS.PLAYER_WEB_QUEUE),
        localStr
          ? AsyncStorage.setItem(KEYS.PLAYER_LOCAL_QUEUE, localStr)
          : AsyncStorage.removeItem(KEYS.PLAYER_LOCAL_QUEUE),
        AsyncStorage.setItem(KEYS.PLAYER_QUEUE_MODE, data.mode),
      ]);
    } catch {}
  },

  // ⭐️ 브라우저 탭 관리 (Multi-tab management)
  addBrowserTabsListener(listener: (tabs: BrowserTab[]) => void): () => void {
    browserTabsListeners.add(listener);
    return () => {
      browserTabsListeners.delete(listener);
    };
  },

  notifyBrowserTabsChanged(tabs: BrowserTab[]): void {
    browserTabsListeners.forEach((fn) => {
      try {
        fn(tabs);
      } catch {}
    });
  },

  addBrowserActiveTabListener(listener: (activeTabId: string | null) => void): () => void {
    browserActiveTabListeners.add(listener);
    return () => {
      browserActiveTabListeners.delete(listener);
    };
  },

  notifyBrowserActiveTabChanged(activeTabId: string | null): void {
    browserActiveTabListeners.forEach((fn) => {
      try {
        fn(activeTabId);
      } catch {}
    });
  },

  async getBrowserTabs(): Promise<BrowserTab[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.BROWSER_TABS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // ⭐️ 중복 ID 방어 및 고유 ID 보장
          const seenIds = new Set<string>();
          let hasDuplicate = false;
          const sanitized = parsed
            .map((tab: BrowserTab, idx: number) => {
              if (!tab || typeof tab !== 'object') return null;
              let id = tab.id;
              if (!id || seenIds.has(id)) {
                hasDuplicate = true;
                id = generateUniqueTabId(`tab_${idx}`);
              }
              seenIds.add(id);
              return {
                ...tab,
                id,
                url: tab.url || 'https://m.youtube.com',
                title: tab.title || '새 탭',
                createdAt: tab.createdAt || Date.now(),
              };
            })
            .filter(Boolean) as BrowserTab[];

          if (hasDuplicate && sanitized.length > 0) {
            void this.saveBrowserTabs(sanitized);
          }
          if (sanitized.length > 0) {
            return sanitized;
          }
        }
      }
    } catch {}
    return [
      {
        id: 'tab-default',
        url: 'https://m.youtube.com',
        title: 'YouTube',
        createdAt: Date.now()
      }
    ];
  },

  async saveBrowserTabs(tabs: BrowserTab[]): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.BROWSER_TABS, JSON.stringify(tabs));
      this.notifyBrowserTabsChanged(tabs);
    } catch {}
  },

  // ⭐️ 현재 활성 탭 ID. 앱 재시작/주소창 재마운트 후에도
  //    스냅샷이 엉뚱한 탭에 저장되지 않도록 마지막 활성 탭을 기억합니다.
  async getActiveBrowserTabId(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.BROWSER_ACTIVE_TAB_ID);
    } catch {
      return null;
    }
  },

  async setActiveBrowserTabId(id: string | null): Promise<void> {
    try {
      if (id) {
        await AsyncStorage.setItem(KEYS.BROWSER_ACTIVE_TAB_ID, id);
      } else {
        await AsyncStorage.removeItem(KEYS.BROWSER_ACTIVE_TAB_ID);
      }
      this.notifyBrowserActiveTabChanged(id);
    } catch {}
  },

  async addBrowserTab(tab: Omit<BrowserTab, 'id' | 'createdAt'>): Promise<BrowserTab[]> {
    const list = await this.getBrowserTabs();
    const newTab: BrowserTab = {
      ...tab,
      id: generateUniqueTabId(),
      createdAt: Date.now()
    };
    const updated = [newTab, ...list];
    await this.saveBrowserTabs(updated);
    return updated;
  },

  async removeBrowserTab(id: string): Promise<BrowserTab[]> {
    const list = await this.getBrowserTabs();
    const updated = list.filter((t) => t.id !== id);
    if (updated.length === 0) {
      const defaultTab: BrowserTab = {
        id: generateUniqueTabId(),
        url: 'https://m.youtube.com',
        title: '새 탭',
        createdAt: Date.now()
      };
      await this.saveBrowserTabs([defaultTab]);
      return [defaultTab];
    }
    await this.saveBrowserTabs(updated);
    return updated;
  },

  async updateBrowserTab(id: string, updates: Partial<BrowserTab>): Promise<BrowserTab[]> {
    const list = await this.getBrowserTabs();
    const updated = list.map((t) => (t.id === id ? { ...t, ...updates } : t));
    await this.saveBrowserTabs(updated);
    return updated;
  },

  // ────────────────────────────────────────────────────────────────
  // ⭐️ 웹 링크 보관함 (Web Links & Channels & Web Playlists)
  // ────────────────────────────────────────────────────────────────

  async getWebLinks(): Promise<WebLinkItem[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.WEB_LINKS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveWebLinks(links: WebLinkItem[]): Promise<WebLinkItem[]> {
    await AsyncStorage.setItem(KEYS.WEB_LINKS, JSON.stringify(links));
    return links;
  },

  async updateWebLink(id: string, updates: Partial<WebLinkItem>): Promise<WebLinkItem[]> {
    const list = await this.getWebLinks();
    const updated = list.map((l) => (l.id === id ? { ...l, ...updates } : l));
    await this.saveWebLinks(updated);
    return updated;
  },

  async removeWebLink(id: string): Promise<WebLinkItem[]> {
    const list = await this.getWebLinks();
    const targetLink = list.find((l) => l.id === id);
    const updated = list.filter((l) => l.id !== id);
    await this.saveWebLinks(updated);

    // ⭐️ 시청 히스토리(watchHistory)에서도 함께 제거 (부활 방지 및 동기화)
    if (targetLink?.youtubeId) {
      await this.removeHistoryItem(targetLink.youtubeId);
    }

    return updated;
  },

  async removeWebLinks(ids: string[]): Promise<WebLinkItem[]> {
    const idSet = new Set(ids);
    const list = await this.getWebLinks();
    const toRemoveLinks = list.filter((l) => idSet.has(l.id));
    const updated = list.filter((l) => !idSet.has(l.id));
    await this.saveWebLinks(updated);

    // ⭐️ 시청 히스토리에서도 함께 일괄 제거
    const ytIds = toRemoveLinks.map((l) => l.youtubeId).filter((y): y is string => Boolean(y));
    if (ytIds.length > 0) {
      const history = await this.getHistory();
      const ytIdSet = new Set(ytIds);
      const nextHistory = history.filter((h) => !ytIdSet.has(h.youtubeId));
      await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(nextHistory));
    }

    return updated;
  },

  async getWebChannels(): Promise<WebChannelFolder[]> {
    try {
      const data = await AsyncStorage.getItem(KEYS.WEB_CHANNELS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  },

  async saveWebChannels(channels: WebChannelFolder[]): Promise<WebChannelFolder[]> {
    await AsyncStorage.setItem(KEYS.WEB_CHANNELS, JSON.stringify(channels));
    return channels;
  },

  async removeWebChannel(channelFolderId: string): Promise<{ channels: WebChannelFolder[]; links: WebLinkItem[] }> {
    const channels = await this.getWebChannels();
    const nextChannels = channels.filter((c) => c.id !== channelFolderId);
    await this.saveWebChannels(nextChannels);

    // 해당 채널 폴더에 속한 링크들 모두 삭제
    const links = await this.getWebLinks();
    const toRemoveIds = links.filter((l) => l.folderId === channelFolderId).map((l) => l.id);
    const nextLinks = await this.removeWebLinks(toRemoveIds);

    return { channels: nextChannels, links: nextLinks };
  },
};
