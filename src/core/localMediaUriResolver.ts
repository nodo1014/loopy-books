import * as FileSystem from 'expo-file-system/legacy';

/**
 * ⭐️ iOS 샌드박스 컨테이너 UUID 변경 및 로컬 파일 경로 동적 보정
 * - 앱 재빌드/재설치 시 /Application/<UUID>/ 가 변경되어 이전 경로가 깨지는 현상 자동 복구
 * - 영구 저장소(LoopyMedia) 및 Documents/Caches 경로 자동 탐색
 */
export async function resolvePlayableLocalUri(uri?: string | null): Promise<string | null> {
  if (!uri) return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;

  // 웹 스트림 (http/https) 또는 가상 식별자는 그대로 반환
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  const normalized = trimmed.startsWith('/') && !trimmed.startsWith('//')
    ? `file://${trimmed}`
    : trimmed;

  // 1. 현재 경로 그대로 파일이 존재하는지 확인
  try {
    const info = await FileSystem.getInfoAsync(normalized);
    if (info.exists) {
      return normalized;
    }
  } catch {}

  // 2. iOS 샌드박스 컨테이너 UUID 자동 갱신 탐색
  const currentDocDir = FileSystem.documentDirectory; // file:///var/mobile/Containers/Data/Application/<CURRENT-UUID>/Documents/
  if (currentDocDir && normalized.includes('/Containers/Data/Application/')) {
    const match = normalized.match(/\/Containers\/Data\/Application\/[^/]+(\/.*)$/);
    if (match && match[1]) {
      const subPath = match[1]; // 예: /Documents/LoopyMedia/... 또는 /Library/Caches/...
      const containerRoot = currentDocDir.replace(/\/Documents\/$/, '');

      // 2-A. 현재 컨테이너 루트 기준 동일 상대 경로 확인
      const candidate1 = `${containerRoot}${subPath}`;
      try {
        const info1 = await FileSystem.getInfoAsync(candidate1);
        if (info1.exists) return candidate1;
      } catch {}

      // 2-B. Documents 하위 경로인 경우
      if (subPath.startsWith('/Documents/')) {
        const candidateDoc = `${currentDocDir}${subPath.replace(/^\/Documents\//, '')}`;
        try {
          const infoDoc = await FileSystem.getInfoAsync(candidateDoc);
          if (infoDoc.exists) return candidateDoc;
        } catch {}
      }

      // 2-C. 파일명 단독으로 LoopyMedia 또는 Documents 검색
      const rawFileName = subPath.split('/').pop();
      if (rawFileName) {
        let decodedFileName = rawFileName;
        try {
          decodedFileName = decodeURIComponent(rawFileName);
        } catch {}

        const fallbackCandidates = [
          `${currentDocDir}LoopyMedia/${decodedFileName}`,
          `${currentDocDir}LoopyMedia/${rawFileName}`,
          `${currentDocDir}${decodedFileName}`,
          `${currentDocDir}${rawFileName}`,
          `${FileSystem.cacheDirectory || ''}ExponentDocumentPicker/${decodedFileName}`,
          `${FileSystem.cacheDirectory || ''}ExponentDocumentPicker/${rawFileName}`,
        ];

        for (const candidate of fallbackCandidates) {
          try {
            const info = await FileSystem.getInfoAsync(candidate);
            if (info.exists) return candidate;
          } catch {}
        }
      }
    }
  }

  return normalized;
}

/**
 * 로컬 파일이 실제 디바이스 파일시스템에 존재하는지 안전하게 검사
 */
export async function checkLocalFileExists(uri?: string | null): Promise<boolean> {
  if (!uri) return false;
  if (uri.startsWith('http://') || uri.startsWith('https://')) return true;
  try {
    const formatted = uri.startsWith('/') && !uri.startsWith('//') ? `file://${uri}` : uri;
    const info = await FileSystem.getInfoAsync(formatted);
    return Boolean(info.exists);
  } catch {
    return false;
  }
}
