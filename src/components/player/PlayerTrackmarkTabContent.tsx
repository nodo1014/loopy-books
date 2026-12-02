import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SavedLoop } from '../../types';
import { ThumbnailService } from '../../services/thumbnailService';
import { formatAbLoopRange, formatTrackmarkDuration } from '../../core/trackmarkTimeUtils';
import { styles, HUB_TOKENS } from './PlayerQueueTrackmarkModal.styles';
import { styles as rowStyles, TRACKMARK_TOKENS } from './TrackmarkListModal.styles';
import { ACCENT_COLORS } from '../../theme/tokens';

interface Props {
  abLoops: SavedLoop[];
  isAbActive?: boolean;
  pointA?: number | null;
  pointB?: number | null;
  isEditing?: boolean;
  onSelectAbLoop: (loop: SavedLoop) => void;
  onDeleteAbLoop?: (id: number) => void;
  onClearAll?: () => void;
  tokens: typeof HUB_TOKENS;
}

export const PlayerTrackmarkTabContent: React.FC<Props> = React.memo(({
  abLoops,
  isAbActive = false,
  pointA = null,
  pointB = null,
  isEditing = false,
  onSelectAbLoop,
  onDeleteAbLoop,
  onClearAll,
  tokens,
}) => {
  const count = abLoops.length;
  const showEditBar = isEditing && count > 0;

  return (
    <View style={styles.contentContainer}>
      {/* 편집 모드 시 상단 전체 삭제 서브 툴바 */}
      {showEditBar && (
        <View style={styles.selectionBar}>
          <Text style={[styles.editBarInfoText, { color: tokens.textSecondary }]}>
            {`AB 루프 ${count}개`}
          </Text>

          <TouchableOpacity
            style={styles.clearAllBtn}
            onPress={onClearAll}
            activeOpacity={0.6}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="AB 루프 전체 삭제"
          >
            <Ionicons name="trash-outline" size={15} color={ACCENT_COLORS.rose.primary} style={{ marginRight: 4 }} />
            <Text style={[styles.clearAllText, { color: ACCENT_COLORS.rose.primary }]}>
              전체삭제
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* AB 루프 스크롤 목록 */}
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        {count === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="repeat-outline" size={36} color={tokens.textMuted} style={{ marginBottom: 8 }} />
            <Text style={[styles.emptyText, { color: tokens.textSecondary }]}>
              저장된 AB 루프가 없습니다.{'\n'}플레이어나 브라우저에서 A·B 구간을 설정해보세요!
            </Text>
          </View>
        ) : (
          abLoops.map((loop, idx) => {
            const isCurrent = Boolean(
              isAbActive &&
              pointA !== null &&
              pointB !== null &&
              Math.abs(pointA - loop.start) < 0.4 &&
              Math.abs(pointB - loop.end) < 0.4
            );
            const rangeLabel = formatAbLoopRange(loop.start, loop.end);
            const durationLabel = loop.end > loop.start ? formatTrackmarkDuration(loop.end - loop.start) : '';
            const effectiveThumb = ThumbnailService.getEffectiveThumb(loop.thumb, loop.videoId, loop.start);
            const snippet = loop.text || loop.title;

            return (
              <View
                key={loop.id ?? `ab-${idx}`}
                style={[
                  rowStyles.itemRowWrapper,
                  {
                    borderColor: isCurrent ? 'rgba(56, 189, 248, 0.40)' : 'rgba(255, 255, 255, 0.06)',
                    backgroundColor: isCurrent ? 'rgba(56, 189, 248, 0.08)' : 'transparent',
                    paddingHorizontal: isCurrent ? 8 : 4,
                  },
                ]}
              >
                <TouchableOpacity
                  style={rowStyles.itemRow}
                  activeOpacity={0.7}
                  onPress={() => onSelectAbLoop(loop)}
                >
                  <Text
                    style={[
                      rowStyles.indexNum,
                      { color: isCurrent ? ACCENT_COLORS.sky.primary : TRACKMARK_TOKENS.textMuted },
                    ]}
                  >
                    {idx + 1}
                  </Text>
                  <View
                    style={[
                      rowStyles.itemThumbWrap,
                      {
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        borderWidth: isCurrent ? 1.5 : 0,
                        borderColor: ACCENT_COLORS.sky.primary,
                      },
                    ]}
                  >
                    {effectiveThumb ? (
                      <Image source={{ uri: effectiveThumb }} style={rowStyles.itemThumb} resizeMode="cover" />
                    ) : (
                      <View style={rowStyles.itemThumbFallback}>
                        <Ionicons name="repeat" size={15} color={ACCENT_COLORS.sky.primary} />
                      </View>
                    )}
                    <View style={rowStyles.itemThumbSepiaOverlay} pointerEvents="none" />
                  </View>
                  <View style={rowStyles.itemMainCol}>
                    <View style={rowStyles.timeRow}>
                      {isCurrent && (
                        <Ionicons
                          name="play"
                          size={12}
                          color={ACCENT_COLORS.sky.primary}
                          style={{ marginRight: 4 }}
                        />
                      )}
                      <Text
                        style={[
                          rowStyles.timeText,
                          { color: isCurrent ? ACCENT_COLORS.sky.primary : TRACKMARK_TOKENS.textPrimary },
                        ]}
                      >
                        {rangeLabel}
                      </Text>
                      {Boolean(durationLabel) && (
                        <Text
                          style={[
                            rowStyles.durationText,
                            { color: isCurrent ? 'rgba(56, 189, 248, 0.75)' : TRACKMARK_TOKENS.textMuted },
                          ]}
                        >
                          {durationLabel}
                        </Text>
                      )}
                    </View>
                    {Boolean(snippet) && (
                      <Text style={[rowStyles.snippetText, { color: TRACKMARK_TOKENS.textSecondary }]} numberOfLines={1}>
                        {snippet}
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>

                {isEditing && (
                  <TouchableOpacity
                    style={rowStyles.deleteBtn}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      onDeleteAbLoop?.(loop.id);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    activeOpacity={0.6}
                    accessibilityLabel="AB 루프 삭제"
                  >
                    <Ionicons name="trash-outline" size={18} color={ACCENT_COLORS.rose.primary} />
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
});

PlayerTrackmarkTabContent.displayName = 'PlayerTrackmarkTabContent';
