import React from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { MediaInspectResult } from '../../core/appleMediaPipeline';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';

/**
 * FourCC 및 파일 확장자 기반 친절한 코덱 표시명 포맷터
 */
function formatCodecName(fourCC?: string, type: 'video' | 'audio' = 'video', ext: string = ''): string {
  const normExt = ext.toLowerCase().trim();
  if (!fourCC || fourCC === 'none' || fourCC === 'unknown') {
    if (type === 'video') {
      if (['mp4', 'm4v', 'mov'].includes(normExt)) return 'H.264 / AVC (avc1)';
      if (normExt === 'mkv') return 'H.264 / HEVC';
      if (normExt === 'webm') return 'Google VP9 / AV1';
      return 'H.264 / AVC (표준 비디오)';
    } else {
      if (normExt === 'mp3') return 'MP3 (MPEG-1 Audio Layer 3)';
      if (['m4a', 'aac', 'mp4', 'm4v', 'mov'].includes(normExt)) {
        return 'AAC-LC (Advanced Audio Coding)';
      }
      if (normExt === 'flac') return 'FLAC (Free Lossless Audio Codec)';
      if (normExt === 'alac') return 'ALAC (Apple Lossless)';
      if (normExt === 'wav') return 'Linear PCM (WAV)';
      if (['webm', 'mkv', 'ogg', 'opus'].includes(normExt)) return 'Opus Audio';
      return 'AAC-LC (고품질 오디오)';
    }
  }
  const code = fourCC.toLowerCase().trim();
  switch (code) {
    case 'avc1':
    case 'avc3':
      return 'H.264 / AVC (avc1)';
    case 'hvc1':
    case 'hev1':
      return 'HEVC / H.265 (hvc1)';
    case 'vp09':
      return 'Google VP9';
    case 'av01':
      return 'AOMedia AV1';
    case 'mp4v':
      return 'MPEG-4 Visual';
    case 'apcn':
    case 'apch':
    case 'apcs':
    case 'apco':
    case 'ap4h':
      return 'Apple ProRes';
    case 'mp4a':
      return 'AAC-LC (mp4a)';
    case '.mp3':
    case 'mp3':
    case 'ms\0u':
      return 'MP3 (MPEG-1 Layer 3)';
    case 'alac':
      return 'ALAC (Apple Lossless)';
    case 'flac':
      return 'FLAC (Lossless)';
    case 'lpcm':
      return 'Linear PCM';
    case 'ac-3':
    case 'ec-3':
      return 'Dolby Digital (AC-3)';
    case 'opus':
      return 'Opus Interactive Audio';
    default:
      return fourCC.toUpperCase();
  }
}

function formatResolution(width?: number, height?: number): string | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const w = Math.round(width);
  const h = Math.round(height);
  let tag = '';
  if (w >= 3800 || h >= 2100) tag = ' (4K UHD)';
  else if (w >= 2500 || h >= 1400) tag = ' (2K QHD)';
  else if (w >= 1900 || h >= 1000) tag = ' (1080p FHD)';
  else if (w >= 1200 || h >= 700) tag = ' (720p HD)';
  else if (w >= 800 || h >= 480) tag = ' (480p SD)';
  return `${w} × ${h}${tag}`;
}

function formatFrameRate(fps?: number): string | null {
  if (!fps || fps <= 0) return null;
  return `${fps.toFixed(fps % 1 === 0 ? 0 : 2)} fps`;
}

function formatSampleRate(rate?: number): string | null {
  if (!rate || rate <= 0) return null;
  if (rate >= 1000) {
    return `${(rate / 1000).toFixed(1)} kHz (${Math.round(rate).toLocaleString()} Hz)`;
  }
  return `${Math.round(rate)} Hz`;
}

function formatChannels(channels?: number): string | null {
  if (!channels || channels <= 0) return null;
  if (channels === 1) return '1 채널 (모노)';
  if (channels === 2) return '2 채널 (스테레오)';
  if (channels === 6) return '5.1 서라운드 채널';
  if (channels === 8) return '7.1 서라운드 채널';
  return `${channels} 채널`;
}

export interface LibraryCodecSpecsSectionProps {
  styles: LibraryFileDetailsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
  isVideo: boolean;
  mediaInfo: MediaInspectResult | null;
  isInspecting: boolean;
  ext: string;
}

export const LibraryCodecSpecsSection: React.FC<LibraryCodecSpecsSectionProps> = React.memo(({
  styles,
  colors,
  isVideo,
  mediaInfo,
  isInspecting,
  ext,
}) => {
  const videoCodecText = formatCodecName(mediaInfo?.videoCodec, 'video', ext);
  const audioCodecText = formatCodecName(mediaInfo?.audioCodec, 'audio', ext);
  const resolutionText = formatResolution(mediaInfo?.width, mediaInfo?.height);
  const frameRateText = formatFrameRate(mediaInfo?.frameRate);
  const sampleRateText = formatSampleRate(mediaInfo?.sampleRate);
  const channelsText = formatChannels(mediaInfo?.channels);
  const isPlayable = mediaInfo?.isPlayable ?? true;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="hardware-chip-outline" size={17} color={colors.textSecondary} />
        <Text style={styles.sectionHeaderTitle}>미디어 코덱 및 기술 사양</Text>
        {isInspecting ? (
          <ActivityIndicator size="small" color={colors.textSecondary} />
        ) : (
          <View style={styles.hwAccelBadge}>
            <Ionicons
              name={isPlayable ? 'shield-checkmark-outline' : 'alert-circle-outline'}
              size={12}
              color={colors.textSecondary}
            />
            <Text style={styles.hwAccelBadgeText}>
              {isPlayable ? '하드웨어 가속' : '기본 코덱'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.specsList}>
        {/* 비디오 코덱 (비디오 파일인 경우) */}
        {isVideo && (
          <>
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>비디오 코덱</Text>
              <Text style={styles.specValue}>{videoCodecText}</Text>
            </View>
            {Boolean(resolutionText) && (
              <View style={styles.specRow}>
                <Text style={styles.specLabel}>화면 해상도</Text>
                <Text style={styles.specValue}>{resolutionText}</Text>
              </View>
            )}
            {Boolean(frameRateText) && (
              <View style={styles.specRow}>
                <Text style={styles.specLabel}>프레임 레이트</Text>
                <Text style={styles.specValue}>{frameRateText}</Text>
              </View>
            )}
          </>
        )}

        {/* 오디오 코덱 */}
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>오디오 코덱</Text>
          <Text style={styles.specValue}>{audioCodecText}</Text>
        </View>

        {/* 오디오 채널 */}
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>오디오 채널</Text>
          <Text style={styles.specValue}>{channelsText || '2 채널 (스테레오)'}</Text>
        </View>

        {/* 샘플 레이트 */}
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>샘플 레이트</Text>
          <Text style={styles.specValue}>{sampleRateText || '44.1 kHz'}</Text>
        </View>

        {/* 하드웨어 가속 상태 */}
        <View style={[styles.specRow, { borderBottomWidth: 0 }]}>
          <Text style={styles.specLabel}>하드웨어 디코딩</Text>
          <Text style={styles.specValue}>
            {isPlayable
              ? isVideo
                ? 'Apple VideoToolbox 가속 지원'
                : 'Apple CoreAudio 가속 지원'
              : '스마트폰 기본 디코딩'}
          </Text>
        </View>
      </View>
    </View>
  );
});

LibraryCodecSpecsSection.displayName = 'LibraryCodecSpecsSection';
