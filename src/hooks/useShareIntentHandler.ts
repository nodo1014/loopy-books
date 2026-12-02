import { useEffect, useCallback, useRef } from 'react';
import { Platform, Linking } from 'react-native';
import * as Haptics from 'expo-haptics';
import { normalizeMediaInputUrl } from '../core/mediaUrlUtils';
import { useGlobalStatus } from '../services/globalStatus';
import { AppScreen } from '../types';

/**
 * ⭐️ 텍스트 또는 공유 내용에서 정규 URL을 추출합니다.
 * (YouTube 앱, Safari, SNS 등에서 공유 시 텍스트 앞뒤에 붙는 메시지 및 특수문자 정제)
 */
export function extractUrlFromSharedContent(textOrUrl: string): string | null {
  if (!textOrUrl) return null;
  const trimmed = textOrUrl.trim();
  if (!trimmed) return null;

  // 1. http:// 또는 https:// URL 패턴 탐색
  const httpMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  if (httpMatch) {
    return httpMatch[0].replace(/[.,)\]}'">]+$/, '');
  }

  // 2. 스킴 없는 YouTube/Yandex 등의 도메인 주소
  if (/^(?:www\.)?(?:youtube\.com|youtu\.be)\/[^\s]+/i.test(trimmed)) {
    return `https://${trimmed.replace(/[.,)\]}'">]+$/, '')}`;
  }

  // 3. 11자리 YouTube 단독 비디오 ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return `https://m.youtube.com/watch?v=${trimmed}`;
  }

  // 4. 일반 도메인 형식
  if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?$/i.test(trimmed)) {
    return `https://${trimmed.replace(/[.,)\]}'">]+$/, '')}`;
  }

  return null;
}

/**
 * ⭐️ 딥링크 URL(loopy://...)에서 대상 웹 URL 추출
 */
export function parseLoopyDeepLink(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    // 1. Query Param: loopy://open?url=https%3A%2F%2F...
    const urlMatch = rawUrl.match(/[?&]url=([^&]+)/i);
    if (urlMatch && urlMatch[1]) {
      const decoded = decodeURIComponent(urlMatch[1]);
      return extractUrlFromSharedContent(decoded);
    }

    // 2. Scheme direct: loopy://https://... or loopy://http://...
    if (/^loopy:\/\/(?:https?:\/\/)/i.test(rawUrl)) {
      const direct = rawUrl.replace(/^loopy:\/\//i, '');
      return extractUrlFromSharedContent(direct);
    }

    // 3. Path prefix: loopy://open/https://...
    if (/^loopy:\/\/open\//i.test(rawUrl)) {
      const rest = rawUrl.replace(/^loopy:\/\/open\//i, '');
      return extractUrlFromSharedContent(rest);
    }

    // 4. YouTube watch / shorts 직접 스킴: loopy://watch?v=...
    if (/^loopy:\/\/(?:watch|shorts)/i.test(rawUrl)) {
      const pathAndQuery = rawUrl.replace(/^loopy:\/\//i, '');
      return `https://m.youtube.com/${pathAndQuery}`;
    }

    return extractUrlFromSharedContent(rawUrl);
  } catch {
    return null;
  }
}

export interface UseShareIntentHandlerParams {
  setBrowserTargetUrl?: (url: string) => void;
  browserRef?: React.RefObject<any>;
  navigateTo?: (screen: AppScreen) => void;
  onOpenUrl?: (url: string) => void;
}

/**
 * ⭐️ 딥링크(loopy://...) 기반 외부 공유 링크 수신 통합 훅
 */
export function useShareIntentHandler({
  setBrowserTargetUrl,
  browserRef,
  navigateTo,
  onOpenUrl,
}: UseShareIntentHandlerParams) {
  const { showHud } = useGlobalStatus();
  const lastProcessedUrlRef = useRef<string | null>(null);

  // 공통 URL 열기 핸들러
  const handleOpenTarget = useCallback(
    async (rawCandidate: string) => {
      const extracted = extractUrlFromSharedContent(rawCandidate) || rawCandidate.trim();
      if (!extracted) return;

      if (lastProcessedUrlRef.current === extracted) {
        return;
      }
      lastProcessedUrlRef.current = extracted;

      try {
        const targetUrl = normalizeMediaInputUrl(extracted);
        if (!targetUrl) return;

        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const displayLabel = targetUrl.length > 36 ? `${targetUrl.slice(0, 33)}...` : targetUrl;
        showHud('공유 링크 열기', displayLabel, 2500);

        if (onOpenUrl) {
          onOpenUrl(targetUrl);
        } else {
          browserRef?.current?.loadUrl?.(targetUrl);
          setBrowserTargetUrl?.(targetUrl);
          navigateTo?.('player');
        }
      } catch (err) {
        console.warn('[ShareIntentHandler] URL 처리 실패:', err);
      } finally {
        setTimeout(() => {
          lastProcessedUrlRef.current = null;
        }, 1500);
      }
    },
    [browserRef, navigateTo, onOpenUrl, setBrowserTargetUrl, showHud]
  );

  // Deep Link 리스너 (앱 콜드 스타트 및 실행 중 인입 링크)
  useEffect(() => {
    if (Platform.OS === 'web') return;

    // 1. 초기 실행 URL 확인
    void Linking.getInitialURL().then((initialUrl) => {
      if (!initialUrl) return;
      const target = parseLoopyDeepLink(initialUrl);
      if (target) {
        void handleOpenTarget(target);
      }
    });

    // 2. 실행 중 인입 딥링크 감지
    const subscription = Linking.addEventListener('url', (event) => {
      const target = parseLoopyDeepLink(event.url);
      if (target) {
        void handleOpenTarget(target);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [handleOpenTarget]);
}
