import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LEVEL_LABELS, SUBCATEGORY_LABELS } from '../../constants/taxonomy';
import { useBooks } from '../../context/BooksContext';
import {
  attachPdfToShow,
  sortEpisodesForShow,
} from '../../services/catalogFeedService';
import { useOfflineDownloads } from '../../services/offlineDownloadService';
import { useEpisodeBookmarks } from '../../services/episodeBookmarkService';
import { BookEpisode, PdfAttachment, ShowSortOrder } from '../../types/feed';
import { ExportedFileItem } from '../../types';
import { EpisodeRow } from '../../components/books/EpisodeRow';
import { FileViewerModal } from '../../components/FileViewerModal';
import { useBooksPalette } from '../../components/books/booksTheme';
import { showActionSheet } from '../../components/settings/actionSheetHelper';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'ShowDetail'>;

export const ShowDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { showId } = route.params;
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const [imgError, setImgError] = useState(false);
  const [viewerFile, setViewerFile] = useState<ExportedFileItem | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});

  const {
    showsById,
    episodesByShowId,
    publishersById,
    followedShowIds,
    sortOrders,
    progressMap,
    activeEpisode,
    isPlaying,
    toggleFollow,
    changeSortOrder,
    playEpisode,
    refreshFeed,
  } = useBooks();

  const { downloadedMap, downloadEpisode, removeDownloadedEpisode } =
    useOfflineDownloads();
  const { bookmarkedMap, toggleEpisodeBookmark } = useEpisodeBookmarks();

  const show = showsById[showId];
  const publisher = show ? publishersById[show.publisherId] : undefined;
  const sortOrder: ShowSortOrder = sortOrders[showId] ?? 'oldest_first';
  const followed = followedShowIds.includes(showId);

  const sortedEpisodes = useMemo(() => {
    const raw = episodesByShowId[showId] ?? [];
    return sortEpisodesForShow(raw, sortOrder);
  }, [episodesByShowId, showId, sortOrder]);

  const primaryEpisode = useMemo(() => {
    const asc = sortEpisodesForShow(episodesByShowId[showId] ?? [], 'oldest_first');
    const inProgress = asc.find((ep) => {
      const rec = progressMap[ep.episodeId];
      return rec && !rec.completed && rec.lastPositionSec > 0;
    });
    if (inProgress) return { episode: inProgress, isResume: true };
    const nextUnfinished = asc.find((ep) => !progressMap[ep.episodeId]?.completed);
    return {
      episode: nextUnfinished ?? asc[0],
      isResume: Boolean(nextUnfinished && progressMap[nextUnfinished.episodeId]),
    };
  }, [episodesByShowId, showId, progressMap]);

  const handleOpenPdf = useCallback(
    async (pdf?: PdfAttachment) => {
      if (!pdf) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      if (pdf.remoteUrl && /^https?:\/\//i.test(pdf.remoteUrl)) {
        try {
          await Linking.openURL(pdf.remoteUrl);
          return;
        } catch {
          // fall through to localUri if any
        }
      }

      if (pdf.localUri) {
        if (Platform.OS === 'web') {
          try {
            await Linking.openURL(pdf.localUri);
          } catch {
            Alert.alert('PDF 열기 실패', '웹 환경에서 로컬 PDF를 열 수 없습니다.');
          }
          return;
        }

        const item: ExportedFileItem = {
          id: `pdf-${showId}-${Date.now()}`,
          fileName: pdf.title.endsWith('.pdf') ? pdf.title : `${pdf.title}.pdf`,
          format: 'pdf',
          fileUri: pdf.localUri,
          createdAt: Date.now(),
          videoTitle: show?.title ?? pdf.title,
          sentenceCount: 0,
        };
        setViewerFile(item);
        return;
      }

      if (pdf.localUri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(pdf.localUri, {
          mimeType: 'application/pdf',
          dialogTitle: pdf.title,
        });
      }
    },
    [show?.title, showId]
  );

  const handleAttachPdf = useCallback(async () => {
    if (!show) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset?.uri) return;

      await attachPdfToShow(show.showId, {
        title: asset.name || `${show.title} 학습지`,
        localUri: asset.uri,
        attributionLabel: '내 PDF 학습지',
      });
      await refreshFeed(false);
    } catch (error) {
      console.warn('[ShowDetailScreen] Failed to attach PDF:', error);
      Alert.alert('첨부 실패', 'PDF 파일을 첨부할 수 없습니다.');
    }
  }, [refreshFeed, show]);

  const handleToggleDownload = useCallback(
    async (episode: BookEpisode) => {
      if (!show) return;
      const existing = downloadedMap[episode.episodeId];
      if (existing?.status === 'completed') {
        if (Platform.OS === 'web') {
          await removeDownloadedEpisode(episode.episodeId);
          return;
        }
        Alert.alert(
          '오프라인 저장 삭제',
          `"${episode.title}" 오프라인 파일을 삭제할까요?`,
          [
            { text: '취소', style: 'cancel' },
            {
              text: '삭제',
              style: 'destructive',
              onPress: () => {
                void removeDownloadedEpisode(episode.episodeId);
              },
            },
          ]
        );
        return;
      }

      setDownloadingIds((prev) => ({ ...prev, [episode.episodeId]: true }));
      try {
        const record = await downloadEpisode(show, episode);
        if (record.status === 'failed') {
          Alert.alert(
            '다운로드 실패',
            '오디오 또는 자막을 저장하지 못했습니다. 네트워크 상태를 확인해주세요.'
          );
        }
      } finally {
        setDownloadingIds((prev) => {
          const next = { ...prev };
          delete next[episode.episodeId];
          return next;
        });
      }
    },
    [downloadEpisode, downloadedMap, removeDownloadedEpisode, show]
  );

  const handleToggleBookmark = useCallback(
    async (episode: BookEpisode) => {
      if (!show) return;
      await toggleEpisodeBookmark(show, episode);
    },
    [show, toggleEpisodeBookmark]
  );

  const handleOpenSortSheet = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<ShowSortOrder>({
      title: '정렬 기준',
      currentValue: sortOrder,
      options: [
        { label: '등록순 (오래된 순)', value: 'oldest_first' },
        { label: '최신순 (최신 업로드)', value: 'newest_first' },
        { label: '재생목록 순', value: 'playlist_order' },
      ],
      onSelect: (val) => {
        void changeSortOrder(showId, val);
      },
    });
  }, [changeSortOrder, showId, sortOrder]);

  if (!show) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: p.bgPrimary, paddingTop: insets.top },
        ]}
      >
        <View style={styles.navBar}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={24} color={p.accent} />
            <Text style={[styles.backText, { color: p.accent }]}>뒤로</Text>
          </Pressable>
        </View>
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyText, { color: p.textSecondary }]}>
            시리즈를 찾을 수 없음
          </Text>
        </View>
      </View>
    );
  }

  const metaParts = [
    LEVEL_LABELS[show.level],
    SUBCATEGORY_LABELS[show.subCategory],
    `${sortedEpisodes.length}강`,
  ];

  const primaryEp = primaryEpisode.episode;
  const primaryStartAt = primaryEp
    ? (() => {
        const rec = progressMap[primaryEp.episodeId];
        return rec && !rec.completed ? rec.lastPositionSec : 0;
      })()
    : 0;

  const listHeader = (
    <View>
      {/* Apple Podcasts Show Header */}
      <View style={styles.heroWrap}>
        <View
          style={[
            styles.artworkWrap,
            {
              backgroundColor: p.bgGrouped,
              borderColor: p.separator,
            },
          ]}
        >
          {show.coverImageUrl && !imgError ? (
            <Image
              source={{ uri: show.coverImageUrl }}
              style={styles.artworkImg}
              resizeMode="cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <Ionicons name="book-outline" size={54} color={p.textTertiary} />
          )}
        </View>

        <Text style={[styles.showTitle, { color: p.textPrimary }]}>
          {show.title}
        </Text>

        {publisher?.name ? (
          <Text style={[styles.publisherText, { color: p.textSecondary }]}>
            {publisher.name}
          </Text>
        ) : null}

        <Text style={[styles.metaText, { color: p.textTertiary }]}>
          {metaParts.join(' · ')}
        </Text>

        {/* P1 #14: Primary Play + Shadowing Mode CTA Row */}
        {primaryEp && (
          <View style={styles.primaryCtaRow}>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                playEpisode(show, primaryEp, {
                  startAt: primaryStartAt,
                  openPlayer: true,
                });
              }}
              style={({ pressed }) => [
                styles.primaryPlayBtn,
                { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
            >
              <Ionicons name="play" size={18} color="#FFFFFF" />
              <Text style={styles.primaryPlayText}>
                {primaryEpisode.isResume ? '이어 듣기' : '1강 재생'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                const options = {
                  startAt: primaryStartAt,
                  openPlayer: true,
                  openInShadowing: true,
                } as Parameters<typeof playEpisode>[2] & {
                  openInShadowing?: boolean;
                };
                playEpisode(show, primaryEp, options);
              }}
              style={({ pressed }) => [
                styles.shadowingBtn,
                {
                  backgroundColor: p.accentTint,
                  borderColor: p.accent,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
              accessibilityRole="button"
            >
              <Ionicons name="mic-outline" size={17} color={p.accent} />
              <Text style={[styles.shadowingBtnText, { color: p.accent }]}>
                쉐도잉 모드로 시작
              </Text>
            </Pressable>
          </View>
        )}

        {/* Secondary Actions Row */}
        <View style={styles.secondaryRow}>
          <Pressable
            onPress={() => {
              void toggleFollow(showId);
            }}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: followed ? p.bgGrouped : p.accentTint,
                borderColor: followed ? p.separator : p.accent,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: followed }}
          >
            <Ionicons
              name={followed ? 'checkmark' : 'add'}
              size={18}
              color={followed ? p.textPrimary : p.accent}
            />
            <Text
              style={[
                styles.secondaryBtnText,
                { color: followed ? p.textPrimary : p.accent },
              ]}
            >
              {followed ? '팔로잉' : '팔로우'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleOpenSortSheet}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: p.bgGrouped,
                borderColor: p.separator,
              },
            ]}
            accessibilityRole="button"
          >
            <Ionicons name="swap-vertical-outline" size={17} color={p.textPrimary} />
            <Text style={[styles.secondaryBtnText, { color: p.textPrimary }]}>
              {sortOrder === 'newest_first'
                ? '최신순'
                : sortOrder === 'playlist_order'
                ? '재생목록 순'
                : '등록순'}
            </Text>
          </Pressable>
        </View>

        {/* P1 #10: Show PDF Viewer & Attachment Bar */}
        <View style={styles.pdfSection}>
          {show.defaultPdf && (
            <Pressable
              onPress={() => {
                void handleOpenPdf(show.defaultPdf);
              }}
              style={({ pressed }) => [
                styles.pdfCard,
                {
                  backgroundColor: p.bgGrouped,
                  borderColor: p.separator,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`교재 PDF 열기: ${show.defaultPdf.title}`}
            >
              <View style={[styles.pdfIconWrap, { backgroundColor: p.accentTint }]}>
                <Ionicons name="document-text" size={20} color={p.accent} />
              </View>
              <View style={styles.pdfTextCol}>
                <Text style={[styles.pdfCardLabel, { color: p.textPrimary }]}>
                  교재 PDF 열기
                </Text>
                <Text
                  style={[styles.pdfCardSub, { color: p.textSecondary }]}
                  numberOfLines={1}
                >
                  {show.defaultPdf.title}
                  {show.defaultPdf.attributionLabel
                    ? ` · ${show.defaultPdf.attributionLabel}`
                    : ''}
                </Text>
              </View>
              <Ionicons name="open-outline" size={18} color={p.accent} />
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              void handleAttachPdf();
            }}
            style={({ pressed }) => [
              styles.attachPdfBtn,
              {
                backgroundColor: p.bgGrouped,
                borderColor: p.separator,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
            accessibilityRole="button"
          >
            <Ionicons name="attach-outline" size={17} color={p.textPrimary} />
            <Text style={[styles.attachPdfText, { color: p.textPrimary }]}>
              {show.defaultPdf ? 'PDF 학습지 교체/첨부' : 'PDF 학습지 첨부'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Episodes Header */}
      <View style={[styles.episodesHeader, { borderBottomColor: p.separator }]}>
        <Text style={[styles.episodesTitle, { color: p.textPrimary }]}>
          에피소드
        </Text>
        <Text style={[styles.episodesCount, { color: p.textSecondary }]}>
          {sortedEpisodes.length}개
        </Text>
      </View>
    </View>
  );

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: p.bgPrimary, paddingTop: insets.top },
      ]}
    >
      {/* Top Bar */}
      <View style={styles.navBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <Ionicons name="chevron-back" size={24} color={p.accent} />
          <Text style={[styles.backText, { color: p.accent }]}>뒤로</Text>
        </Pressable>

        <Pressable
          onPress={handleOpenSortSheet}
          style={styles.menuBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="시리즈 옵션"
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={p.accent} />
        </Pressable>
      </View>

      <FlatList
        data={sortedEpisodes}
        keyExtractor={(ep) => ep.episodeId}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== 'web'}
        renderItem={({ item: ep, index }) => {
          const rec = progressMap[ep.episodeId];
          const canDownloadAudio =
            ep.sourceType !== 'youtube' && Boolean(ep.audioUri);
          const dlRecord = canDownloadAudio ? downloadedMap[ep.episodeId] : undefined;
          const isDownloaded = dlRecord?.status === 'completed';
          const isDownloading =
            canDownloadAudio &&
            (Boolean(downloadingIds[ep.episodeId]) ||
              dlRecord?.status === 'downloading');
          const isBookmarked = Boolean(bookmarkedMap[ep.episodeId]);

          return (
            <EpisodeRow
              episode={ep}
              progress={rec}
              isActive={activeEpisode?.episodeId === ep.episodeId}
              isPlaying={isPlaying}
              isDownloaded={isDownloaded}
              isDownloading={isDownloading}
              hasOfflineSubtitle={Boolean(isDownloaded && dlRecord?.subtitleLocalUri)}
              onPressPlay={(episode) => {
                playEpisode(show, episode, {
                  startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
                  openPlayer: true,
                });
              }}
              onPressPdf={
                ep.pdf
                  ? (episode) => {
                      void handleOpenPdf(episode.pdf);
                    }
                  : undefined
              }
              onPressBookmark={(episode) => {
                void handleToggleBookmark(episode);
              }}
              isBookmarked={isBookmarked}
              onPressDownload={
                canDownloadAudio
                  ? (episode) => {
                      void handleToggleDownload(episode);
                    }
                  : undefined
              }
              showSeparator={index < sortedEpisodes.length - 1}
            />
          );
        }}
      />

      <FileViewerModal
        visible={Boolean(viewerFile)}
        file={viewerFile}
        onClose={() => setViewerFile(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  navBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  backBtn: {
    minWidth: 68,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backText: {
    fontSize: 17,
    fontWeight: '400',
  },
  menuBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 4,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  heroWrap: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  artworkWrap: {
    width: 168,
    height: 168,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 6,
  },
  artworkImg: {
    width: '100%',
    height: '100%',
  },
  showTitle: {
    marginTop: 18,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 28,
  },
  publisherText: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
  },
  metaText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '400',
    textAlign: 'center',
  },
  primaryCtaRow: {
    marginTop: 18,
    width: '100%',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryPlayBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryPlayText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  shadowingBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  shadowingBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  pdfSection: {
    marginTop: 14,
    width: '100%',
    maxWidth: 360,
    gap: 8,
  },
  pdfCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  pdfIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfTextCol: {
    flex: 1,
    gap: 1,
  },
  pdfCardLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  pdfCardSub: {
    fontSize: 12,
    fontWeight: '400',
  },
  attachPdfBtn: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  attachPdfText: {
    fontSize: 13,
    fontWeight: '600',
  },
  episodesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  episodesTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  episodesCount: {
    fontSize: 14,
    fontWeight: '500',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 17,
  },
});
