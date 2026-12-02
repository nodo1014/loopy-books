import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { subscribeDownloadsChange } from '../../db/storage';
import { getVerifiedLocalUri } from '../../services/downloadService';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { formatTime } from '../../utils/formatTime';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import type { PlayerCompactHeaderProps } from './types';

export const PlayerCompactHeader = React.memo(function PlayerCompactHeader({
  episode,
  durationSec,
  colors,
  onExpandLargeArt,
}: PlayerCompactHeaderProps) {
  const [isOffline, setIsOffline] = useState(() =>
    Boolean(getVerifiedLocalUri(episode.id))
  );

  useEffect(() => {
    const sync = () => {
      setIsOffline(Boolean(getVerifiedLocalUri(episode.id)));
    };
    sync();
    return subscribeDownloadsChange(sync);
  }, [episode.id]);

  return (
    <Pressable
      onPress={onExpandLargeArt}
      style={styles.compactHeader}
    >
      <Image
        source={{ uri: episode.artworkUrl }}
        style={[styles.compactArt, { backgroundColor: colors.bgGrouped }]}
      />
      <View style={styles.compactTextWrap}>
        <Text
          style={[
            styles.compactTitle,
            { color: colors.textPrimary },
          ]}
          numberOfLines={2}
        >
          {decodeHtmlEntities(episode.title)}
        </Text>
        <Text
          style={[
            styles.compactMeta,
            { color: colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {[
            episode.publishedAt ? episode.publishedAt.slice(0, 10) : '',
            durationSec > 0 ? formatTime(durationSec) : '',
            isOffline ? '오프라인' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  compactArt: {
    width: 56,
    height: 56,
    borderRadius: SPACING.artworkRadius,
  },
  compactTextWrap: {
    flex: 1,
    gap: 3,
  },
  compactTitle: {
    ...TYPOGRAPHY.headline,
  },
  compactMeta: {
    ...TYPOGRAPHY.subhead,
    marginTop: 2,
  },
});
