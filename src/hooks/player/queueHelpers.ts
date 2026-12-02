import { PlayerQueueItem, ExportedFileItem, PlayerQueueState } from '../../types';
import { isPlayableStreamUrl } from '../../core/mediaUrlUtils';

/**
 * ⭐️ 재생시 플레이리스트 최대 보관 개수 (100개 초과 시 오래된 항목부터 자동 제거)
 */
export const MAX_PLAYLIST_QUEUE_ITEMS = 100;

/**
 * ⭐️ 큐 항목 수가 최대 제한(기본 100개)을 초과하면
 * 현재 재생 위치(index)를 보존하면서 오래된 항목(앞쪽)부터 자동으로 제거합니다.
 */
export function enforceQueueLimit(
  queue: PlayerQueueState,
  maxItems: number = MAX_PLAYLIST_QUEUE_ITEMS
): PlayerQueueState {
  if (!queue || queue.items.length <= maxItems) {
    return queue;
  }

  const items = [...queue.items];
  let index = Math.max(0, Math.min(queue.index, items.length - 1));

  while (items.length > maxItems) {
    if (index > 0) {
      items.shift();
      index -= 1;
    } else {
      items.pop();
    }
  }

  return {
    ...queue,
    items,
    index,
  };
}

/**
 * ⭐️ 큐 항목이 실제 로컬 기기 파일(localQueue 대상)인지 판별
 * - 웹 비디오(web- ID, http/https 스트림, YouTube ID)와 로컬 파일을 엄격히 분리합니다.
 */
export function isLocalQueueItem(item: PlayerQueueItem | null | undefined): boolean {
  if (!item) return false;
  const id = item.localId || item.youtubeId || '';
  if (id.startsWith('web-')) return false;

  const uri = item.localUri || item.streamUrl || '';
  if (uri.startsWith('http://') || uri.startsWith('https://')) {
    return false;
  }

  if (uri.startsWith('file://') || (uri.startsWith('/') && !uri.startsWith('//'))) {
    return true;
  }

  if (
    id.startsWith('file-') ||
    id.startsWith('export-') ||
    id.startsWith('local-') ||
    id.startsWith('wifi-')
  ) {
    return true;
  }

  return false;
}

/**
 * ⭐️ 큐 상태가 로컬 플레이리스트 큐인지 판별
 */
export function isLocalQueueState(queue: PlayerQueueState | null | undefined): boolean {
  if (!queue) return false;
  if (queue.name === '로컬 재생목록') return true;
  if (queue.items.length > 0 && queue.items.every((it) => isLocalQueueItem(it))) {
    return true;
  }
  return false;
}

/**
 * ⭐️ 단일 큐 항목이 재생 가능한 로컬 파일 또는 유효한 스트림/URL을 가졌는지 검사
 */
export function isPlayableMediaItem(
  item: PlayerQueueItem | null | undefined,
  exportedFiles: ExportedFileItem[]
): boolean {
  if (!item) return false;
  const isRealLocal = isLocalQueueItem(item);
  if (isRealLocal) {
    const localId = item.localId || item.youtubeId;
    const localFileExists = exportedFiles.some(
      (f) => (localId && f.id === localId) || (item.localUri && f.fileUri === item.localUri)
    );
    if (!localFileExists && !item.localUri) {
      return false;
    }
  }
  const hasPlayableStream = Boolean(item.localUri && isPlayableStreamUrl(item.localUri));
  const hasYoutubeId = Boolean(
    item.youtubeId &&
    !item.youtubeId.startsWith('web-') &&
    !item.youtubeId.startsWith('file-') &&
    !item.youtubeId.startsWith('export-') &&
    !item.youtubeId.startsWith('local-') &&
    !item.youtubeId.startsWith('wifi-')
  );
  const hasUrl = Boolean(item.url);
  return Boolean(isRealLocal || hasPlayableStream || hasYoutubeId || hasUrl);
}

function isSameQueueItem(a: PlayerQueueItem, b: PlayerQueueItem): boolean {
  if (a.localId && b.localId && a.localId === b.localId) return true;
  if (a.localUri && b.localUri && a.localUri === b.localUri) return true;
  if (a.youtubeId && b.youtubeId && a.youtubeId === b.youtubeId) return true;
  if (a.url && b.url && a.url === b.url) return true;
  return false;
}

/**
 * ⭐️ 새로 열기한 미디어를 해당 도메인 큐(웹/로컬)에 자동 누적하고
 * 항상 최상위(index: 0, 맨 앞)에 배치하여 즉시 재생되도록 구성합니다.
 * - 로컬 항목과 웹 항목은 절대 한 큐에 섞이지 않도록 필터링합니다.
 */
export function insertOrUpdateQueue(
  currentQueue: PlayerQueueState | null,
  newItem: PlayerQueueItem,
  fallbackQueueName: string
): PlayerQueueState {
  const targetIsLocal = isLocalQueueItem(newItem);

  if (currentQueue && currentQueue.items.length > 0) {
    // 같은 도메인(로컬이면 로컬만, 웹이면 웹만) 항목만 유지하여 혼입 원천 차단
    const domainMatchedItems = currentQueue.items.filter(
      (qi) => isLocalQueueItem(qi) === targetIsLocal
    );

    const existing = domainMatchedItems.find((qi) => isSameQueueItem(newItem, qi));
    const mergedTopItem: PlayerQueueItem = existing
      ? {
          ...existing,
          ...newItem,
          title: newItem.title || existing.title,
          channelTitle: newItem.channelTitle || existing.channelTitle,
          duration: newItem.duration || existing.duration,
          durationSeconds: newItem.durationSeconds ?? existing.durationSeconds,
          thumb: newItem.thumb || existing.thumb,
          localUri: newItem.localUri || existing.localUri,
          streamUrl: newItem.streamUrl || existing.streamUrl,
          url: newItem.url || existing.url,
          isShorts: newItem.isShorts ?? existing.isShorts,
        }
      : newItem;

    const restItems = domainMatchedItems.filter((qi) => !isSameQueueItem(newItem, qi));
    const updatedItems = [mergedTopItem, ...restItems];

    return enforceQueueLimit({
      name: currentQueue.name || fallbackQueueName,
      items: updatedItems,
      index: 0,
    });
  }

  return {
    name: fallbackQueueName,
    items: [newItem],
    index: 0,
  };
}

