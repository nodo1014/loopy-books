import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Cloud,
  CloudDownload,
  FileText,
} from 'lucide-react-native';
import AudioLines from 'lucide-react-native/icons/audio-lines';
import type { PlayerActionPillsProps } from './types';

export const PlayerActionPills = React.memo(function PlayerActionPills({
  isPro,
  studyModeEnabled,
  isDownloading,
  isDownloaded,
  includeScriptJump = false,
  transcriptUrl,
  colors,
  onJumpToScript,
  onToggleStudyMode,
  onOpenVadSettings,
  onToggleDownload,
}: PlayerActionPillsProps) {
  return (
    <View style={styles.pillRow}>
      {includeScriptJump && transcriptUrl && onJumpToScript ? (
        <Pressable
          onPress={onJumpToScript}
          style={[styles.pill, { backgroundColor: colors.bgGrouped }]}
        >
          <FileText size={15} color={colors.accentLoop} />
          <Text style={[styles.pillText, { color: colors.textPrimary }]}>
            스크립트
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => {
          if (!isPro) {
            onOpenVadSettings();
            return;
          }
          onToggleStudyMode();
        }}
        onLongPress={onOpenVadSettings}
        delayLongPress={380}
        style={[
          styles.pill,
          {
            backgroundColor:
              isPro && studyModeEnabled ? colors.accentLoop : colors.bgGrouped,
          },
        ]}
        accessibilityLabel="집중모드 전환"
      >
        <AudioLines
          size={15}
          color={isPro && studyModeEnabled ? '#FFFFFF' : colors.accentLoop}
        />
        <Text
          style={[
            styles.pillText,
            {
              color:
                isPro && studyModeEnabled ? '#FFFFFF' : colors.textPrimary,
            },
          ]}
        >
          집중모드
        </Text>
      </Pressable>

      <Pressable
        onPress={onToggleDownload}
        style={[styles.pill, { backgroundColor: colors.bgGrouped }]}
        accessibilityLabel="오프라인 다운로드"
      >
        {isDownloading ? (
          <ActivityIndicator size="small" color={colors.brandAccent} />
        ) : isDownloaded ? (
          <Cloud
            size={15}
            color={colors.accentSuccess}
            fill={colors.accentSuccess}
          />
        ) : (
          <CloudDownload size={15} color={colors.textSecondary} />
        )}
        <Text
          style={[
            styles.pillText,
            {
              color: isDownloaded ? colors.accentSuccess : colors.textPrimary,
            },
          ]}
        >
          {isDownloading ? '저장 중' : isDownloaded ? '저장됨' : '저장'}
        </Text>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  pillRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
  },
  pillText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
