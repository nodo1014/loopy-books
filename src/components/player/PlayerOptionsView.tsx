import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Download,
  ListPlus,
  Radio,
  Trash2,
} from 'lucide-react-native';
import { TYPOGRAPHY } from '../../theme/tokens';
import type { PlayerOptionsViewProps } from './types';

function cleanDescription(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export const PlayerOptionsView = React.memo(function PlayerOptionsView({
  episode,
  colors,
  isDark,
  isDownloading = false,
  isDownloaded = false,
  isFollowingShow = false,
  trackmarksCount = 0,
  onOpenChannelHome,
  onToggleFollowShow,
  onPlayNext,
  onToggleDownload,
  onAddTrackmark,
  onEditTrackmarks,
  onSelectTrackmarksTab,
}: PlayerOptionsViewProps) {
  const cardBg = colors.bgGrouped;
  const pressedBg = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const dividerColor = colors.borderSubtle;
  const destructiveColor = '#FF3B30';

  const cleanDesc = cleanDescription(episode.description);

  return (
    <View style={styles.root}>
      {/* 1. 상단 스크롤 영역: 큰 아이콘 2x2 그리드 + 에피소드 소개 */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 2x2 대형 액션 그리드 */}
        <View style={styles.gridSection}>
          {/* Row 1: 다음에 재생 & 다운로드 */}
          <View style={styles.gridRow}>
            {/* 다음에 재생 */}
            <Pressable
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: cardBg, borderColor: dividerColor },
                pressed && { backgroundColor: pressedBg },
              ]}
              onPress={onPlayNext}
              accessibilityRole="button"
              accessibilityLabel="다음에 재생"
            >
              <View style={styles.tileHeader}>
                <View
                  style={[
                    styles.tileIconCircle,
                    { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                  ]}
                >
                  <ListPlus size={24} color={colors.textPrimary} />
                </View>
              </View>
              <View style={styles.tileTextGroup}>
                <Text
                  style={[styles.tileTitle, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  다음에 재생
                </Text>
                <Text
                  style={[styles.tileSubtext, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  대기열에 추가
                </Text>
              </View>
            </Pressable>

            {/* 오프라인 다운로드 */}
            <Pressable
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: cardBg, borderColor: dividerColor },
                isDownloaded && { borderColor: `${destructiveColor}40` },
                pressed && { backgroundColor: pressedBg },
              ]}
              onPress={onToggleDownload}
              accessibilityRole="button"
              accessibilityLabel={isDownloaded ? '다운로드 삭제' : '다운로드'}
            >
              <View style={styles.tileHeader}>
                <View
                  style={[
                    styles.tileIconCircle,
                    {
                      backgroundColor: isDownloaded
                        ? `${destructiveColor}15`
                        : isDark
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(0,0,0,0.04)',
                    },
                  ]}
                >
                  {isDownloading ? (
                    <ActivityIndicator size="small" color={colors.brandAccent} />
                  ) : isDownloaded ? (
                    <Trash2 size={22} color={destructiveColor} />
                  ) : (
                    <Download size={22} color={colors.textPrimary} />
                  )}
                </View>
              </View>
              <View style={styles.tileTextGroup}>
                <Text
                  style={[
                    styles.tileTitle,
                    { color: isDownloaded ? destructiveColor : colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {isDownloading
                    ? '다운로드 중...'
                    : isDownloaded
                    ? '저장됨 (삭제)'
                    : '다운로드'}
                </Text>
                <Text
                  style={[styles.tileSubtext, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {isDownloaded ? '오프라인 보관 중' : '오프라인 재생'}
                </Text>
              </View>
            </Pressable>
          </View>

          {/* Row 2: 쇼 바로가기 & 쇼 구독 */}
          <View style={styles.gridRow}>
            {/* 쇼 바로가기 */}
            <Pressable
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: cardBg, borderColor: dividerColor },
                pressed && { backgroundColor: pressedBg },
              ]}
              onPress={onOpenChannelHome}
              accessibilityRole="button"
              accessibilityLabel="쇼 홈으로 이동"
            >
              <View style={styles.tileHeader}>
                <View
                  style={[
                    styles.tileIconCircle,
                    { backgroundColor: `${colors.brandAccent}15` },
                  ]}
                >
                  <Radio size={22} color={colors.brandAccent} />
                </View>
              </View>
              <View style={styles.tileTextGroup}>
                <Text
                  style={[styles.tileTitle, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  쇼 바로가기
                </Text>
                <Text
                  style={[styles.tileSubtext, { color: colors.brandAccent }]}
                  numberOfLines={1}
                >
                  {episode.channelTitle || '쇼 홈 이동'}
                </Text>
              </View>
            </Pressable>

            {/* 쇼 팔로우 */}
            <Pressable
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: cardBg, borderColor: dividerColor },
                isFollowingShow && { borderColor: `${colors.accentLoop}55` },
                pressed && { backgroundColor: pressedBg },
              ]}
              onPress={onToggleFollowShow}
              accessibilityRole="button"
              accessibilityLabel={isFollowingShow ? '쇼 팔로우 취소' : '쇼 팔로우'}
            >
              <View style={styles.tileHeader}>
                <View
                  style={[
                    styles.tileIconCircle,
                    {
                      backgroundColor: isFollowingShow
                        ? `${colors.accentLoop}20`
                        : isDark
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(0,0,0,0.04)',
                    },
                  ]}
                >
                  {isFollowingShow ? (
                    <BookmarkCheck size={22} color={colors.accentLoop} />
                  ) : (
                    <Bookmark size={22} color={colors.textPrimary} />
                  )}
                </View>
              </View>
              <View style={styles.tileTextGroup}>
                <Text
                  style={[
                    styles.tileTitle,
                    { color: isFollowingShow ? colors.accentLoop : colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {isFollowingShow ? '팔로우 중' : '쇼 팔로우'}
                </Text>
                <Text
                  style={[styles.tileSubtext, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {isFollowingShow ? '새 회차 알림 켜짐' : '새 에피소드 구독'}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* 에피소드 소개 (Show Notes) */}
        {cleanDesc ? (
          <View
            style={[
              styles.descCard,
              { backgroundColor: cardBg, borderColor: dividerColor },
            ]}
          >
            <Text style={[styles.descTitle, { color: colors.textPrimary }]}>
              에피소드 소개
            </Text>
            <Text
              style={[styles.descBody, { color: colors.textPrimary }]}
              selectable
            >
              {cleanDesc}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* 2. 하단 고정 트랙마크 액션 독 (엄지손가락이 닿기 가장 좋은 위치) */}
      {onAddTrackmark ? (
        <View style={[styles.bottomDock, { borderTopColor: dividerColor }]}>
          {/* 현재 위치 마킹 (메인 CTA) */}
          <Pressable
            style={({ pressed }) => [
              styles.addTrackmarkBtn,
              { backgroundColor: colors.accentLoop },
              pressed && styles.pressedScale,
            ]}
            onPress={onAddTrackmark}
            accessibilityRole="button"
            accessibilityLabel="현재 위치 트랙마크 추가"
          >
            <BookmarkPlus size={22} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={styles.addTrackmarkText}>현재 위치 트랙마크</Text>
          </Pressable>

          {/* 트랙마크 관리 (보조 액션: 탭 전환 또는 모달) */}
          {onSelectTrackmarksTab || onEditTrackmarks ? (
            <Pressable
              style={({ pressed }) => [
                styles.manageTrackmarkBtn,
                { backgroundColor: cardBg, borderColor: dividerColor },
                pressed && { backgroundColor: pressedBg },
              ]}
              onPress={onSelectTrackmarksTab || onEditTrackmarks}
              accessibilityRole="button"
              accessibilityLabel="트랙마크 목록 및 관리"
            >
              <BookmarkCheck
                size={18}
                color={trackmarksCount > 0 ? colors.accentLoop : colors.textSecondary}
              />
              <Text
                style={[
                  styles.manageTrackmarkText,
                  { color: trackmarksCount > 0 ? colors.accentLoop : colors.textPrimary },
                ]}
              >
                {trackmarksCount > 0 ? `${trackmarksCount}개` : '목록'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 10,
    gap: 12,
  },
  gridSection: {
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    minHeight: 94,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  tileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTextGroup: {
    marginTop: 6,
    gap: 2,
  },
  tileTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  tileSubtext: {
    fontSize: 11,
    letterSpacing: -0.2,
  },
  descCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  descTitle: {
    ...TYPOGRAPHY.headline,
  },
  descBody: {
    ...TYPOGRAPHY.body,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  bottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addTrackmarkBtn: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addTrackmarkText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  manageTrackmarkBtn: {
    height: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  manageTrackmarkText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  pressedScale: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
});
