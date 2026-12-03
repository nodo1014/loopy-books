import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Repeat,
  SkipForward,
  Square,
  Trash2,
  X,
} from 'lucide-react-native';
import { usePlayerCoarsePosition } from '../../context/PlayerContext';
import { HIT_SLOP_44 } from '../../theme/tokens';
import { formatTime } from '../../utils/formatTime';
import type { PlayerTrackmarksViewProps } from './types';

function isSameAbRange(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return Math.abs(aStart - bStart) < 0.3 && Math.abs(aEnd - bEnd) < 0.3;
}

export const PlayerTrackmarksView = React.memo(function PlayerTrackmarksView({
  durationSec,
  channelSkipIntroSec,
  channelSkipEndingSec,
  colors,
  isDark,
  onSeek,
  onSetSkipIntro,
  onRemoveSkipIntro,
  onSetSkipEnding,
  onRemoveSkipEnding,
  studyModeActive = false,
  abLoop,
  savedAbLoops = [],
  onToggleAbLoopPoint,
  onActivateSavedAbLoop,
  onDeleteSavedAbLoop,
  onClearCurrentAbLoop,
}: PlayerTrackmarksViewProps) {
  const positionSec = usePlayerCoarsePosition();
  const cardBg = colors.bgGrouped;
  const pressedBg = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const dividerColor = colors.borderSubtle;

  // 현재 에피소드의 종료 지점 절대 초 (durationSec - skipEndingSec)
  const currentEpEndingSec =
    channelSkipEndingSec && channelSkipEndingSec > 0 && durationSec > channelSkipEndingSec
      ? durationSec - channelSkipEndingSec
      : channelSkipEndingSec && channelSkipEndingSec > 0
      ? Math.max(0, durationSec - 5)
      : null;

  const isIntroSet = Boolean(channelSkipIntroSec && channelSkipIntroSec > 0);
  const isEndingSet = Boolean(channelSkipEndingSec && channelSkipEndingSec > 0 && currentEpEndingSec != null);

  const isCurrentAbActive = Boolean(abLoop?.active && abLoop.endSec > abLoop.startSec);
  const isCurrentAbPendingB = Boolean(abLoop && !abLoop.active);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.groupedCard, { backgroundColor: cardBg, borderColor: dividerColor }]}>
          {/* 1. 시작 건너뛰기 행 */}
          <Pressable
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              if (isIntroSet) {
                onSeek(channelSkipIntroSec!);
              } else {
                onSetSkipIntro(positionSec);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={isIntroSet ? '시작 건너뛰기 이동' : '시작 건너뛰기 등록'}
          >
            <View style={styles.rowLeft}>
              <SkipForward size={17} color={colors.textPrimary} strokeWidth={2.2} />
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                시작 건너뛰기
              </Text>
            </View>

            <View style={styles.rowRight}>
              {isIntroSet ? (
                <>
                  <Text style={[styles.timeBadge, { color: colors.brandAccent }]}>
                    {formatTime(channelSkipIntroSec!)}
                  </Text>
                  <Pressable
                    style={styles.iconBtn}
                    onPress={(e) => {
                      e.stopPropagation();
                      onRemoveSkipIntro();
                    }}
                    hitSlop={HIT_SLOP_44}
                    accessibilityLabel="시작 건너뛰기 삭제"
                  >
                    <Trash2 size={16} color={colors.textSecondary} />
                  </Pressable>
                </>
              ) : (
                <Text style={[styles.quickAddText, { color: colors.brandAccent }]}>
                  + {formatTime(positionSec)} 등록
                </Text>
              )}
            </View>
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: dividerColor }]} />

          {/* 2. 조기 종료 행 */}
          <Pressable
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              if (isEndingSet) {
                onSeek(currentEpEndingSec!);
              } else {
                onSetSkipEnding(positionSec);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={isEndingSet ? '조기 종료 지점 이동' : '조기 종료 지점 등록'}
          >
            <View style={styles.rowLeft}>
              <Square size={15} color={colors.textPrimary} strokeWidth={2.2} />
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                조기 종료
              </Text>
            </View>

            <View style={styles.rowRight}>
              {isEndingSet ? (
                <>
                  <Text style={[styles.timeBadge, { color: colors.textPrimary }]}>
                    {formatTime(currentEpEndingSec!)}
                  </Text>
                  <Pressable
                    style={styles.iconBtn}
                    onPress={(e) => {
                      e.stopPropagation();
                      onRemoveSkipEnding();
                    }}
                    hitSlop={HIT_SLOP_44}
                    accessibilityLabel="조기 종료 삭제"
                  >
                    <Trash2 size={16} color={colors.textSecondary} />
                  </Pressable>
                </>
              ) : (
                <Text style={[styles.quickAddText, { color: colors.brandAccent }]}>
                  + {formatTime(positionSec)} 등록
                </Text>
              )}
            </View>
          </Pressable>
        </View>

        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
          현재 재생 위치로 등록하면 이 쇼의 모든 에피소드에 적용됩니다.
        </Text>

        {/* 3. A-B 루프 저장 / 목록 섹션 (집중모드 전용) */}
        {studyModeActive ? (
          <>
            <View style={styles.abSectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            A-B 루프
          </Text>
          {onToggleAbLoopPoint ? (
            <Pressable
              onPress={onToggleAbLoopPoint}
              hitSlop={HIT_SLOP_44}
              accessibilityRole="button"
            >
              <Text style={[styles.quickAddText, { color: colors.brandAccent }]}>
                {isCurrentAbPendingB
                  ? `B 찍기 (${formatTime(positionSec)})`
                  : isCurrentAbActive
                    ? 'A-B 해제'
                    : `+ A 찍기 (${formatTime(positionSec)})`}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {isCurrentAbPendingB && abLoop ? (
          <View style={[styles.groupedCard, { backgroundColor: cardBg, borderColor: dividerColor, marginBottom: 10 }]}>
            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <Repeat size={16} color={colors.brandAccent} strokeWidth={2.2} />
                <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                  A 지점: {formatTime(abLoop.startSec)}
                </Text>
              </View>
              <Pressable
                style={styles.iconBtn}
                onPress={onClearCurrentAbLoop}
                hitSlop={HIT_SLOP_44}
                accessibilityLabel="A 지점 취소"
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {savedAbLoops.length > 0 ? (
          <View style={[styles.groupedCard, { backgroundColor: cardBg, borderColor: dividerColor }]}>
            {savedAbLoops.map((loop, idx) => {
              const isActive =
                isCurrentAbActive &&
                abLoop != null &&
                isSameAbRange(loop.startSec, loop.endSec, abLoop.startSec, abLoop.endSec);
              const segLenSec = Math.max(1, Math.round(loop.endSec - loop.startSec));
              return (
                <React.Fragment key={loop.id}>
                  {idx > 0 ? (
                    <View style={[styles.rowDivider, { backgroundColor: dividerColor }]} />
                  ) : null}
                  <Pressable
                    style={({ pressed }) => [
                      styles.row,
                      pressed && { backgroundColor: pressedBg },
                    ]}
                    onPress={() => onActivateSavedAbLoop?.(loop)}
                    accessibilityRole="button"
                    accessibilityLabel={`저장된 A-B 루프 ${formatTime(loop.startSec)} ~ ${formatTime(loop.endSec)}`}
                  >
                    <View style={styles.rowLeft}>
                      <Repeat
                        size={16}
                        color={isActive ? colors.brandAccent : colors.textSecondary}
                        strokeWidth={2.2}
                      />
                      <Text
                        style={[
                          styles.rowTitle,
                          {
                            color: isActive ? colors.brandAccent : colors.textPrimary,
                            fontWeight: isActive ? '600' : '500',
                          },
                        ]}
                      >
                        {formatTime(loop.startSec)} – {formatTime(loop.endSec)}
                      </Text>
                      <Text style={[styles.durationLabel, { color: colors.textSecondary }]}>
                        {segLenSec}초
                      </Text>
                    </View>

                    <View style={styles.rowRight}>
                      {isActive ? (
                        <Text style={[styles.activeHint, { color: colors.brandAccent }]}>
                          활성
                        </Text>
                      ) : null}
                      <Pressable
                        style={styles.iconBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          onDeleteSavedAbLoop?.(loop.id);
                        }}
                        hitSlop={HIT_SLOP_44}
                        accessibilityLabel="저장된 A-B 루프 삭제"
                      >
                        <Trash2 size={16} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                  </Pressable>
                </React.Fragment>
              );
            })}
          </View>
        ) : (
          <Text style={[styles.helperText, { color: colors.textSecondary }]}>
            저장된 A-B 루프가 없습니다. A-B 구간을 설정한 뒤 저장해 보세요.
          </Text>
        )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    paddingVertical: 12,
  },
  groupedCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 52,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.3,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeBadge: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  quickAddText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
    letterSpacing: -0.2,
    paddingHorizontal: 8,
    marginTop: 10,
  },
  abSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 20,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  durationLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  activeHint: {
    fontSize: 12,
    fontWeight: '600',
  },
});
