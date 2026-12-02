import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SentenceBookmark, Trackmark } from '../../types';
import { formatTime } from '../../data/videos';
import { useTheme } from '../../theme';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';

export interface LibraryStudyMarksSectionProps {
  styles: LibraryFileDetailsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
  fileBookmarks: SentenceBookmark[];
  fileTrackmarks: Trackmark[];
  onPlay: (time: number) => void;
}

export const LibraryStudyMarksSection: React.FC<LibraryStudyMarksSectionProps> = React.memo(({
  styles,
  colors,
  fileBookmarks,
  fileTrackmarks,
  onPlay,
}) => {
  return (
    <>
      {/* 1. 저장된 북마크 문장 리스트 */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="bookmark-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.sectionHeaderTitle}>저장된 북마크</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{fileBookmarks.length}개</Text>
          </View>
        </View>

        {fileBookmarks.length > 0 ? (
          <View style={styles.metaItemList}>
            {fileBookmarks.map(b => (
              <TouchableOpacity
                key={b.id}
                style={styles.metaItemRow}
                onPress={() => onPlay(b.start)}
                activeOpacity={0.7}
              >
                <View style={styles.metaTimeChip}>
                  <Ionicons name="play" size={10} color={colors.textSecondary} />
                  <Text style={styles.metaTimeChipText}>{formatTime(b.start)}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.metaSentenceText} numberOfLines={2}>
                    {b.text}
                  </Text>
                  {Boolean(b.ko) && (
                    <Text style={styles.metaSentenceKo} numberOfLines={1}>
                      {b.ko}
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <View style={styles.emptyMetaBox}>
            <Ionicons name="bookmark-outline" size={24} color={colors.textMuted} />
            <Text style={styles.emptyMetaTitle}>저장된 북마크 문장이 없습니다</Text>
            <Text style={styles.emptyMetaSub}>
              플레이어에서 자막 문장을 북마크하면 여기에 표시됩니다
            </Text>
          </View>
        )}
      </View>

      {/* 2. 저장된 트랙마크 구간 리스트 */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="flag-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.sectionHeaderTitle}>저장된 트랙마크</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{fileTrackmarks.length}개</Text>
          </View>
        </View>

        {fileTrackmarks.length > 0 ? (
          <View style={styles.metaItemList}>
            {fileTrackmarks.map(t => (
              <TouchableOpacity
                key={t.id}
                style={styles.metaItemRow}
                onPress={() => onPlay(t.time)}
                activeOpacity={0.7}
              >
                <View style={styles.metaTimeChip}>
                  <Ionicons name="flag" size={10} color={colors.textSecondary} />
                  <Text style={styles.metaTimeChipText}>
                    {t.timeLabel || formatTime(t.time)}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.metaSentenceText} numberOfLines={1}>
                    {t.text || '구간 마크'}
                  </Text>
                  {Boolean(t.dateLabel) && (
                    <Text style={styles.metaSentenceKo} numberOfLines={1}>
                      {t.dateLabel}
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <View style={styles.emptyMetaBox}>
            <Ionicons name="flag-outline" size={24} color={colors.textMuted} />
            <Text style={styles.emptyMetaTitle}>저장된 트랙마크가 없습니다</Text>
            <Text style={styles.emptyMetaSub}>
              플레이어 타임라인에서 주요 구간을 마크해 보세요
            </Text>
          </View>
        )}
      </View>
    </>
  );
});

LibraryStudyMarksSection.displayName = 'LibraryStudyMarksSection';
