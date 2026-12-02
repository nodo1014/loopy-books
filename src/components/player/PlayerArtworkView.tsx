import React from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { PlayerArtworkViewProps } from './types';

export const PlayerArtworkView = React.memo(function PlayerArtworkView({
  episode,
  colors,
  onDismissLargeArt,
}: PlayerArtworkViewProps) {
  const { width, height } = useWindowDimensions();
  const artSize = Math.min(width - 64, Math.max(200, height * 0.36), 320);

  return (
    <View style={styles.center}>
      <Pressable
        onPress={onDismissLargeArt}
        style={styles.artworkWrapper}
        accessibilityLabel="앨범 아트워크"
      >
        <Image
          source={{ uri: episode.artworkUrl }}
          style={[
            styles.artwork,
            {
              width: artSize,
              height: artSize,
              backgroundColor: colors.bgGrouped,
            },
          ]}
          resizeMode="cover"
        />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  artworkWrapper: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 8,
  },
  artwork: {
    borderRadius: 20,
  },
});
