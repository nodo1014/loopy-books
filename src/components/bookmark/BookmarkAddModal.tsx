import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { BookmarkItem } from '../../types';
import { YouTubeService } from '../../services/youtube';
import { useTheme } from '../../theme';

export interface BookmarkAddModalProps {
  visible: boolean;
  initialPreset?: { url: string; title: string; id: string } | null;
  onClose: () => void;
  onAddBookmark: (item: Omit<BookmarkItem, 'id' | 'addedAt'>) => void;
}

export const BookmarkAddModal: React.FC<BookmarkAddModalProps> = React.memo(({
  visible,
  initialPreset,
  onClose,
  onAddBookmark,
}) => {
  const { colors } = useTheme();

  const [inputUrl, setInputUrl] = useState('');
  const [extractedId, setExtractedId] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewChannel, setPreviewChannel] = useState('');
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchYouTubeInfo = async (videoId: string): Promise<{ title: string; channel: string }> => {
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
      if (res.ok) {
        const data = await res.json();
        return {
          title: data.title || '학습 영상',
          channel: data.author_name || 'YouTube',
        };
      }
    } catch {}
    return { title: '학습 영상', channel: 'YouTube' };
  };

  const handleUrlChange = useCallback((text: string) => {
    setInputUrl(text);
    const id = YouTubeService.extractVideoId(text);
    setExtractedId(id);
    if (id) {
      setIsLoadingPreview(true);
      fetchYouTubeInfo(id)
        .then((info) => {
          setPreviewTitle(info.title);
          setPreviewChannel(info.channel);
        })
        .finally(() => {
          setIsLoadingPreview(false);
        });
    } else {
      setPreviewTitle('');
      setPreviewChannel('');
    }
  }, []);

  // When modal opens, populate initial preset or check clipboard
  useEffect(() => {
    if (!visible) return;

    if (initialPreset) {
      setInputUrl(initialPreset.url);
      setExtractedId(initialPreset.id);
      setPreviewTitle(initialPreset.title);
      setPreviewChannel('YouTube');
      return;
    }

    setInputUrl('');
    setExtractedId('');
    setPreviewTitle('');
    setPreviewChannel('');

    Clipboard.getStringAsync()
      .then((clipText) => {
        if (clipText) {
          const detectedId = YouTubeService.extractVideoId(clipText);
          if (detectedId) {
            setInputUrl(clipText.trim());
            setExtractedId(detectedId);
            setIsLoadingPreview(true);
            fetchYouTubeInfo(detectedId)
              .then((info) => {
                setPreviewTitle(info.title);
                setPreviewChannel(info.channel);
              })
              .finally(() => {
                setIsLoadingPreview(false);
              });
          }
        }
      })
      .catch(() => {});
  }, [visible, initialPreset]);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text && text.trim()) {
        handleUrlChange(text.trim());
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } else {
        Alert.alert('알림', '클립보드에 복사된 텍스트가 없습니다.');
      }
    } catch {
      Alert.alert('알림', '클립보드를 읽을 수 없습니다.');
    }
  };

  const handleSave = async () => {
    const id = extractedId || YouTubeService.extractVideoId(inputUrl);
    if (!id) {
      Alert.alert('알림', '올바른 영상 링크 또는 영상 ID를 입력해주세요.');
      return;
    }

    setIsSubmitting(true);
    try {
      let finalTitle = previewTitle;
      let finalChannel = previewChannel || 'YouTube';

      if (!finalTitle || finalTitle === '학습 영상') {
        const info = await fetchYouTubeInfo(id);
        finalTitle = info.title;
        finalChannel = info.channel;
      }

      const isShorts = YouTubeService.isShortsUrl(inputUrl) || Boolean(inputUrl.includes('/shorts'));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onAddBookmark({
        youtubeId: id,
        url: inputUrl.trim() || `https://youtu.be/${id}`,
        title: finalTitle,
        channel: finalChannel,
        category: isShorts ? 'shorts' : 'regular',
        thumb: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
      });

      onClose();
    } catch {
      Alert.alert('오류', '영상 정보를 저장하는 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderTitleWrap}>
              <Ionicons name="thumbs-up" size={18} color="#38bdf8" />
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>좋아요 표시한 영상 등록</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              disabled={isSubmitting}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.modalBody}>
            <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
              영상 링크를 붙여넣으면 제목과 정보를 자동으로 가져와 좋아요 목록에 저장합니다.
            </Text>

            {/* URL input & Paste button */}
            <View style={styles.inputContainer}>
              <TextInput
                style={[
                  styles.urlInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.inputBorder,
                    color: colors.textPrimary,
                  },
                ]}
                value={inputUrl}
                onChangeText={handleUrlChange}
                placeholder="영상 링크 붙여넣기 (https://...)"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSubmitting}
              />
              <TouchableOpacity
                style={styles.pasteBtn}
                onPress={handlePasteFromClipboard}
                disabled={isSubmitting}
                activeOpacity={0.7}
              >
                <Ionicons name="clipboard-outline" size={14} color="#ffffff" />
                <Text style={styles.pasteBtnText}>붙여넣기</Text>
              </TouchableOpacity>
            </View>

            {/* Thumbnail Preview Box */}
            {extractedId ? (
              <View style={[styles.previewBox, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
                <View style={styles.previewThumbWrap}>
                  <Image
                    source={{ uri: `https://img.youtube.com/vi/${extractedId}/hqdefault.jpg` }}
                    style={styles.previewThumb}
                  />
                  <View style={styles.thumbSepiaOverlay} pointerEvents="none" />
                </View>
                <View style={styles.previewTextCol}>
                  {isLoadingPreview ? (
                    <View style={styles.previewLoadingRow}>
                      <ActivityIndicator size="small" color="#ef4444" />
                      <Text style={[styles.previewLoadingText, { color: colors.textSecondary }]}>
                        영상 제목 조회 중...
                      </Text>
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.previewTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                        {previewTitle || '학습 영상'}
                      </Text>
                      <Text style={[styles.previewChannel, { color: colors.textSecondary }]} numberOfLines={1}>
                        {previewChannel || 'YouTube'}
                      </Text>
                    </>
                  )}
                </View>
              </View>
            ) : null}
          </View>

          {/* Modal Footer */}
          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.cancelBtn, { backgroundColor: colors.surfaceSecondary }]}
              onPress={onClose}
              disabled={isSubmitting}
            >
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>취소</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, (!extractedId || isSubmitting) && styles.saveBtnDisabled]}
              onPress={handleSave}
              disabled={!extractedId || isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <View style={styles.saveBtnLoadingRow}>
                  <ActivityIndicator size="small" color="#ffffff" />
                  <Text style={styles.saveBtnText}>저장 중...</Text>
                </View>
              ) : (
                <Text style={styles.saveBtnText}>저장하기</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
});

BookmarkAddModal.displayName = 'BookmarkAddModal';

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalHeaderTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalBody: {
    marginBottom: 20,
  },
  modalSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 14,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  urlInput: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 10,
    gap: 4,
  },
  pasteBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  previewBox: {
    flexDirection: 'row',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  previewThumbWrap: {
    width: 80,
    height: 48,
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1e293b',
  },
  previewThumb: {
    width: '100%',
    height: '100%',
  },
  thumbSepiaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(180, 120, 60, 0.08)',
  },
  previewTextCol: {
    flex: 1,
    marginLeft: 10,
  },
  previewLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewLoadingText: {
    fontSize: 12,
  },
  previewTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  previewChannel: {
    fontSize: 11,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    backgroundColor: '#38bdf8',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  saveBtnDisabled: {
    opacity: 0.5,
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtnLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
