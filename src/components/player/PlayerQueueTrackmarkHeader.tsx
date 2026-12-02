import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { styles, HUB_TOKENS } from './PlayerQueueTrackmarkModal.styles';
import { IosSegmentedTabs, IosSegmentedTabItem } from './IosSegmentedTabs';

export type QueueTrackmarkTab = 'bookmarks' | 'queue' | 'abLoops' | 'trackmarks';

interface HeaderProps {
  activeTab: QueueTrackmarkTab;
  onTabChange: (tab: QueueTrackmarkTab) => void;
  bookmarkCount?: number;
  queueCount: number;
  trackmarkCount?: number;
  abLoopCount?: number;
  isEditing: boolean;
  canEdit: boolean;
  onClose: () => void;
  onToggleEditing: () => void;
  tokens: typeof HUB_TOKENS;
}

export const PlayerQueueTrackmarkHeader: React.FC<HeaderProps> = React.memo(({
  activeTab,
  onTabChange,
  bookmarkCount = 0,
  queueCount,
  trackmarkCount = 0,
  abLoopCount,
  isEditing,
  canEdit,
  onClose,
  onToggleEditing,
  tokens,
}) => {
  const effectiveLoopCount = abLoopCount ?? trackmarkCount;
  const editColor = tokens.accent;

  const tabItems = useMemo<readonly IosSegmentedTabItem<QueueTrackmarkTab>[]>(
    () => [
      {
        key: 'bookmarks',
        label: '북마크 문장',
        accessibilityLabel: `북마크 문장 탭, 총 ${bookmarkCount}개`,
      },
      {
        key: 'abLoops',
        label: 'AB 루프',
        accessibilityLabel: `AB 루프 탭, 총 ${effectiveLoopCount}개`,
      },
      {
        key: 'queue',
        label: '목록',
        accessibilityLabel: `재생목록 탭, 총 ${queueCount}곡`,
      },
    ],
    [bookmarkCount, queueCount, effectiveLoopCount]
  );

  return (
    <View style={[styles.header, { borderBottomColor: tokens.headerBorder }]}>
      {/* 1. 좌측 닫기 버튼 */}
      <View style={styles.headerLeft}>
        <TouchableOpacity
          style={[styles.headerCloseBtn, { backgroundColor: tokens.closeBtnBg }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onClose();
          }}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          activeOpacity={0.6}
          accessibilityLabel="시트 닫기"
        >
          <Ionicons name="chevron-down" size={20} color={tokens.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* 2. 중앙 iOS 스타일 세그먼트 탭 (북마크 문장 / 목록 / 트랙마크) */}
      <View style={styles.headerCenter}>
        <IosSegmentedTabs
          items={tabItems}
          activeKey={activeTab === 'trackmarks' ? 'abLoops' : activeTab}
          onChange={onTabChange}
        />
      </View>

      {/* 3. 우측 액션 버튼 (편집) */}
      <View style={styles.headerRight}>
        {canEdit ? (
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onToggleEditing();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.6}
            accessibilityLabel={isEditing ? '편집 완료' : '목록 편집'}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.headerActionText,
                {
                  color: editColor,
                  fontWeight: isEditing ? '700' : '600',
                },
              ]}
            >
              {isEditing ? '완료' : '편집'}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>
    </View>
  );
});

PlayerQueueTrackmarkHeader.displayName = 'PlayerQueueTrackmarkHeader';
