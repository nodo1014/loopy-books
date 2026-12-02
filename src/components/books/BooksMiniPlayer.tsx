import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useBooksPalette } from './booksTheme';

export interface BooksMiniPlayerProps {
  visible: boolean;
  title: string;
  artworkUrl?: string;
  isPlaying: boolean;
  progressRatio?: number;
  onExpand: () => void;
  onTogglePlay: () => void;
  onRewind3s: () => void;
}

export const BooksMiniPlayer: React.FC<BooksMiniPlayerProps> = React.memo(({
  visible,
  title,
  artworkUrl,
  isPlaying,
  progressRatio = 0,
  onExpand,
  onTogglePlay,
  onRewind3s,
}) => {
  const p = useBooksPalette();
  const [imgError, setImgError] = useState(false);

  if (!visible) return null;

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: p.bgElevated,
          borderColor: p.separator,
          shadowOpacity: p.isDark ? 0.3 : 0.08,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onExpand();
        }}
        style={styles.innerRow}
        accessibilityRole="button"
        accessibilityLabel={`${title} 플레이어 열기`}
      >
        <View
          style={[
            styles.artworkWrap,
            { backgroundColor: p.bgGrouped, borderColor: p.separator },
          ]}
        >
          {artworkUrl && !imgError ? (
            <Image
              source={{ uri: artworkUrl }}
              style={styles.artworkImg}
              resizeMode="cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <Ionicons name="headset-outline" size={20} color={p.textTertiary} />
          )}
        </View>

        <Text
          style={[styles.title, { color: p.textPrimary }]}
          numberOfLines={1}
        >
          {title}
        </Text>

        <View style={styles.controls}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onRewind3s();
            }}
            style={styles.controlBtn}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="3초 되감기"
          >
            <View style={styles.rewindIconBox}>
              <Ionicons
                name="refresh"
                size={21}
                color={p.textPrimary}
                style={styles.rewindMirror}
              />
              <Text style={[styles.rewindLabel, { color: p.textPrimary }]}>3</Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onTogglePlay();
            }}
            style={styles.controlBtn}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? '일시정지' : '재생'}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={22}
              color={p.textPrimary}
            />
          </Pressable>
        </View>
      </Pressable>

      {progressRatio > 0 && (
        <View style={[styles.progressTrack, { backgroundColor: p.bgSearch }]}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: p.accent,
                width: `${Math.min(100, Math.max(0, Math.round(progressRatio * 100)))}%`,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
});

BooksMiniPlayer.displayName = 'BooksMiniPlayer';

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 8,
    height: 60,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 5,
  },
  innerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 4,
  },
  artworkWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  artworkImg: {
    width: '100%',
    height: '100%',
  },
  title: {
    flex: 1,
    marginHorizontal: 12,
    fontSize: 15,
    fontWeight: '600',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewindIconBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewindMirror: {
    transform: [{ scaleX: -1 }],
  },
  rewindLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 1,
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressFill: {
    height: '100%',
  },
});
