import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AudioSpecInfo } from '../../types';

export interface AudioOnlyStageOverlayProps {
  audioSpec?: AudioSpecInfo;
  isFullscreen?: boolean;
}

/**
 * Pure OLED-black cover rendered above the active video surface in audio-only mode
 * so AVPlayer / WebView keeps playing audio seamlessly without showing video or extra UI.
 */
export const AudioOnlyStageOverlay: React.FC<AudioOnlyStageOverlayProps> = React.memo(() => {
  return <View style={styles.overlay} pointerEvents="none" />;
});

AudioOnlyStageOverlay.displayName = 'AudioOnlyStageOverlay';

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
    zIndex: 8,
  },
});
