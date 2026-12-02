import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CheckCircle2, Circle, Trash2 } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { FONTS, TYPOGRAPHY } from '../../../theme/tokens';
import { formatTime } from '../../../utils/formatTime';

export interface DownloadProgressState {
  status: 'queued' | 'downloading' | 'paused' | 'failed' | 'completed';
  progress: number; // 0 to 1
  bytesWritten: number;
  totalBytes: number;
  speedBps: number;
  error?: string;
}

interface SwipeableLibraryRowProps {
  id: string;
  title: string;
  channelTitle?: string;
  artworkUrl?: string;
  durationSec?: number;
  badgeText?: string;
  downloadState?: DownloadProgressState;
  selectMode: boolean;
  isSelected: boolean;
  onPress: () => void;
  onDelete: () => void;
}

const ACTION_WIDTH = 76;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0 || !Number.isFinite(bytes)) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(
    sizes.length - 1,
    Math.max(0, Math.floor(Math.log(bytes) / Math.log(k)))
  );
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0 || !Number.isFinite(bps)) return '0 KB/s';
  if (bps >= 1024 * 1024) {
    return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${(bps / 1024).toFixed(0)} KB/s`;
}

function formatFailureSummary(error?: string): string {
  if (!error) return '다운로드 실패 (탭하여 재시도)';
  const statusMatch = /status[:\s]+(\d{3})/i.exec(error);
  if (statusMatch) {
    return `다운로드 실패 · HTTP ${statusMatch[1]} (탭하여 재시도)`;
  }
  const lower = error.toLowerCase();
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return '다운로드 실패 · 시간 초과 (탭하여 재시도)';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('connection')) {
    return '다운로드 실패 · 네트워크 오류 (탭하여 재시도)';
  }
  if (lower.includes('name too long')) {
    return '다운로드 실패 · 파일명 길이 초과 (탭하여 재시도)';
  }
  const trimmed = error.replace(/^Unable to download a file:\s*/i, '').trim();
  const shortMsg = trimmed.length > 36 ? `${trimmed.slice(0, 36)}…` : trimmed;
  return shortMsg
    ? `다운로드 실패 · ${shortMsg} (탭하여 재시도)`
    : '다운로드 실패 (탭하여 재시도)';
}

export function SwipeableLibraryRow({
  id: _id,
  title,
  channelTitle,
  artworkUrl,
  durationSec,
  badgeText,
  downloadState,
  selectMode,
  isSelected,
  onPress,
  onDelete,
}: SwipeableLibraryRowProps) {
  const { colors, isDark } = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));

  const snapTo = useCallback(
    (toValue: number) => {
      Animated.spring(translateX, {
        toValue,
        useNativeDriver: true,
        bounciness: 0,
        speed: 20,
      }).start();
    },
    [translateX]
  );

  useEffect(() => {
    if (selectMode) {
      snapTo(0);
    }
  }, [selectMode, snapTo]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          !selectMode &&
          Math.abs(g.dx) > 10 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => {
          const next = Math.min(0, Math.max(-ACTION_WIDTH, g.dx));
          translateX.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx < -ACTION_WIDTH / 2 || g.vx < -0.3) {
            snapTo(-ACTION_WIDTH);
          } else {
            snapTo(0);
          }
        },
        onPanResponderTerminate: () => {
          snapTo(0);
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [selectMode, snapTo, translateX]
  );

  // Subtitle parts: channel title + duration + optional badge
  const subParts: string[] = [];
  if (channelTitle) subParts.push(channelTitle);
  if (durationSec && durationSec > 0) subParts.push(formatTime(durationSec));
  if (badgeText) subParts.push(badgeText);

  const progressPercent = downloadState
    ? Math.round(Math.max(0, Math.min(1, downloadState.progress || 0)) * 100)
    : 0;

  return (
    <View style={[styles.container, { borderBottomColor: colors.borderSubtle }]}>
      {/* Background Delete / Cancel Action */}
      {!selectMode ? (
        <View style={styles.actionsBehind}>
          <Pressable
            onPress={() => {
              snapTo(0);
              onDelete();
            }}
            style={[styles.deleteActionBtn, { backgroundColor: '#EF4444' }]}
            accessibilityLabel={downloadState ? '다운로드 취소' : '삭제'}
          >
            <Trash2 size={20} color="#FFFFFF" />
            <Text style={styles.deleteActionText}>
              {downloadState ? '취소' : '삭제'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Front Row */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.frontRow,
          {
            backgroundColor: isSelected
              ? isDark
                ? '#1E293B'
                : '#F1F5F9'
              : colors.bgPrimary,
            transform: [{ translateX }],
          },
        ]}
      >
        <Pressable
          onPress={() => {
            snapTo(0);
            onPress();
          }}
          style={styles.contentPressable}
        >
          {/* Select Mode Checkbox */}
          {selectMode ? (
            <View style={styles.checkArea}>
              {isSelected ? (
                <CheckCircle2
                  size={22}
                  color={colors.brandAccent}
                  fill={colors.brandAccent}
                />
              ) : (
                <Circle size={22} color={colors.textSecondary} />
              )}
            </View>
          ) : null}

          {/* Artwork */}
          <RetryImage
            uri={artworkUrl}
            style={[styles.artwork, { backgroundColor: colors.bgGrouped }]}
          />

          {/* Meta (Title & nPlayer Progress or Subtitle) */}
          <View style={styles.meta}>
            <Text
              style={[
                TYPOGRAPHY.bodyMedium,
                styles.title,
                { color: colors.textPrimary },
              ]}
              numberOfLines={2}
            >
              {title}
            </Text>

            {/* nPlayer Style Download Progress Under Title */}
            {downloadState ? (
              <View style={styles.downloadProgressBlock}>
                {/* Thin Progress Bar */}
                <View
                  style={[
                    styles.progressBarTrack,
                    { backgroundColor: colors.borderSubtle },
                  ]}
                >
                  <View
                    style={[
                      styles.progressBarFill,
                      {
                        width: `${downloadState.status === 'queued' ? 0 : progressPercent}%`,
                        backgroundColor:
                          downloadState.status === 'paused'
                            ? colors.accentBookmark
                            : downloadState.status === 'failed'
                            ? '#EF4444'
                            : colors.brandAccent,
                      },
                    ]}
                  />
                </View>

                {/* Progress Details Line */}
                <View style={styles.progressTextRow}>
                  {downloadState.status === 'downloading' ? (
                    <>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          styles.progressPercentText,
                          { color: colors.brandAccent },
                        ]}
                      >
                        {progressPercent}%
                      </Text>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          styles.progressSubText,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {downloadState.totalBytes > 0
                          ? `${formatBytes(downloadState.bytesWritten)} / ${formatBytes(downloadState.totalBytes)}`
                          : formatBytes(downloadState.bytesWritten)}
                        {downloadState.speedBps > 0
                          ? ` · ${formatSpeed(downloadState.speedBps)}`
                          : ''}
                      </Text>
                    </>
                  ) : downloadState.status === 'paused' ? (
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.accentBookmark, fontWeight: '600' },
                      ]}
                    >
                      일시정지됨 · {progressPercent}% (탭하여 재개)
                    </Text>
                  ) : downloadState.status === 'queued' ? (
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textSecondary, fontWeight: '500' },
                      ]}
                    >
                      대기 중 · 순차 다운로드
                    </Text>
                  ) : (
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: '#EF4444', fontWeight: '600', flex: 1 },
                      ]}
                      numberOfLines={2}
                    >
                      {formatFailureSummary(downloadState.error)}
                    </Text>
                  )}
                </View>
              </View>
            ) : subParts.length > 0 ? (
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  styles.subtitle,
                  { color: colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {subParts.join(' · ')}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    borderBottomWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  actionsBehind: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: ACTION_WIDTH,
    zIndex: 1,
  },
  deleteActionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
    marginTop: 2,
  },
  frontRow: {
    width: '100%',
    zIndex: 2,
  },
  contentPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  checkArea: {
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  artwork: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  meta: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: FONTS.regular,
  },
  downloadProgressBlock: {
    marginTop: 6,
  },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  progressTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  progressPercentText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: FONTS.bold,
  },
  progressSubText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
  },
});
