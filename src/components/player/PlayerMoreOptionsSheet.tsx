import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { showPlatformAlert } from '../../utils/platformAlert';
import {
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Download,
  ListPlus,
  Radio,
  Share2,
  Star,
  Trash2,
} from 'lucide-react-native';
import type { PodcastEpisode } from '../../types/podcast';
import type { ThemeColors } from './types';

export interface PlayerMoreOptionsSheetProps {
  visible: boolean;
  episode: PodcastEpisode;
  colors: ThemeColors;
  isDark: boolean;
  isFavorite?: boolean;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  isFollowingShow?: boolean;
  onClose: () => void;
  onToggleFavorite?: () => void;
  onOpenChannelHome: () => void;
  onToggleFollowShow: () => void;
  onPlayNext: () => void;
  onToggleDownload: () => void;
  onAddTrackmark?: () => void;
  onEditTrackmarks?: () => void;
  trackmarksCount?: number;
}

export const PlayerMoreOptionsSheet = React.memo(function PlayerMoreOptionsSheet({
  visible,
  episode,
  colors,
  isDark,
  isFavorite = false,
  isDownloading = false,
  isDownloaded = false,
  isFollowingShow = false,
  onClose,
  onToggleFavorite,
  onOpenChannelHome,
  onToggleFollowShow,
  onPlayNext,
  onToggleDownload,
  onAddTrackmark,
  onEditTrackmarks,
  trackmarksCount,
}: PlayerMoreOptionsSheetProps) {
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 600;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(80)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          bounciness: 0,
          speed: 18,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      fadeAnim.setValue(0);
      slideAnim.setValue(80);
    }
  }, [visible, fadeAnim, slideAnim]);

  if (!visible) return null;

  const cardBg = isDark ? '#242426' : '#FFFFFF';
  const pressedBg = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)';
  const destructiveColor = '#FF3B30';

  const handleShare = async () => {
    const shareMessage = `${episode.title} - ${episode.channelTitle || 'Podcast Books'}\n${episode.audioUrl || ''}`;
    try {
      await Share.share({
        title: episode.title,
        message: shareMessage,
      });
    } catch {
      if (Platform.OS === 'web') {
        try {
          await Clipboard.setStringAsync(shareMessage);
          showPlatformAlert('복사 완료', '공유 링크가 클립보드에 복사되었습니다.');
        } catch {
          // ignore
        }
      }
    }
  };

  return (
    <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
      <Pressable style={styles.scrim} onPress={onClose} />

      <Animated.View
        style={[
          styles.sheetWrapper,
          isWide && styles.sheetWrapperWide,
          { transform: [{ translateY: slideAnim }] },
        ]}
      >
        {/* iOS 메인 옵션 불투명 카드 */}
        <View style={[styles.mainCard, { backgroundColor: cardBg }]}>
          {/* 상단 에피소드 미니 헤더 */}
          <View style={styles.previewHeader}>
            <Image
              source={{ uri: episode.artworkUrl }}
              style={[styles.previewThumb, { backgroundColor: colors.bgGrouped }]}
            />
            <View style={styles.previewMeta}>
              <Text
                style={[styles.previewTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {episode.title}
              </Text>
              {episode.channelTitle ? (
                <Text
                  style={[styles.previewChannel, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {episode.channelTitle}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: dividerColor }]} />

          {onToggleFavorite ? (
            <>
              {/* 에피소드 즐겨찾기 / 북마크 */}
              <Pressable
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: pressedBg },
                ]}
                onPress={() => {
                  onToggleFavorite();
                }}
              >
                <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                  {isFavorite ? '에피소드 즐겨찾기 해제' : '에피소드 즐겨찾기'}
                </Text>
                <Star
                  size={21}
                  color={isFavorite ? colors.accentBookmark : colors.textPrimary}
                  fill={isFavorite ? colors.accentBookmark : 'transparent'}
                />
              </Pressable>

              <View style={[styles.divider, { backgroundColor: dividerColor }]} />
            </>
          ) : null}

          {/* 1. Play next (다음에 재생) */}
          <Pressable
            style={({ pressed }) => [
              styles.menuRow,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              onClose();
              onPlayNext();
            }}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              다음에 재생
            </Text>
            <ListPlus size={22} color={colors.textPrimary} />
          </Pressable>

          {onAddTrackmark ? (
            <>
              <View style={[styles.divider, { backgroundColor: dividerColor }]} />
              <Pressable
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: pressedBg },
                ]}
                onPress={() => {
                  onClose();
                  onAddTrackmark();
                }}
              >
                <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                  트랙마크 추가
                </Text>
                <BookmarkPlus size={21} color={colors.accentLoop} />
              </Pressable>
            </>
          ) : null}

          {onEditTrackmarks ? (
            <>
              <View style={[styles.divider, { backgroundColor: dividerColor }]} />
              <Pressable
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: pressedBg },
                ]}
                onPress={() => {
                  onClose();
                  onEditTrackmarks();
                }}
              >
                <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                  트랙마크 편집 {typeof trackmarksCount === 'number' && trackmarksCount > 0 ? `(${trackmarksCount}개)` : ''}
                </Text>
                <BookmarkCheck size={21} color={colors.brandAccent} />
              </Pressable>
            </>
          ) : null}

          <View style={[styles.divider, { backgroundColor: dividerColor }]} />

          {/* 2. Follow show / Unfollow show (쇼 팔로우) */}
          <Pressable
            style={({ pressed }) => [
              styles.menuRow,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              onToggleFollowShow();
            }}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              {isFollowingShow ? '쇼 팔로우 취소' : '쇼 팔로우'}
            </Text>
            {isFollowingShow ? (
              <BookmarkCheck size={22} color={colors.accentLoop} />
            ) : (
              <Bookmark size={22} color={colors.textPrimary} />
            )}
          </Pressable>

          <View style={[styles.divider, { backgroundColor: dividerColor }]} />

          {/* 3. Go to show (쇼로 이동) */}
          <Pressable
            style={({ pressed }) => [
              styles.menuRow,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              onClose();
              onOpenChannelHome();
            }}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              쇼로 이동
            </Text>
            <Radio size={21} color={colors.textPrimary} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: dividerColor }]} />

          {/* 4. 다운로드 (Download Episode / Remove Download) */}
          <Pressable
            style={({ pressed }) => [
              styles.menuRow,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              onToggleDownload();
            }}
          >
            <Text
              style={[
                styles.menuLabel,
                {
                  color: isDownloaded ? destructiveColor : colors.textPrimary,
                },
              ]}
            >
              {isDownloading
                ? '다운로드 중...'
                : isDownloaded
                ? '다운로드 항목 제거'
                : '에피소드 다운로드'}
            </Text>
            {isDownloading ? (
              <ActivityIndicator size="small" color={colors.brandAccent} />
            ) : isDownloaded ? (
              <Trash2 size={21} color={destructiveColor} />
            ) : (
              <Download size={21} color={colors.textPrimary} />
            )}
          </Pressable>

          <View style={[styles.divider, { backgroundColor: dividerColor }]} />

          {/* 5. 에피소드 공유 */}
          <Pressable
            style={({ pressed }) => [
              styles.menuRow,
              pressed && { backgroundColor: pressedBg },
            ]}
            onPress={() => {
              onClose();
              void handleShare();
            }}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              에피소드 공유...
            </Text>
            <Share2 size={21} color={colors.textPrimary} />
          </Pressable>
        </View>

        {/* iOS 분리형 취소 버튼 카드 */}
        <Pressable
          style={({ pressed }) => [
            styles.cancelCard,
            { backgroundColor: cardBg },
            pressed && { backgroundColor: pressedBg },
          ]}
          onPress={onClose}
        >
          <Text style={[styles.cancelText, { color: colors.brandAccent }]}>
            취소
          </Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'flex-end',
    zIndex: 9999,
  },
  scrim: {
    flex: 1,
  },
  sheetWrapper: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 8,
  },
  sheetWrapperWide: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  mainCard: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  previewMeta: {
    flex: 1,
    gap: 2,
  },
  previewTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  previewChannel: {
    fontSize: 13,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    height: 52,
  },
  menuLabel: {
    fontSize: 16,
    fontWeight: '400',
    letterSpacing: -0.3,
  },
  cancelCard: {
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 6,
  },
  cancelText: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
});
