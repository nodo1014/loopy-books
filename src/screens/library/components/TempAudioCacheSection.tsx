import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Download, FolderPlus, Mic, Trash2 } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import type { CachedTempAudioItem } from '../../../services/vadAudioCache';
import { FONTS, HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';

interface TempAudioCacheSectionProps {
  items: CachedTempAudioItem[];
  promotingIds: Set<string>;
  formatBytes: (bytes: number) => string;
  onPlayItem: (item: CachedTempAudioItem) => void;
  onPromoteItem: (item: CachedTempAudioItem) => void;
  onPromoteAll: () => void;
  onDeleteItem: (item: CachedTempAudioItem) => void;
  onRequestClearAll: () => void;
}

function formatDurationBadge(durationSec: number): string {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return '';
  const mins = Math.max(1, Math.round(durationSec / 60));
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs}시간 ${rem}분` : `${hrs}시간`;
  }
  return `${mins}분`;
}

/**
 * Displays temporary STT/VAD cached episodes inside LibraryDownloadsScreen so users can
 * instantly promote already-downloaded audio into permanent Downloads without re-fetching.
 */
export function TempAudioCacheSection({
  items,
  promotingIds,
  formatBytes,
  onPlayItem,
  onPromoteItem,
  onPromoteAll,
  onDeleteItem,
  onRequestClearAll,
}: TempAudioCacheSectionProps) {
  const { colors } = useTheme();
  if (items.length === 0) return null;

  const totalBytes = items.reduce((sum, it) => sum + (it.sizeBytes || 0), 0);
  const isPromotingAny = promotingIds.size > 0;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, fontWeight: '700' }]}>
            받아쓰기 임시 캐시 ({items.length})
            {totalBytes > 0 ? ` · ${formatBytes(totalBytes)}` : ''}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}>
            자동 정리 대상(최대 500MB) · 이미 받아둔 파일이라 저장 시 재다운로드 없음
          </Text>
        </View>
      </View>

      <View style={styles.bulkRow}>
        <Pressable
          disabled={isPromotingAny}
          onPress={onPromoteAll}
          hitSlop={HIT_SLOP_44}
          style={({ pressed }) => [
            styles.bulkBtn,
            { backgroundColor: colors.brandAccent },
            isPromotingAny && { opacity: 0.6 },
            pressed && { opacity: 0.85 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="임시 캐시 모두 보관함에 저장"
        >
          <FolderPlus size={14} color="#FFFFFF" />
          <Text style={[styles.bulkBtnText, { color: '#FFFFFF' }]}>모두 보관함 저장</Text>
        </Pressable>

        <Pressable
          disabled={isPromotingAny}
          onPress={onRequestClearAll}
          hitSlop={HIT_SLOP_44}
          style={({ pressed }) => [
            styles.bulkBtn,
            { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle, borderWidth: StyleSheet.hairlineWidth },
            isPromotingAny && { opacity: 0.5 },
            pressed && { opacity: 0.8 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="임시 캐시 모두 비우기"
        >
          <Trash2 size={14} color={colors.textSecondary} />
          <Text style={[styles.bulkBtnText, { color: colors.textPrimary }]}>캐시 비우기</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {items.map((item) => {
          const ep = item.episode;
          const isPromoting = promotingIds.has(ep.id);
          const durLabel = formatDurationBadge(ep.durationSec);
          const sizeLabel = item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : '';
          const metaParts = [
            ep.channelTitle || '기타 팟캐스트',
            item.hasTranscript ? '받아쓰기' : '',
            durLabel,
            sizeLabel,
          ].filter(Boolean);

          return (
            <Pressable
              key={ep.id}
              onPress={() => onPlayItem(item)}
              style={({ pressed }) => [
                styles.card,
                { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                pressed && { opacity: 0.85 },
              ]}
            >
              {ep.artworkUrl ? (
                <RetryImage
                  uri={ep.artworkUrl}
                  style={[styles.artwork, { backgroundColor: colors.bgGrouped }]}
                />
              ) : (
                <View style={[styles.artwork, styles.artworkFallback, { backgroundColor: colors.bgGrouped }]}>
                  <Mic size={18} color={colors.textSecondary} />
                </View>
              )}

              <View style={styles.infoCol}>
                <Text
                  style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}
                  numberOfLines={2}
                >
                  {ep.title || '제목 없는 에피소드'}
                </Text>
                <Text
                  style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}
                  numberOfLines={1}
                >
                  {metaParts.join(' · ')}
                </Text>
              </View>

              <View style={styles.actionsCol}>
                <Pressable
                  disabled={isPromoting}
                  onPress={(e) => {
                    e.stopPropagation();
                    onPromoteItem(item);
                  }}
                  hitSlop={HIT_SLOP_44}
                  style={({ pressed }) => [
                    styles.saveBtn,
                    { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                    pressed && { opacity: 0.8 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${ep.title} 보관함에 영구 저장`}
                >
                  {isPromoting ? (
                    <ActivityIndicator size="small" color={colors.brandAccent} />
                  ) : (
                    <>
                      <Download size={13} color={colors.brandAccent} />
                      <Text style={[styles.saveBtnText, { color: colors.brandAccent }]}>보관함</Text>
                    </>
                  )}
                </Pressable>

                <Pressable
                  disabled={isPromoting}
                  onPress={(e) => {
                    e.stopPropagation();
                    onDeleteItem(item);
                  }}
                  hitSlop={HIT_SLOP_44}
                  style={styles.deleteBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`${ep.title} 임시 캐시 삭제`}
                >
                  <Trash2 size={15} color={colors.textSecondary} />
                </Pressable>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.22)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bulkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  bulkBtnText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
  },
  list: {
    gap: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  artwork: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  artworkFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
  },
  actionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
  },
  deleteBtn: {
    padding: 6,
  },
});
