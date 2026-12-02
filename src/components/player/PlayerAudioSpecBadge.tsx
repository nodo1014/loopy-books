import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Platform,
  ActionSheetIOS,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AudioSpecInfo } from '../../types';

export interface PlayerAudioSpecBadgeProps {
  spec?: AudioSpecInfo;
  containerStyle?: any;
}

/**
 * ⭐️ 오디오 코덱 / 음질 스펙 미니 뱃지 (Pill Capsule Badge)
 * - 코덱 (FLAC, ALAC, AAC, MP3, Opus 등)
 * - 비트레이트 (320kbps, Lossless 등)
 * - 샘플레이트 (44.1kHz, 48kHz, 96kHz Hi-Res)
 * - 채널 (Mono, Stereo)
 * - 탭 시 상세 오디오 스펙 팝업 제공
 */
export const PlayerAudioSpecBadge: React.FC<PlayerAudioSpecBadgeProps> = ({
  spec,
  containerStyle,
}) => {
  const handlePress = useCallback(() => {
    if (!spec) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    const details = [
      `• 오디오 코덱: ${spec.codec}`,
      spec.bitrate ? `• 비트레이트: ${spec.bitrate}` : null,
      spec.sampleRate ? `• 샘플레이트: ${spec.sampleRate}` : null,
      spec.channels ? `• 채널 구성: ${spec.channels}` : null,
      spec.bitDepth ? `• 비트 심도: ${spec.bitDepth}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: '오디오 스트림 스펙',
          message: `${spec.label}\n\n${details}`,
          options: ['확인'],
          cancelButtonIndex: 0,
        },
        () => {}
      );
    } else {
      Alert.alert('오디오 스트림 스펙', `${spec.label}\n\n${details}`, [
        { text: '확인', style: 'default' },
      ]);
    }
  }, [spec]);

  if (!spec || !spec.label) {
    return null;
  }

  return (
    <View style={[styles.wrapper, containerStyle]} pointerEvents="box-none">
      <TouchableOpacity
        style={styles.capsule}
        onPress={handlePress}
        activeOpacity={0.75}
        hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={`오디오 코덱 정보: ${spec.label}. 탭하여 상세 정보 보기`}
      >
        <Ionicons
          name="musical-note"
          size={12}
          color="#ffffff"
          style={styles.icon}
        />
        <Text style={styles.labelText} numberOfLines={1}>
          {spec.label}
        </Text>
        <Ionicons
          name="information-circle-outline"
          size={12}
          color="rgba(255, 255, 255, 0.6)"
          style={styles.infoIcon}
        />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '92%',
  },
  icon: {
    marginRight: 5,
  },
  labelText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  infoIcon: {
    marginLeft: 5,
  },
});
