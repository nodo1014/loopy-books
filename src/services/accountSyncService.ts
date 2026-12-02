import { WORKER_BASE_URL } from './curatedService';
import {
  addBookmark as addLocalBookmark,
  addSubscription,
  getBookmarks,
  getSubscriptions,
} from '../db/storage';
import { PodcastChannel, BookmarkItem } from '../types/podcast';

export interface CloudUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  isPro?: boolean;
}

export interface AuthResult {
  success: boolean;
  user?: CloudUser;
  token?: string;
  error?: string;
  status?: number;
}

function normalizeCloudUser(raw: unknown): CloudUser | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id : typeof record.userId === 'string' ? record.userId : '';
  const email = typeof record.email === 'string' ? record.email : '';
  if (!id || !email) return undefined;
  const role: 'user' | 'admin' = record.role === 'admin' ? 'admin' : 'user';
  const isPro = typeof record.isPro === 'boolean' ? record.isPro : role === 'admin';
  return { id, email, role, isPro };
}

const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function requestAuthEndpoint(
  path: string,
  options: RequestInit,
  fallbackError: string
): Promise<AuthResult> {
  if (!WORKER_BASE_URL) {
    return { success: false, error: '서버 URL이 설정되지 않았습니다.' };
  }
  try {
    const res = await fetchWithTimeout(`${WORKER_BASE_URL}${path}`, options);
    const data = (await res.json().catch(() => ({}))) as {
      user?: unknown;
      token?: string;
      error?: string;
    };
    const user = normalizeCloudUser(data.user);
    if (res.ok && user) {
      return {
        success: true,
        user,
        token: typeof data.token === 'string' ? data.token : undefined,
        status: res.status,
      };
    }
    return {
      success: false,
      error: data.error || fallbackError,
      status: res.status,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { success: false, error: '서버 응답 시간이 초과되었습니다.' };
    }
    return { success: false, error: '네트워크 통신 오류' };
  }
}

/**
 * Register a user account on the Cloudflare Worker backend
 */
export async function registerAccount(
  email: string,
  pass: string
): Promise<AuthResult> {
  const result = await requestAuthEndpoint(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password: pass }),
    },
    '회원가입 실패'
  );
  if (result.success && !result.token) {
    return { success: false, error: '인증 토큰을 받지 못했습니다.' };
  }
  return result;
}

/**
 * Login with email and password
 */
export async function loginAccount(
  email: string,
  pass: string
): Promise<AuthResult> {
  const result = await requestAuthEndpoint(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password: pass }),
    },
    '로그인 실패'
  );
  if (result.success && !result.token) {
    return { success: false, error: '인증 토큰을 받지 못했습니다.' };
  }
  return result;
}

/**
 * Revoke the current session token on the Cloudflare Worker backend
 */
export async function logoutAccount(token: string): Promise<void> {
  if (!WORKER_BASE_URL || !token) return;
  try {
    await fetchWithTimeout(`${WORKER_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Best-effort session revocation; local state still clears immediately
  }
}

/**
 * Fetch current authenticated user session & Pro status from Cloudflare Worker
 */
export async function fetchCurrentUser(token: string): Promise<AuthResult> {
  if (!token) {
    return { success: false, error: '인증 토큰이 없습니다.', status: 401 };
  }
  return requestAuthEndpoint(
    '/api/auth/me',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    '세션 확인 실패'
  );
}

/**
 * Update Pro membership status on the authenticated user's cloud record
 */
export async function updateCloudProStatus(
  token: string,
  isPro: boolean
): Promise<AuthResult> {
  if (!token) {
    return { success: false, error: '로그인이 필요합니다.', status: 401 };
  }
  return requestAuthEndpoint(
    '/api/auth/pro',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isPro }),
    },
    'Pro 상태 업데이트 실패'
  );
}

/**
 * Perform bi-directional seamless merge sync between local SQLite and Cloud Library
 */
export async function syncLibraryWithCloud(token: string): Promise<boolean> {
  if (!WORKER_BASE_URL || !token) return false;

  try {
    // 1. Fetch current local SQLite data
    const localSubs = getSubscriptions();
    const localMarks = getBookmarks();

    // 2. Push local data to cloud and fetch merged remote data
    const res = await fetchWithTimeout(`${WORKER_BASE_URL}/api/user/library`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        subscriptions: localSubs,
        bookmarks: localMarks,
      }),
    });

    if (!res.ok) return false;
    const data = await res.json();
    const remoteLibrary = data?.library;
    if (!remoteLibrary) return true;

    // 3. Merge remote subscriptions into local SQLite
    const remoteSubs: PodcastChannel[] = remoteLibrary.subscriptions || [];
    const localFeedSet = new Set(localSubs.map((s) => s.feedUrl));
    for (const r of remoteSubs) {
      if (r?.feedUrl && !localFeedSet.has(r.feedUrl)) {
        try {
          addSubscription(r);
        } catch {
          // ignore duplicate
        }
      }
    }

    // 4. Merge remote bookmarks into local SQLite
    const remoteMarks: BookmarkItem[] = remoteLibrary.bookmarks || [];
    const localMarkIds = new Set(localMarks.map((m) => m.id));
    for (const bm of remoteMarks) {
      if (bm?.id && !localMarkIds.has(bm.id)) {
        try {
          addLocalBookmark({
            id: bm.id,
            episodeId: bm.episodeId,
            episodeTitle: bm.episodeTitle,
            channelTitle: bm.channelTitle,
            audioUrl: bm.audioUrl,
            artworkUrl: bm.artworkUrl,
            positionSec: bm.positionSec,
            title: bm.title,
            createdAt: bm.createdAt || Date.now(),
          });
        } catch {
          // ignore
        }
      }
    }

    return true;
  } catch (err) {
    console.warn('Failed to sync library with cloud:', err);
    return false;
  }
}
