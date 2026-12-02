import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { cinemaDarkTokens as c, ACCENT_COLORS } from '../theme/tokens';

export interface NowPlayingMiniBarProps {
  visible: boolean;
  title?: string;
  channel?: string;
  thumb?: string;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPress: () => void;
  onClose: () => void;
  progressRatio?: number; // 0 ~ 1
  targetMode?: 'player' | 'browser';
}

export const NowPlayingMiniBar: React.FC<NowPlayingMiniBarProps> = React.memo(({
  visible,
  title = '재생 중인 영상',
  channel = '웹 비디오',
  thumb,
  isPlaying,
  onTogglePlay,
  onPress,
  onClose,
  progressRatio = 0,
  targetMode = 'player',
}) => {
  const slideAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: visible ? 1 : 0,
      tension: 110,
      friction: 12,
      useNativeDriver: true,
    }).start();
  }, [visible, slideAnim]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          opacity: slideAnim,
          transform: [
            {
              translateY: slideAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
            {
              scale: slideAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.96, 1],
              }),
            },
          ],
        },
      ]}
    >
      <TouchableOpacity
        style={[
          styles.container,
          {
            backgroundColor: c.playerOverlay,
            borderColor: 'rgba(255, 255, 255, 0.14)',
            shadowOpacity: 0.35,
          },
        ]}
        activeOpacity={0.88}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`현재 재생 중인 영상: ${title}. 탭하여 ${targetMode === 'browser' ? '웹 브라우저' : '플레이어'}로 이동`}
      >
        {/* 상단 미세 프로그레스 라인: 플레이어와 동일한 네온 스카이 */}
        {progressRatio > 0 && (
          <View style={styles.progressBarBg}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${Math.min(100, Math.max(0, progressRatio * 100))}%`,
                },
              ]}
            />
          </View>
        )}

        <View style={styles.contentRow}>
          {/* 1. 좌측 1:1 정사각 썸네일 */}
          <View style={[styles.thumbWrap, { backgroundColor: '#1b1612' }]}>
            {thumb ? (
              <Image source={{ uri: thumb }} style={styles.thumb} resizeMode="cover" />
            ) : (
              <View style={styles.thumbPlaceholder}>
                <Ionicons name="musical-note" size={18} color={c.textMuted} />
              </View>
            )}
            {/* ☕️ 세피아 감성 필터 오버레이 */}
            <View style={styles.thumbSepiaOverlay} pointerEvents="none" />
            {/* 라이브 재생 중 펄스 인디케이터 점 */}
            {isPlaying && <View style={styles.playingDot} />}
          </View>

          {/* 2. 중앙 타이틀 & 채널 정보 및 이동 모드 힌트 */}
          <View style={styles.infoCol}>
            <Text style={[styles.titleText, { color: c.textPrimary }]} numberOfLines={1}>
              {title}
            </Text>
            <View style={styles.subRow}>
              <Text style={[styles.channelText, { color: c.textSecondary }]} numberOfLines={1}>
                {channel}
              </Text>
              <Text style={[styles.hintDot, { color: 'rgba(255, 255, 255, 0.30)' }]}>•</Text>
              <View style={styles.targetWrap}>
                {targetMode === 'browser' ? (
                  <>
                    <View style={styles.youtubeRedPoint} />
                    <Text style={[styles.hintTextBrowser, { color: c.textPrimary }]}>브라우저로 이동</Text>
                  </>
                ) : (
                  <>
                    <Ionicons
                      name="play"
                      size={11}
                      color={ACCENT_COLORS.sky.primary}
                      style={styles.playerPlayIcon}
                    />
                    <Text style={styles.hintTextPlayer}>플레이어로 이동</Text>
                  </>
                )}
              </View>
            </View>
          </View>

          {/* 3. 우측 제어 버튼군: [재생/일시정지] + [✕ 닫기] */}
          <View style={styles.actionsRow}>
            {/* 재생 / 일시정지 */}
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: 'rgba(255, 255, 255, 0.12)' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onTogglePlay();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? '일시정지' : '재생'}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={20}
                color="#ffffff"
                style={!isPlaying ? { marginLeft: 1.5 } : undefined}
              />
            </TouchableOpacity>

            {/* 정지 및 미니바 닫기 */}
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="음성 끄기 및 닫기"
            >
              <Ionicons name="close" size={20} color={c.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
});

NowPlayingMiniBar.displayName = 'NowPlayingMiniBar';

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    paddingHorizontal: 10,
    marginBottom: 6,
    zIndex: 9998,
  },
  container: {
    backgroundColor: c.playerOverlay,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  progressBarBg: {
    width: '100%',
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: ACCENT_COLORS.sky.primary,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  thumbWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1b1612',
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
    ...Platform.select({
      web: {
        filter: 'sepia(0.65) contrast(0.95)',
      },
    }),
  },
  thumbSepiaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(125, 78, 30, 0.32)',
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playingDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ACCENT_COLORS.emerald.success,
    borderWidth: 1.5,
    borderColor: '#18181b',
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  titleText: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 19,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  channelText: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    maxWidth: 140,
    flexShrink: 1,
  },
  hintDot: {
    color: 'rgba(255, 255, 255, 0.30)',
    marginHorizontal: 4,
    fontSize: 12,
  },
  targetWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  youtubeRedPoint: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: ACCENT_COLORS.rose.primary,
    marginRight: 4,
  },
  playerPlayIcon: {
    marginRight: 3,
  },
  hintTextBrowser: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  hintTextPlayer: {
    color: ACCENT_COLORS.sky.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
});
