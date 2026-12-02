import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BookmarkFolderItem, BookmarkItem, VideoData } from '../types';
import { useTheme } from '../theme';
import { ACCENT_COLORS } from '../theme/tokens';
import { FolderNameModal } from './library/FolderNameModal';
import { isShortsBookmarkItem } from './bookmark/bookmarkHelpers';
import { BookmarkSwipeableCard } from './bookmark/BookmarkSwipeableCard';
import { BookmarkFolderBar } from './bookmark/BookmarkFolderBar';
import { BookmarkAddModal } from './bookmark/BookmarkAddModal';

export { isShortsBookmarkItem };

export type VideoFormatTab = 'regular' | 'shorts';

interface Props {
  bookmarks: BookmarkItem[];
  bookmarkFolders?: BookmarkFolderItem[];
  currentVideo?: VideoData;
  onSelectBookmark: (bookmark: BookmarkItem) => void;
  onAddBookmark: (item: Omit<BookmarkItem, 'id' | 'addedAt'>) => void;
  onRemoveBookmark: (id: string) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFolder?: (id: string) => void;
}

export const BookmarkScreen: React.FC<Props> = React.memo(({
  bookmarks,
  bookmarkFolders,
  currentVideo,
  onSelectBookmark,
  onAddBookmark,
  onRemoveBookmark,
  onCreateFolder,
  onDeleteFolder,
}) => {
  const { colors } = useTheme();
  const [selectedFormat, setSelectedFormat] = useState<VideoFormatTab>('regular');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [addPreset, setAddPreset] = useState<{ url: string; title: string; id: string } | null>(null);

  const handleOpenAddModal = (preset?: { url: string; title: string; id: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAddPreset(preset || null);
    setModalVisible(true);
  };

  const regularBookmarks = useMemo(
    () => bookmarks.filter((b) => !isShortsBookmarkItem(b)),
    [bookmarks]
  );
  const shortsBookmarks = useMemo(
    () => bookmarks.filter((b) => isShortsBookmarkItem(b)),
    [bookmarks]
  );

  const filteredBookmarks = useMemo(() => {
    let list = selectedFormat === 'shorts' ? shortsBookmarks : regularBookmarks;
    if (selectedFolderId) {
      list = list.filter((b) => b.folderId === selectedFolderId);
    }
    return list;
  }, [selectedFormat, shortsBookmarks, regularBookmarks, selectedFolderId]);

  const isCurrentVideoBookmarked = currentVideo
    ? bookmarks.some((b) => b.youtubeId === currentVideo.youtubeId)
    : false;

  const getFolderCount = (folderId: string) => {
    return bookmarks.filter((b) => b.folderId === folderId).length;
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {/* 1. Header Bar */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.titleRow}>
          <Ionicons name="thumbs-up" size={20} color={ACCENT_COLORS.sky.primary} style={{ marginRight: 6 }} />
          <Text style={[styles.title, { color: colors.textPrimary }]}>좋아요 표시한 영상</Text>
          <View style={[styles.countBadge, { backgroundColor: colors.surfaceSecondary }]}>
            <Text style={[styles.countText, { color: colors.textMuted }]}>{bookmarks.length}개</Text>
          </View>
        </View>

        <View style={styles.headerRightRow}>
          <View style={styles.autoSyncBadge}>
            <Ionicons name="sync-outline" size={13} color={ACCENT_COLORS.emerald.primary} style={{ marginRight: 4 }} />
            <Text style={styles.autoSyncBadgeText}>보관함 자동 동기화</Text>
          </View>
          <TouchableOpacity
            onPress={() => handleOpenAddModal()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="영상 수동 추가"
          >
            <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. 현재 재생 중인 영상이 있고 북마크되지 않은 경우 빠른 추가 배너 */}
      {currentVideo && !isCurrentVideoBookmarked && (
        <View style={[styles.quickAddBanner, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <View style={styles.quickAddInfo}>
            <Ionicons name="play-circle-outline" size={18} color={ACCENT_COLORS.sky.primary} />
            <Text style={[styles.quickAddTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              현재 영상: {currentVideo.title}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.quickAddBtn, { backgroundColor: colors.primary }]}
            onPress={() => {
              handleOpenAddModal({
                url: `https://www.youtube.com/watch?v=${currentVideo.youtubeId}`,
                title: currentVideo.title,
                id: currentVideo.youtubeId,
              });
            }}
          >
            <Text style={[styles.quickAddBtnText, { color: colors.surface }]}>+ 추가</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 3. 좋아요 안내 배너 */}
      <View style={[styles.todayGoalBanner, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
        <View style={styles.bannerRow}>
          <Ionicons name="information-circle-outline" size={17} color={colors.primary} />
          <Text style={[styles.todayGoalStatus, { color: colors.textSecondary }]}>
            영상 시청 중 좋아요(👍)를 누르면 여기에 자동으로 모입니다.
          </Text>
        </View>
      </View>

      {/* 4. 일반 / 세로 2개 탭 세그먼트 바 */}
      <View style={[styles.formatSegmentBar, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
        <TouchableOpacity
          style={[
            styles.formatSegmentBtn,
            selectedFormat === 'regular' && [styles.formatSegmentBtnActive, { backgroundColor: colors.surface }],
          ]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSelectedFormat('regular');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="videocam-outline"
            size={15}
            color={selectedFormat === 'regular' ? colors.textPrimary : colors.textMuted}
          />
          <Text
            style={[
              styles.formatSegmentText,
              { color: selectedFormat === 'regular' ? colors.textPrimary : colors.textMuted },
              selectedFormat === 'regular' && styles.formatSegmentTextActive,
            ]}
          >
            일반 ({regularBookmarks.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.formatSegmentBtn,
            selectedFormat === 'shorts' && [styles.formatSegmentBtnActive, { backgroundColor: colors.surface }],
          ]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSelectedFormat('shorts');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="flash-outline"
            size={14}
            color={selectedFormat === 'shorts' ? colors.textPrimary : colors.textMuted}
          />
          <Text
            style={[
              styles.formatSegmentText,
              { color: selectedFormat === 'shorts' ? colors.textPrimary : colors.textMuted },
              selectedFormat === 'shorts' && styles.formatSegmentTextActive,
            ]}
          >
            세로 ({shortsBookmarks.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* 5. 폴더 분류 칩 */}
      <BookmarkFolderBar
        bookmarkFolders={bookmarkFolders}
        selectedFolderId={selectedFolderId}
        onSelectFolder={setSelectedFolderId}
        onCreateFolder={onCreateFolder ? () => setIsNewFolderModalOpen(true) : undefined}
        onDeleteFolder={onDeleteFolder}
        getFolderCount={getFolderCount}
      />

      {/* 6. Bookmark List */}
      <ScrollView contentContainerStyle={styles.list}>
        {filteredBookmarks.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Ionicons name="thumbs-up-outline" size={48} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>저장된 좋아요 영상이 없습니다</Text>
            <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
              영상 시청 중 좋아요(👍)를 누르면 여기에 자동으로 모입니다.{'\n'}
              또는 브라우저 &apos;보관함 ➔ 좋아요 표시한 동영상&apos;에 방문해보세요!
            </Text>
            <TouchableOpacity
              style={[styles.emptyAddBtn, { backgroundColor: colors.surfaceSecondary }]}
              onPress={() => handleOpenAddModal()}
            >
              <Ionicons name="add" size={16} color={colors.primary} />
              <Text style={[styles.emptyAddBtnText, { color: colors.primary }]}>영상 링크 직접 추가</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredBookmarks.map((item: BookmarkItem) => (
            <BookmarkSwipeableCard
              key={item.id}
              item={item}
              onSelect={onSelectBookmark}
              onDelete={onRemoveBookmark}
            />
          ))
        )}
      </ScrollView>

      {/* 7. ADD MODAL */}
      <BookmarkAddModal
        visible={modalVisible}
        initialPreset={addPreset}
        onClose={() => {
          setModalVisible(false);
          setAddPreset(null);
        }}
        onAddBookmark={onAddBookmark}
      />

      {/* 8. 새 북마크 폴더 생성 모달 */}
      <FolderNameModal
        visible={isNewFolderModalOpen}
        title="새 북마크 폴더 추가"
        onClose={() => setIsNewFolderModalOpen(false)}
        onSubmit={(name: string) => {
          onCreateFolder?.(name);
          setIsNewFolderModalOpen(false);
        }}
      />
    </View>
  );
});

BookmarkScreen.displayName = 'BookmarkScreen';

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  countText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  todayGoalBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  todayGoalStatus: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    flex: 1,
  },
  autoSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.25)',
  },
  autoSyncBadgeText: {
    color: '#22c55e',
    fontSize: 12,
    fontWeight: '700',
  },
  quickAddBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  quickAddInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
    marginRight: 10,
  },
  quickAddTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    flex: 1,
  },
  quickAddBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  quickAddBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  formatSegmentBar: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    borderWidth: 1,
    gap: 4,
  },
  formatSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  formatSegmentBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  formatSegmentText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  formatSegmentTextActive: {
    fontWeight: '700',
  },
  list: {
    padding: 16,
    gap: 12,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyAddBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    gap: 6,
  },
  emptyAddBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
