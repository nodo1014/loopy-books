import { Platform } from 'react-native';
import appConfig from '../../app.json';

export interface AppReleaseNote {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const APP_VERSION: string = appConfig.expo?.version ?? '1.0.0';

export const APP_BUILD_NUMBER: string =
  Platform.OS === 'ios'
    ? String(appConfig.expo?.ios?.buildNumber ?? '1')
    : String(appConfig.expo?.android?.versionCode ?? '1');

export const APP_VERSION_DISPLAY = `v${APP_VERSION} (${APP_BUILD_NUMBER})`;

/**
 * Semver 문자열 비교 (a > b: 1, a === b: 0, a < b: -1)
 */
export function compareVersions(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').trim().split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, '').trim().split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(cleanA.length, cleanB.length, 3);

  for (let i = 0; i < len; i++) {
    const numA = cleanA[i] ?? 0;
    const numB = cleanB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

/**
 * 앱 내장 기본 업데이트 내역 (오프라인에서도 즉시 표시)
 */
export const APP_CHANGELOG: AppReleaseNote[] = [
  {
    version: APP_VERSION,
    date: '2026.11',
    title: 'Loopy Web Media Player',
    items: [
      '유튜브·웹 미디어 자막 플로팅 카드(CC) 배속 순환(0.8x~2x) 및 퀵 A-B 루프(-5s) 추가',
      '브라우저·플레이어 통합 구간 반복, 스마트 리플레이 및 북마크 동기화',
      '다국어 자막 번역, 문장 단위 스크립트 뷰어 및 오프라인 캐시 지원',
    ],
  },
];
