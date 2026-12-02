import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, AppStateStatus, FlatList, ListRenderItemInfo, Platform } from 'react-native';
import { PlayerQueueItem } from '../../types';
import { ThemeTokens } from '../../theme';
import { PlayerPlaylistQueueItemRow } from './PlayerPlaylistQueueItemRow';
import { styles } from './PlayerPlaylistQueueModal.styles';

export interface PlayerPlaylistQueueListProps {
  items: PlayerQueueItem[];
  currentIndex: number;
  isEditing: boolean;
  selectedIndices?: Set<number>;
  trackmarksMap?: Record<string, number>;
  onPlayItem: (index: number) => void;
  onRemoveItem: (index: number) => void;
  onMoveItem: (index: number, direction: -1 | 1) => void;
  onToggleSelect?: (index: number) => void;
  onLongPressSelect?: (index: number) => void;
  colors: ThemeTokens;
  hasMiniControls: boolean;
}

export const PlayerPlaylistQueueList: React.FC<PlayerPlaylistQueueListProps> = React.memo(({
  items,
  currentIndex,
  isEditing,
  selectedIndices,
  trackmarksMap,
  onPlayItem,
  onRemoveItem,
  onMoveItem,
  colors,
  hasMiniControls,
}) => {
  const listRef = useRef<FlatList<PlayerQueueItem>>(null);

  // ⭐️ 0->target 바텀시트 애니메이션 및 PIP/백그라운드 복귀 시 FlatList 뷰포트 레이아웃 복원
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        // AppState foreground / PIP exit 복귀 시 레이아웃 invalidation 보장
        listRef.current?.recordInteraction?.();
      }
    };
    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, []);

  const handleLayout = useCallback(() => {
    // 바텀시트가 0에서 목표 높이에 안착하거나 리사이즈될 때 FlatList 가상화 윈도우 인터랙션 동기화
    listRef.current?.recordInteraction?.();
  }, []);

  const keyExtractor = useCallback((item: PlayerQueueItem, index: number) => {
    return `pq-${item.youtubeId || item.localId || 'pl'}-${index}`;
  }, []);

  const renderItem = useCallback(({ item, index }: ListRenderItemInfo<PlayerQueueItem>) => {
    const vid = item.youtubeId || item.localId || '';
    const trackCount = trackmarksMap?.[vid] || 0;
    return (
      <PlayerPlaylistQueueItemRow
        item={item}
        index={index}
        isCurrent={index === currentIndex}
        isEditing={isEditing}
        isFirst={index === 0}
        isLast={index === items.length - 1}
        trackmarkCount={trackCount}
        onPlay={onPlayItem}
        onRemove={onRemoveItem}
        onMove={onMoveItem}
        colors={colors}
        isDark={true}
      />
    );
  }, [
    currentIndex,
    isEditing,
    items.length,
    trackmarksMap,
    onPlayItem,
    onRemoveItem,
    onMoveItem,
    colors,
  ]);

  return (
    <FlatList
      ref={listRef}
      style={styles.list}
      data={items}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      extraData={`${currentIndex}_${isEditing}_${selectedIndices?.size ?? 0}`}
      onLayout={handleLayout}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.listContent,
        hasMiniControls ? { paddingBottom: 16 } : undefined,
      ]}
      initialNumToRender={15}
      maxToRenderPerBatch={10}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
    />
  );
});

PlayerPlaylistQueueList.displayName = 'PlayerPlaylistQueueList';
