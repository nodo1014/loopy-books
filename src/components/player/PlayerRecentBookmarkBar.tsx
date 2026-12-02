import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  Easing,
  LayoutChangeEvent,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  getLatestMediaBookmark,
  LatestMediaBookmark,
} from '../../core/recentBookmark';

export { getLatestMediaBookmark };
export type { LatestMediaBookmark };

const MARQUEE_GAP = 48;
const MARQUEE_SPEED_PX_PER_SEC = 38;
const MARQUEE_INITIAL_DELAY_MS = 1200;

export interface PlayerRecentBookmarkBarProps {
  bookmark: LatestMediaBookmark | null;
  isActive?: boolean;
  onPress?: (start: number) => void;
}

/**
 * ⭐️ 최근 북마크 문장 기억 리마인더 바 (PlayerRecentBookmarkBar)
 * - 현재 재생 중인 미디어의 가장 최근 북마크 문장 1개(영문)를 상시 표시
 * - 공간에 다 표시되지 않으면 자동으로 왼쪽으로 부드럽게 스크롤 (Marquee)
 * - 중앙 가이드바/트랙마크/녹음 기능 없이 순수 암기·리마인드 목적
 */
export const PlayerRecentBookmarkBar: React.FC<PlayerRecentBookmarkBarProps> = React.memo(({
  bookmark,
  isActive = true,
  onPress,
}) => {
  const bookmarkText = bookmark?.text ?? '';
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [measuredText, setMeasuredText] = useState<{ text: string; width: number }>({
    text: '',
    width: 0,
  });

  const translateX = useRef(new Animated.Value(0)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  const textWidth = measuredText.text === bookmarkText ? measuredText.width : 0;
  const isOverflowing =
    Boolean(bookmarkText) &&
    containerWidth > 0 &&
    textWidth > containerWidth + 1;

  const handleViewportLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      setContainerWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
    }
  }, []);

  const handleTextLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0 && bookmarkText) {
        setMeasuredText((prev) => {
          if (prev.text === bookmarkText && Math.abs(prev.width - w) <= 0.5) {
            return prev;
          }
          return { text: bookmarkText, width: w };
        });
      }
    },
    [bookmarkText]
  );

  useEffect(() => {
    animRef.current?.stop();
    animRef.current = null;
    translateX.setValue(0);

    if (!isActive || !isOverflowing || textWidth <= 0) {
      return;
    }

    const distance = textWidth + MARQUEE_GAP;
    const durationMs = Math.max(1500, Math.round((distance / MARQUEE_SPEED_PX_PER_SEC) * 1000));

    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(MARQUEE_INITIAL_DELAY_MS),
        Animated.timing(translateX, {
          toValue: -distance,
          duration: durationMs,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]),
      { iterations: 3 }
    );

    animRef.current = loop;
    loop.start();

    return () => {
      loop.stop();
      animRef.current = null;
      translateX.setValue(0);
    };
  }, [isActive, isOverflowing, textWidth, bookmarkText, translateX]);

  const handlePress = useCallback(() => {
    if (!bookmark || !onPress) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress(bookmark.start);
  }, [bookmark, onPress]);

  return (
    <TouchableOpacity
      style={styles.box}
      onPress={handlePress}
      disabled={!bookmark || !onPress}
      activeOpacity={bookmark && onPress ? 0.72 : 1}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityRole={bookmark ? 'button' : 'text'}
      accessibilityLabel={
        bookmark
          ? `최근 북마크 문장: ${bookmark.text}. 탭하면 시작 지점으로 이동`
          : '현재 미디어에 북마크한 문장이 없습니다'
      }
    >
      <View style={styles.iconWrap} pointerEvents="none">
        <Ionicons
          name={bookmark ? 'bookmark' : 'bookmark-outline'}
          size={12}
          color={bookmark ? '#fbbf24' : 'rgba(255, 255, 255, 0.28)'}
        />
      </View>

      {bookmarkText ? (
        <View style={styles.marqueeViewport} onLayout={handleViewportLayout}>
          <View pointerEvents="none" style={styles.marqueeMeasureTrack}>
            <Animated.View
              style={[
                styles.marqueeAnimatedRow,
                { transform: [{ translateX }] },
              ]}
            >
              <Text
                numberOfLines={1}
                onLayout={handleTextLayout}
                style={styles.bookmarkText}
              >
                {bookmarkText}
              </Text>
              {isOverflowing && (
                <Text
                  numberOfLines={1}
                  style={[styles.bookmarkText, styles.marqueeDuplicateText]}
                >
                  {bookmarkText}
                </Text>
              )}
            </Animated.View>
          </View>
        </View>
      ) : (
        <View style={styles.emptyViewport}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.emptyText}>
            최근 북마크한 문장이 여기에 표시됩니다
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
});

PlayerRecentBookmarkBar.displayName = 'PlayerRecentBookmarkBar';

const styles = StyleSheet.create({
  box: {
    flex: 1,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  marqueeViewport: {
    flex: 1,
    height: '100%',
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
  },
  marqueeMeasureTrack: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 50000,
    flexDirection: 'row',
    alignItems: 'center',
  },
  marqueeAnimatedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bookmarkText: {
    color: '#f4f4f5',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 0,
  },
  marqueeDuplicateText: {
    marginLeft: MARQUEE_GAP,
  },
  emptyViewport: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyText: {
    color: 'rgba(255, 255, 255, 0.34)',
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
});
