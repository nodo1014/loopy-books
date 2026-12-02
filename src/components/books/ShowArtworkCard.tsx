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
import { LEVEL_LABELS } from '../../constants/taxonomy';
import { BookShow, Publisher } from '../../types/feed';
import { useBooksPalette } from './booksTheme';

export interface ShowArtworkCardProps {
  show: BookShow;
  publisher?: Publisher;
  reasonLabel?: string;
  hasPdf?: boolean;
  completionRate?: number;
  size?: number;
  onPress: (show: BookShow) => void;
}

export const ShowArtworkCard: React.FC<ShowArtworkCardProps> = React.memo(({
  show,
  publisher,
  reasonLabel,
  hasPdf = false,
  completionRate,
  size = 152,
  onPress,
}) => {
  const p = useBooksPalette();
  const [imageError, setImageError] = useState(false);

  const levelLabel = LEVEL_LABELS[show.level] ?? '';
  const metaText = [publisher?.name || levelLabel].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress(show);
      }}
      style={({ pressed }) => [
        styles.card,
        { width: size, opacity: pressed ? 0.78 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${show.title}, ${metaText}`}
    >
      <View
        style={[
          styles.artworkWrap,
          {
            width: size,
            height: size,
            backgroundColor: p.bgGrouped,
            borderColor: p.separator,
          },
        ]}
      >
        {show.coverImageUrl && !imageError ? (
          <Image
            source={{ uri: show.coverImageUrl }}
            style={styles.artworkImage}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <View style={styles.fallbackArtwork}>
            <Ionicons name="book-outline" size={38} color={p.textTertiary} />
          </View>
        )}

        {hasPdf && (
          <View style={styles.pdfBadge}>
            <Ionicons name="document-text" size={10} color="#FFFFFF" />
            <Text style={styles.pdfBadgeText}>PDF</Text>
          </View>
        )}

        {typeof completionRate === 'number' && completionRate > 0 && (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: p.accent,
                  width: `${Math.min(100, Math.max(6, Math.round(completionRate * 100)))}%`,
                },
              ]}
            />
          </View>
        )}
      </View>

      <Text
        style={[styles.title, { color: p.textPrimary }]}
        numberOfLines={2}
      >
        {show.title}
      </Text>

      <Text
        style={[styles.meta, { color: p.textSecondary }]}
        numberOfLines={1}
      >
        {metaText}
      </Text>

      {reasonLabel ? (
        <Text
          style={[styles.reason, { color: p.accent }]}
          numberOfLines={1}
        >
          {reasonLabel}
        </Text>
      ) : null}
    </Pressable>
  );
});

ShowArtworkCard.displayName = 'ShowArtworkCard';

const styles = StyleSheet.create({
  card: {
    minHeight: 44,
  },
  artworkWrap: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'relative',
  },
  artworkImage: {
    width: '100%',
    height: '100%',
  },
  fallbackArtwork: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
  },
  pdfBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  progressFill: {
    height: '100%',
  },
  title: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  meta: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '400',
  },
  reason: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '500',
  },
});