/**
 * ⭐️ 재생 큐에서 복수 인덱스 항목 일괄 삭제 (선택 삭제)
 */
export function removeQueueItemsAtIndices(
  currentQueue: PlayerQueueState,
  indices: number[]
): { updatedQueue: PlayerQueueState | null; removedCount: number } {
  const validIndices = Array.from(
    new Set(indices.filter((idx) => idx >= 0 && idx < currentQueue.items.length))
  );
  if (validIndices.length === 0) {
    return { updatedQueue: currentQueue, removedCount: 0 };
  }

  const removeSet = new Set(validIndices);
  const newItems = currentQueue.items.filter((_, i) => !removeSet.has(i));
  if (newItems.length === 0) {
    return { updatedQueue: null, removedCount: validIndices.length };
  }

  const removedBeforeCurrent = validIndices.filter((idx) => idx < currentQueue.index).length;
  let newIndex = currentQueue.index - removedBeforeCurrent;
  if (removeSet.has(currentQueue.index)) {
    newIndex = Math.min(Math.max(0, newIndex), newItems.length - 1);
  } else {
    newIndex = Math.min(Math.max(0, newIndex), newItems.length - 1);
  }

  return {
    updatedQueue: {
      ...currentQueue,
      items: newItems,
      index: newIndex,
    },
    removedCount: validIndices.length,
  };
}

/**
 * ⭐️ 재생 큐 내 항목 순서 이동 (위 / 아래)
 */
export function moveQueueItemAtIndex(
  currentQueue: PlayerQueueState,
  index: number,
  direction: -1 | 1
): PlayerQueueState | null {
  const targetIndex = index + direction;
  if (
    index < 0 ||
    index >= currentQueue.items.length ||
    targetIndex < 0 ||
    targetIndex >= currentQueue.items.length
  ) {
    return null;
  }

  const newItems = [...currentQueue.items];
  const temp = newItems[index];
  newItems[index] = newItems[targetIndex];
  newItems[targetIndex] = temp;

  let newIndex = currentQueue.index;
  if (currentQueue.index === index) {
    newIndex = targetIndex;
  } else if (currentQueue.index === targetIndex) {
    newIndex = index;
  }

  return {
    ...currentQueue,
    items: newItems,
    index: newIndex,
  };
}

/**
 * ⭐️ 입력된 링크/미디어 배열로부터 100개 제한이 적용된 새 PlayerQueueState 생성
 */
export function buildPlaylistQueueState(
  name: string,
  items: {
    youtubeId?: string | null;
    localId?: string | null;
    localUri?: string | null;
    streamUrl?: string | null;
    url?: string | null;
    thumb?: string | null;
    title: string;
    channelTitle?: string;
    duration?: string;
    isShorts?: boolean;
  }[],
  startIndex: number = 0
): PlayerQueueState | null {
  const queueItems: PlayerQueueItem[] = items
    .filter((l) => l && (l.youtubeId || l.localId || l.streamUrl || l.localUri || l.url))
    .map((l) => {
      const candidateStream = l.streamUrl || l.localUri;
      const validStream =
        candidateStream && isPlayableStreamUrl(candidateStream) ? candidateStream : undefined;
      return {
        youtubeId: l.youtubeId || undefined,
        localId: l.localId || undefined,
        localUri: validStream,
        url: l.url || undefined,
        thumb: l.thumb || undefined,
        title: l.title,
        channelTitle: l.channelTitle,
        duration: l.duration,
        isShorts: l.isShorts,
        mediaType: l.localId || validStream ? ('video' as const) : undefined,
      };
    });
  if (queueItems.length === 0) return null;

  let resolvedStart = -1;
  const rest = items.slice(Math.max(0, Math.min(startIndex, items.length - 1)));
  const startItem = rest.find(
    (l) => l && (l.youtubeId || l.localId || l.streamUrl || l.localUri || l.url)
  );
  if (startItem) {
    resolvedStart = queueItems.findIndex(
      (qi) =>
        (startItem.localId && qi.localId === startItem.localId) ||
        (startItem.youtubeId && qi.youtubeId === startItem.youtubeId) ||
        (startItem.url && qi.url === startItem.url) ||
        (startItem.title && qi.title === startItem.title)
    );
  }
  if (resolvedStart < 0) resolvedStart = 0;

  const targetDomainLocal = isLocalQueueItem(queueItems[resolvedStart]);
  const domainFiltered = queueItems.filter((qi) => isLocalQueueItem(qi) === targetDomainLocal);
  if (domainFiltered.length === 0) return null;

  const filteredStart = Math.max(
    0,
    domainFiltered.findIndex((qi) => isSameQueueItem(qi, queueItems[resolvedStart]))
  );

  const orderedItems =
    filteredStart > 0
      ? [
          domainFiltered[filteredStart],
          ...domainFiltered.slice(filteredStart + 1),
          ...domainFiltered.slice(0, filteredStart),
        ]
      : domainFiltered;

  return enforceQueueLimit({
    name,
    items: orderedItems,
    index: 0,
  });
}
