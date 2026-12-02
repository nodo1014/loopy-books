import { ExportedFileItem, FolderItem } from '../types';
import { isValidYouTubeVideoId } from '../core/mediaUrlUtils';

export function parseSizeToBytes(file: ExportedFileItem): number {
  if (file.fileSize) {
    const num = parseFloat(file.fileSize.replace(/[^0-9.]/g, ''));
    if (!isNaN(num)) {
      if (file.fileSize.toLowerCase().includes('mb')) return num * 1024 * 1024;
      if (file.fileSize.toLowerCase().includes('kb')) return num * 1024;
      if (file.fileSize.toLowerCase().includes('b')) return num;
    }
  }
  if (file.content) return file.content.length;
  return 10240;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 파일명을 마지막 확장자 기준으로 분리한다. (예: 'lesson.ko.srt' → { base: 'lesson.ko', ext: '.srt' }) */
export function splitFileName(fileName: string): { base: string; ext: string } {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return { base: fileName, ext: '' };
  return { base: fileName.slice(0, dot), ext: fileName.slice(dot) };
}

export function formatDateFull(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}.${m}.${day} ${h}:${min}`;
}

export interface FlatFolderNode {
  type: 'folder';
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  depth: number;
  childFolderCount: number;
  childFileCount: number;
  totalBytes: number;
}

export interface FlatFileNode {
  type: 'file';
  id: string;
  file: ExportedFileItem;
  depth: number;
}

export type FlatTreeNode = FlatFolderNode | FlatFileNode;

/**
 * 윈도우/맥 탐색기용 계층형 트리 평탄화 빌더
 */
export function buildHierarchicalTree(
  folders: FolderItem[],
  files: ExportedFileItem[],
  expandedFolderIds: Set<string>,
  sortBy: 'newest' | 'oldest' | 'name' | 'size',
  searchQuery: string = ''
): { flatNodes: FlatTreeNode[]; matchedCount: number } {
  const q = searchQuery.trim().toLowerCase();
  const validFolderIdSet = new Set(folders.map(f => f.id));

  // 1. 각 폴더별 직속 자식 파일/폴더 매핑
  const childFoldersMap = new Map<string | null, FolderItem[]>();
  const childFilesMap = new Map<string | null, ExportedFileItem[]>();

  for (const f of folders) {
    const pId = f.parentId && validFolderIdSet.has(f.parentId) ? f.parentId : null;
    if (!childFoldersMap.has(pId)) childFoldersMap.set(pId, []);
    childFoldersMap.get(pId)!.push(f);
  }

  for (const file of files) {
    const fId = file.folderId && validFolderIdSet.has(file.folderId) ? file.folderId : null;
    if (!childFilesMap.has(fId)) childFilesMap.set(fId, []);
    childFilesMap.get(fId)!.push(file);
  }

  // 2. 검색 시 매칭 검사 및 상위 폴더 자동 펼침 Set
  const autoExpandSet = new Set<string>();
  const matchedFileIds = new Set<string>();
  const matchedFolderIds = new Set<string>();

  const getParentChain = (folderId: string): string[] => {
    const chain: string[] = [];
    let curr = folders.find(f => f.id === folderId);
    while (curr && curr.parentId) {
      chain.push(curr.parentId);
      curr = folders.find(f => f.id === curr!.parentId);
    }
    return chain;
  };

  if (q) {
    for (const f of folders) {
      if (f.name.toLowerCase().includes(q)) {
        matchedFolderIds.add(f.id);
        getParentChain(f.id).forEach(id => autoExpandSet.add(id));
      }
    }

    for (const file of files) {
      const match =
        file.fileName.toLowerCase().includes(q) ||
        (file.videoTitle && file.videoTitle.toLowerCase().includes(q)) ||
        (file.content && file.content.toLowerCase().includes(q));
      if (match) {
        matchedFileIds.add(file.id);
        if (file.folderId) {
          autoExpandSet.add(file.folderId);
          getParentChain(file.folderId).forEach(id => autoExpandSet.add(id));
        }
      }
    }
  }

  // 3. 폴더별 총 용량 재귀 계산
  const folderTotalBytes = new Map<string, number>();
  const calculateFolderBytes = (folderId: string): number => {
    if (folderTotalBytes.has(folderId)) return folderTotalBytes.get(folderId)!;
    let sum = 0;
    const directFiles = childFilesMap.get(folderId) || [];
    for (const file of directFiles) {
      sum += parseSizeToBytes(file);
    }
    const directSubFolders = childFoldersMap.get(folderId) || [];
    for (const sub of directSubFolders) {
      sum += calculateFolderBytes(sub.id);
    }
    folderTotalBytes.set(folderId, sum);
    return sum;
  };

  for (const f of folders) {
    calculateFolderBytes(f.id);
  }

  // 4. 정렬 함수
  const sortFolders = (list: FolderItem[]) => {
    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return b.createdAt - a.createdAt;
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'name') return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (sortBy === 'size') return (folderTotalBytes.get(b.id) || 0) - (folderTotalBytes.get(a.id) || 0);
      return 0;
    });
  };

  const sortFiles = (list: ExportedFileItem[]) => {
    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return b.createdAt - a.createdAt;
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'name') return a.fileName.localeCompare(b.fileName, undefined, { sensitivity: 'base' });
      if (sortBy === 'size') return parseSizeToBytes(b) - parseSizeToBytes(a);
      return 0;
    });
  };

  // 5. 트리 순회 및 평탄화
  const result: FlatTreeNode[] = [];
  let matchedCount = 0;

  const traverse = (parentId: string | null, depth: number) => {
    const rawFolders = childFoldersMap.get(parentId) || [];
    const rawFiles = childFilesMap.get(parentId) || [];

    const sortedFolders = sortFolders(rawFolders);
    const sortedFiles = sortFiles(rawFiles);

    for (const folder of sortedFolders) {
      const isMatchedFolder = q ? matchedFolderIds.has(folder.id) : true;
      const isFolderOrChildMatched = q
        ? isMatchedFolder || autoExpandSet.has(folder.id)
        : true;

      if (q && !isFolderOrChildMatched) continue;

      if (isMatchedFolder) matchedCount++;

      const directSubs = childFoldersMap.get(folder.id) || [];
      const directF = childFilesMap.get(folder.id) || [];

      result.push({
        type: 'folder',
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId,
        createdAt: folder.createdAt,
        depth,
        childFolderCount: directSubs.length,
        childFileCount: directF.length,
        totalBytes: folderTotalBytes.get(folder.id) || 0,
      });

      const isExpanded = q ? autoExpandSet.has(folder.id) || expandedFolderIds.has(folder.id) : expandedFolderIds.has(folder.id);
      if (isExpanded) {
        traverse(folder.id, depth + 1);
      }
    }

    for (const file of sortedFiles) {
      if (q && !matchedFileIds.has(file.id)) continue;
      if (q) matchedCount++;

      result.push({
        type: 'file',
        id: file.id,
        file,
        depth,
      });
    }
  };

  traverse(null, 0);

  return { flatNodes: result, matchedCount };
}

export function getFormatMeta(format: string) {
  // ⭐️ 미니멀리즘 & 독바 연계 톤다운 회색 계열 팔레트
  const defaultBg = 'rgba(160, 165, 175, 0.12)';
  const defaultBorder = 'rgba(160, 165, 175, 0.22)';
  const defaultBadgeBg = '#4b5058';

  switch (format) {
    case 'video':
      return {
        label: 'VIDEO',
        fullName: '동영상 미디어',
        iconName: 'videocam' as const,
        color: '#8d949e',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'audio':
      return {
        label: 'AUDIO',
        fullName: '오디오 음원',
        iconName: 'musical-notes' as const,
        color: '#9aa0a8',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'smi':
      return {
        label: 'SMI',
        fullName: 'SAMI 2중 자막',
        iconName: 'book' as const,
        color: '#94969e',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'srt':
      return {
        label: 'SRT',
        fullName: '타임코드 자막',
        iconName: 'book' as const,
        color: '#94969e',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'pdf':
      return {
        label: 'PDF',
        fullName: 'PDF 문서',
        iconName: 'document-text' as const,
        color: '#9fa1a8',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'txt':
      return {
        label: 'TXT',
        fullName: '텍스트 자막',
        iconName: 'document-text-outline' as const,
        color: '#8f949c',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'csv':
      return {
        label: 'CSV',
        fullName: '단어장 / 스프레드시트',
        iconName: 'grid-outline' as const,
        color: '#919996',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'epub':
      return {
        label: 'EPUB',
        fullName: '전자책 (eBook)',
        iconName: 'book-outline' as const,
        color: '#9a968f',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'zip':
    case 'rar':
    case '7z':
      return {
        label: 'ZIP',
        fullName: '압축 아카이브',
        iconName: 'archive-outline' as const,
        color: '#96969b',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
      return {
        label: 'IMG',
        fullName: '이미지 파일',
        iconName: 'image-outline' as const,
        color: '#8f979c',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
    default:
      return {
        label: (format || 'FILE').toUpperCase().slice(0, 4),
        fullName: `${(format || '기타').toUpperCase()} 파일`,
        iconName: 'document-outline' as const,
        color: '#94989e',
        bg: defaultBg,
        border: defaultBorder,
        badgeBg: defaultBadgeBg,
      };
  }
}

export function getFileDuration(file: ExportedFileItem): string | null {
  if (file.duration && file.duration.trim().length > 0) {
    return file.duration;
  }
  if (file.durationSeconds && file.durationSeconds > 0) {
    const mins = Math.floor(file.durationSeconds / 60);
    const secs = String(file.durationSeconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }
  return null;
}

export function parseDurationToSeconds(durationStr?: string | null): number {
  if (!durationStr) return 0;
  const parts = durationStr.split(':').map(p => parseInt(p, 10));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

/**
 * 썸네일 URI가 실제 렌더링 가능한 유효 이미지 경로인지 엄격 검증
 * - 비디오/오디오/자막/문서 원본 미디어 파일 경로는 썸네일로 취급하지 않음
 * - YouTube 가상 ID (web-, file-, local-) 기반의 잘못된 404 URL 제외
 */
export function isValidImageThumbUri(uri?: string | null): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;

  // 비디오/오디오/문서 파일 확장자인 경우 가짜 썸네일로 판정
  const cleanPath = trimmed.toLowerCase().split('?')[0].split('#')[0];
  const invalidExts = [
    '.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi', '.3gp', '.wmv',
    '.mp3', '.m4a', '.wav', '.flac', '.aac', '.ogg', '.opus',
    '.srt', '.smi', '.lrc', '.vtt', '.pdf', '.epub', '.csv', '.txt',
  ];
  if (invalidExts.some((ext) => cleanPath.endsWith(ext))) {
    return false;
  }

  // YouTube 썸네일 URL인 경우 유효한 11자리 비디오 ID인지 확인
  if (cleanPath.includes('img.youtube.com/vi/') || cleanPath.includes('i.ytimg.com/vi/')) {
    const match = trimmed.match(/\/vi\/([^/?#]+)/);
    if (match && match[1]) {
      const vid = match[1];
      return isValidYouTubeVideoId(vid);
    }
  }

  return true;
}

/**
 * 파일 아이템 및 추출 캐시로부터 유효한 썸네일 URI 획득
 */
export function getEffectiveFileThumbnail(
  file?: ExportedFileItem | null,
  cachedThumb?: string | null
): string | undefined {
  if (!file) return undefined;
  if (isValidImageThumbUri(cachedThumb)) {
    return cachedThumb!;
  }
  if (isValidImageThumbUri(file.thumb)) {
    return file.thumb!;
  }
  if (file.youtubeId && isValidYouTubeVideoId(file.youtubeId)) {
    return `https://img.youtube.com/vi/${file.youtubeId}/hqdefault.jpg`;
  }
  return undefined;
}

