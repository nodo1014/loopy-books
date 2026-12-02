import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Animated,
  PanResponder,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BookmarkItem } from '../../types';
import { useTheme } from '../../theme';
import { isShortsBookmarkItem } from './bookmarkHelpers';

export interface BookmarkSwipeableCardProps {
  item: BookmarkItem;
  onSelect: (item: BookmarkItem) => void;
  onDelete: (id: string) => void;
}

export const BookmarkSwipeableCard: React.FC<BookmarkSwipeableCardProps> = React.memo(({
  item,
  onSelect,
  onDelete,
}) => {
  const { colors, isDark } = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const isOpenRef = useRef(false);

  const closeSwipe = () => {
    isOpenRef.current = false;
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4,
    }).start();
  };

  const [panResponder, setPanResponder] = useState<ReturnType<typeof PanResponder.create> | null>(null);

  useEffect(() => {
    const pr = PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > 15 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderMove: (_, gestureState) => {
        if (isOpenRef.current) {
          const newX = Math.min(0, Math.max(-140, -80 + gestureState.dx));
          translateX.setValue(newX);
        } else {
          const newX = Math.min(0, Math.max(-140, gestureState.dx));
          translateX.setValue(newX);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx < -45 || (isOpenRef.current && gestureState.dx < 20)) {
          isOpenRef.current = true;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          Animated.spring(translateX, {
            toValue: -80,
            useNativeDriver: true,
            bounciness: 4,
          }).start();
        } else {
          isOpenRef.current = false;
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 4,
          }).start();
        }
      },
    });

    setPanResponder(pr);
  }, [translateX]);

  const handleDelete = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    closeSwipe();
    onDelete(item.id);
  };

  return (
    <View style={styles.swipeWrap}>
      {/* Background delete action button */}
      <View style={styles.swipeDeleteAction}>
        <TouchableOpacity
          style={styles.swipeDeleteBtn}
          onPress={handleDelete}
          activeOpacity={0.8}
        >
          <Ionicons name="trash" size={20} color="#ffffff" />
          <Text style={styles.swipeDeleteText}>삭제</Text>
        </TouchableOpacity>
      </View>

      {/* Front animated card */}
      <Animated.View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            transform: [{ translateX }],
          },
        ]}
        {...(panResponder ? panResponder.panHandlers : {})}
      >
        <TouchableOpacity
          style={styles.cardContent}
          onPress={() => {
            if (isOpenRef.current) {
              closeSwipe();
            } else {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onSelect(item);
            }
          }}
          activeOpacity={0.85}
        >
          {/* Thumbnail */}
          <View style={styles.thumbWrapper}>
            <Image
              source={{ uri: item.thumb || `https://img.youtube.com/vi/${item.youtubeId}/hqdefault.jpg` }}
              style={styles.thumbImage}
            />
            <View style={styles.thumbSepiaOverlay} pointerEvents="none" />
            {isShortsBookmarkItem(item) ? (
              <View style={styles.shortsBadgeOverlay}>
                <Ionicons name="flash" size={8} color="#ffffff" style={{ marginRight: 1 }} />
                <Text style={styles.shortsBadgeText}>세로</Text>
              </View>
            ) : null}
            <View style={styles.playOverlay}>
              <Ionicons name="play" size={18} color="#ffffff" />
            </View>
          </View>

          {/* Info */}
          <View style={styles.cardInfo}>
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.catBadge,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: isDark ? 'rgba(56, 189, 248, 0.25)' : 'rgba(2, 132, 199, 0.25)',
                  },
                ]}
              >
                <Text style={[styles.catBadgeText, { color: colors.primary }]}>
                  {item.category === '오늘의 찜'
                    ? '좋아요'
                    : item.category === 'shorts'
                    ? '세로'
                    : item.category || '좋아요'}
                </Text>
              </View>
              <Text style={[styles.dateText, { color: colors.textMuted }]}>{item.addedAt}</Text>
            </View>

            <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
              {item.title}
            </Text>

            {item.notes ? (
              <Text style={[styles.cardNotes, { color: colors.textSecondary }]} numberOfLines={1}>
                {item.notes}
              </Text>
            ) : (
              <Text style={[styles.cardChannel, { color: colors.textMuted }]} numberOfLines={1}>
                {item.channel || 'YouTube'}
              </Text>
            )}
          </View>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
});

BookmarkSwipeableCard.displayName = 'BookmarkSwipeableCard';

const styles = StyleSheet.create({
  swipeWrap: {
    position: 'relative',
    marginBottom: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  swipeDeleteAction: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 80,
    zIndex: 1,
  },
  swipeDeleteBtn: {
    flex: 1,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  swipeDeleteText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    zIndex: 2,
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 76,
    padding: 10,
  },
  thumbWrapper: {
    width: 100,
    height: 60,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1e293b',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbSepiaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(180, 120, 60, 0.08)',
  },
  shortsBadgeOverlay: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(239, 68, 68, 0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  shortsBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  playOverlay: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  catBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    marginBottom: 3,
  },
  cardNotes: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  cardChannel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
});
