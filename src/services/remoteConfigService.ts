/**
 * ⭐️ 원격 설정(Remote Config) 동기화 서비스
 *
 * - 공지/팁(notices.json) 및 앱 버전(version.json)을 EXPO_PUBLIC_REMOTE_CONFIG_URL로부터 동기화합니다.
 * - Offline-First: 환경변수가 미설정이거나 네트워크 실패 시에도 앱 내 기본 번들 규칙으로 0ms 즉시 표시됩니다.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppReleaseNote } from '../constants/appVersion';

export interface BrowserHomeNotice {
  id: string;
  type: 'tip' | 'update' | 'warning' | string;
  title: string;
  message: string;
  badge?: string;
  priority: number;
  dismissible?: boolean;
}

const DEFAULT_NOTICES: BrowserHomeNotice[] = [
  {
    id: 'tip-loop-shortcut',
    type: 'tip',
    title: 'A-B 구간 반복 꿀팁',
    message: '재생 중 북마크 버튼을 1초간 길게 누르면 현재 구간이 즉시 반복 루프로 저장됩니다.',
    badge: 'TIP',
    priority: 1,
    dismissible: true,
  },
  {
    id: 'tip-smart-loop',
    type: 'update',
    title: '스마트 반복 & 0.8x 정밀 모드',
    message: '듣기 어려운 어학 구간은 0.8x 스마트 반복을 켜면 자연스러운 속도로 정확한 발음을 익힐 수 있습니다.',
    badge: 'NEW',
    priority: 2,
    dismissible: true,
  },
];

function getRemoteConfigBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL || '').trim().replace(/\/+$/, '');
}

const CACHE_KEYS = {
  NOTICES: '@loopy_books/remote_notices_cache_v1',
  VERSION: '@loopy_books/remote_version_cache_v1',
  LAST_FETCH_TIME: '@loopy_books/remote_last_fetch_time_v1',
  DISMISSED_NOTICES: '@loopy_books/dismissed_notices_v1',
};

const FETCH_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface RemoteAppVersionInfo {
  latestVersion: string;
  minVersion?: string;
  storeUrl?: string;
  updatedAt?: string;
  releaseNotes?: AppReleaseNote[];
}

export const RemoteConfigService = {
  /**
   * 활성화된 공지/팁 목록 조회 (사용자가 닫은 공지 제외)
   */
  async getActiveNotices(): Promise<BrowserHomeNotice[]> {
    try {
      const [cachedRaw, dismissedRaw] = await Promise.all([
        AsyncStorage.getItem(CACHE_KEYS.NOTICES),
        AsyncStorage.getItem(CACHE_KEYS.DISMISSED_NOTICES),
      ]);
      const dismissedIds: string[] = dismissedRaw ? JSON.parse(dismissedRaw) : [];

      let notices = DEFAULT_NOTICES;
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          notices = parsed.items;
        }
      }

      const dismissedSet = new Set(dismissedIds);
      return notices.filter((notice) => !dismissedSet.has(notice.id));
    } catch {
      return DEFAULT_NOTICES;
    }
  },

  /**
   * 백그라운드에서 원격 공지/버전 설정 비동기 동기화
   */
  async syncRemoteConfigInBackground(force: boolean = false): Promise<void> {
    const baseUrl = getRemoteConfigBaseUrl();
    if (!baseUrl) {
      return;
    }

    try {
      if (!force) {
        const lastFetch = await AsyncStorage.getItem(CACHE_KEYS.LAST_FETCH_TIME);
        if (lastFetch && Date.now() - Number(lastFetch) < FETCH_INTERVAL_MS) {
          return;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);

      let noticesResp: PromiseSettledResult<Response>;
      let versionResp: PromiseSettledResult<Response>;
      try {
        [noticesResp, versionResp] = await Promise.allSettled([
          fetch(`${baseUrl}/notices.json`, { signal: controller.signal }),
          fetch(`${baseUrl}/version.json`, { signal: controller.signal }),
        ]);
      } finally {
        clearTimeout(timeoutId);
      }

      if (versionResp.status === 'fulfilled' && versionResp.value.ok) {
        const versionData = await versionResp.value.json();
        if (typeof versionData?.latestVersion === 'string') {
          await AsyncStorage.setItem(CACHE_KEYS.VERSION, JSON.stringify(versionData));
        }
      }

      if (noticesResp.status === 'fulfilled' && noticesResp.value.ok) {
        const noticesData = await noticesResp.value.json();
        if (Array.isArray(noticesData?.items)) {
          await AsyncStorage.setItem(CACHE_KEYS.NOTICES, JSON.stringify(noticesData));
        }
      }

      await AsyncStorage.setItem(CACHE_KEYS.LAST_FETCH_TIME, String(Date.now()));
    } catch {
      // 오프라인이거나 통신 장애 시 조용히 무시 (기존 캐시 유지)
    }
  },

  /**
   * 캐시된 원격 앱 버전 정보 조회
   */
  async getVersionInfo(): Promise<RemoteAppVersionInfo | null> {
    try {
      const cachedRaw = await AsyncStorage.getItem(CACHE_KEYS.VERSION);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (typeof parsed?.latestVersion === 'string') {
          return parsed as RemoteAppVersionInfo;
        }
      }
    } catch {
      // 캐시 파싱 실패 시 무시
    }
    return null;
  },

  /**
   * 원격 앱 버전 정보 즉시 확인 (수동 업데이트 확인 버튼용)
   */
  async checkLatestVersion(): Promise<RemoteAppVersionInfo | null> {
    const baseUrl = getRemoteConfigBaseUrl();
    if (!baseUrl) {
      return await this.getVersionInfo();
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      try {
        const resp = await fetch(`${baseUrl}/version.json`, {
          signal: controller.signal,
        });
        if (resp.ok) {
          const data = await resp.json();
          if (typeof data?.latestVersion === 'string') {
            await AsyncStorage.setItem(CACHE_KEYS.VERSION, JSON.stringify(data));
            return data as RemoteAppVersionInfo;
          }
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      // 오프라인 또는 미배포 시 캐시 반환
    }
    return await this.getVersionInfo();
  },

  /**
   * 공지사항 닫기 처리
   */
  async dismissNotice(id: string): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEYS.DISMISSED_NOTICES);
      const ids: string[] = raw ? JSON.parse(raw) : [];
      if (!ids.includes(id)) {
        ids.push(id);
        await AsyncStorage.setItem(CACHE_KEYS.DISMISSED_NOTICES, JSON.stringify(ids));
      }
    } catch {
      // ignore
    }
  },
};
