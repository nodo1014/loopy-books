import React, { useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { SentenceBookmark } from '../../types';
import { formatTime } from '../../data/videos';
import { cleanSubtitleText } from '../../core/sentenceSplitter';

export interface BookmarkedSentencesWidgetProps {
  bookmarks: SentenceBookmark[];
  onPressBookmark: (bookmark: SentenceBookmark) => void;
  onRemoveBookmark?: (id: string) => void;
  variant?: 'modal';
  isEditing?: boolean;
  showHeader?: boolean;
}

export const BookmarkedSentencesWidget: React.FC<BookmarkedSentencesWidgetProps> = React.memo(({
  bookmarks,
  onPressBookmark,
  onRemoveBookmark,
  isEditing = false,
  showHeader = false,
}) => {
  const handleConfirmDelete = useCallback(
    (item: SentenceBookmark) => {
      if (!onRemoveBookmark) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onRemoveBookmark(item.id);
    },
    [onRemoveBookmark]
  );

  const rowDivider = 'rgba(255, 255, 255, 0.08)';
  const primaryTextColor = '#ffffff';
  const secondaryTextColor = '#a1a1aa';
  const mutedTextColor = '#71717a';
  const badgeBg = 'rgba(56, 189, 248, 0.16)';
  const showDeleteButton = Boolean(onRemoveBookmark) && isEditing;

  return (
    <View
      style={[
        styles.modalContainer,
        bookmarks.length === 0 && styles.modalContainerEmpty,
      ]}
    >
      {showHeader && (
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={[styles.headerIconWrap, { backgroundColor: badgeBg }]}>
              <Ionicons name="bookmark" size={14} color={ACCENT_COLORS.sky.primary} />
            </View>
            <Text style={[styles.headerTitle, { color: primaryTextColor }]}>
              북마크한 문장
            </Text>
          </View>
        </View>
      )}

      {bookmarks.length === 0 ? (
        <View style={styles.modalEmptyWrap}>
          <Ionicons
            name="bookmark-outline"
            size={36}
            color={mutedTextColor}
            style={{ marginBottom: 8 }}
          />
          <Text style={[styles.modalEmptyTitle, { color: secondaryTextColor }]}>
            이 영상에 북마크한 문장이 없습니다.
          </Text>
          <Text style={[styles.modalEmptySubText, { color: mutedTextColor }]}>
            시청 중 자막 문장을 북마크하면 이곳에서 바로 이동할 수 있습니다.
          </Text>
        </View>
      ) : (
        <View style={styles.listWrap}>
          {bookmarks.map((item, index) => {
            const cleanText = cleanSubtitleText(item.text || '').trim() || item.text || '북마크 문장';
            const cleanKo = item.ko ? cleanSubtitleText(item.ko).trim() : '';
            const timeLabel = formatTime(item.start || 0);
            const isLast = index === bookmarks.length - 1;

            return (
              <TouchableOpacity
                key={item.id || `${item.videoId}-${item.start}-${index}`}
                style={[
                  styles.modalItemRow,
                  !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: rowDivider },
                ]}
                activeOpacity={0.72}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onPressBookmark(item);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${cleanText}, ${item.videoTitle || '영상'} ${timeLabel} 위치로 이동`}
              >
                <View style={styles.modalItemBody}>
                  <View style={styles.modalItemMetaRow}>
                    <View style={[styles.modalTimeBadge, { backgroundColor: badgeBg }]}>
                      <Text style={styles.modalTimeBadgeText}>{timeLabel}</Text>
                    </View>
                    <Text
                      style={[styles.modalVideoTitleText, { color: secondaryTextColor }]}
                      numberOfLines={1}
                    >
                      {item.videoTitle || '저장된 영상'}
                    </Text>
                  </View>

                  <Text
                    style={[styles.modalSentenceText, { color: primaryTextColor }]}
                    numberOfLines={3}
                  >
                    {cleanText}
                  </Text>

                  {Boolean(cleanKo) && (
                    <Text
                      style={[styles.modalTranslationText, { color: secondaryTextColor }]}
                      numberOfLines={2}
                    >
                      {cleanKo}
                    </Text>
                  )}
                </View>

                <View style={styles.itemActions}>
                  {showDeleteButton ? (
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleConfirmDelete(item);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                      activeOpacity={0.6}
                      accessibilityRole="button"
                      accessibilityLabel="문장 북마크 삭제"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={17}
                        color={ACCENT_COLORS.rose.primary}
                      />
                    </TouchableOpacity>
                  ) : (
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color={mutedTextColor}
                    />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
});

BookmarkedSentencesWidget.displayName = 'BookmarkedSentencesWidget';

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  listWrap: {
    marginTop: 2,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deleteBtn: {
    padding: 4,
  },
  modalContainer: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  modalContainerEmpty: {
    flex: 1,
    justifyContent: 'center',
  },
  modalEmptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  modalEmptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: -0.2,
    marginBottom: 6,
  },
  modalEmptySubText: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  modalItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    gap: 12,
  },
  modalItemBody: {
    flex: 1,
    gap: 6,
  },
  modalItemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTimeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  modalTimeBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ACCENT_COLORS.sky.primary,
    fontVariant: ['tabular-nums'],
  },
  modalVideoTitleText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '500',
  },
  modalSentenceText: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    letterSpacing: -0.25,
  },
  modalTranslationText: {
    fontSize: 14.5,
    lineHeight: 21,
  },
});
