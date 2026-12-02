import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Share,
  TouchableOpacity,
  Image,
  TextInput,
  StyleProp,
  TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { SentenceBookmark, Trackmark, SavedLoop } from '../types';
import { useTheme } from '../theme';
import { ACCENT_COLORS } from '../theme/tokens';
import { formatTime } from '../data/videos';
import { ThumbnailService } from '../services/thumbnailService';
import { getStyles } from './review/ReviewScreen.styles';

export type ReviewSubTab = 'sentences' | 'trackmarks' | 'loops';

/**
 * A read-only but fully selectable text block.
 *
 * RN's `Text selectable` on the New Architecture only exposes a "Copy" action
 * (Fabric's paragraph view has no selection handles), so we use a non-editable
 * multiline TextInput — a real UITextView — which gives the native iOS
 * selection handles and the system edit menu (Copy, Look Up, Translate, Speak).
 */
const SelectableText: React.FC<{
  text: string;
  style?: StyleProp<TextStyle>;
}> = React.memo(({ text, style }) => {
  const [height, setHeight] = useState<number | undefined>(undefined);

  const handleContentSizeChange = useCallback(
    (event: { nativeEvent: { contentSize: { width: number; height: number } } }) => {
      const next = Math.ceil(event.nativeEvent.contentSize.height);
      if (next <= 0) return;
      setHeight((current) =>
        current !== undefined && Math.abs(current - next) <= 1 ? current : next
      );
    },
    []
  );

  return (
    <TextInput
      value={text}
      editable={false}
      multiline
      scrollEnabled={false}
      selectTextOnFocus={false}
      contextMenuHidden={false}
      selectionColor="rgba(34,197,94,0.45)"
      onContentSizeChange={handleContentSizeChange}
      style={[
        style,
        {
          padding: 0,
          margin: 0,
          minHeight: 22,
          textAlignVertical: 'top',
          backgroundColor: 'transparent',
          height,
        },
      ]}
    />
  );
});

SelectableText.displayName = 'SelectableText';

export interface ReviewScreenProps {
  bookmarks: SentenceBookmark[];
  trackmarks?: Trackmark[];
  savedLoops?: SavedLoop[];
  onPlayBookmark: (bookmark: SentenceBookmark) => void;
  onRemoveBookmark: (id: string) => void;
  onPlayTrackmark?: (trackmark: Trackmark) => void;
  onRemoveTrackmark?: (id: number) => void;
  onPlayLoop?: (loop: SavedLoop) => void;
  onRemoveLoop?: (id: number) => void;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = React.memo(({
  bookmarks,
  trackmarks = [],
  savedLoops = [],
  onPlayBookmark,
  onRemoveBookmark,
  onPlayTrackmark,
  onRemoveTrackmark,
  onPlayLoop,
  onRemoveLoop,
}) => {
  const { colors, isDark } = useTheme();
  const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const [subTab, setSubTab] = useState<ReviewSubTab>('sentences');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = useCallback(async (id: string, content: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
  }, []);

  const handleAskAI = useCallback(async (bookmark: SentenceBookmark) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const message = [
      `"${bookmark.text}"`,
      '',
      '이 영어 문장의 뜻, 문법 구조, 뉘앙스를 한국어로 자세히 설명해줘.',
      bookmark.ko ? `참고 번역: ${bookmark.ko}` : '',
      `영상: ${bookmark.videoTitle} (${bookmark.label})`,
    ].filter(Boolean).join('\n');

    try {
      await Share.share({
        title: 'AI에게 문장 질문하기',
        message,
      });
    } catch (error) {
      console.warn('Share failed:', error);
    }
  }, []);

  const handleAskAILoop = useCallback(async (loop: SavedLoop) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const message = [
      loop.text ? `"${loop.text}"` : '',
      '',
      '이 영상 구간의 영어 표현이나 대화의 뜻, 문법, 뉘앙스를 자세히 설명해줘.',
      `영상: ${loop.videoTitle || loop.title} (${loop.label})`,
    ].filter(Boolean).join('\n');

    try {
      await Share.share({
        title: 'AI에게 루프 구간 질문하기',
        message,
      });
    } catch (error) {
      console.warn('Share failed:', error);
    }
  }, []);

  const handleRemoveBookmarkWithAlert = useCallback((bookmark: SentenceBookmark) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onRemoveBookmark(bookmark.id);
  }, [onRemoveBookmark]);

  const handleRemoveTrackmarkWithAlert = useCallback((trackmark: Trackmark) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onRemoveTrackmark?.(trackmark.id);
  }, [onRemoveTrackmark]);

  const handleRemoveLoopWithAlert = useCallback((loop: SavedLoop) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onRemoveLoop?.(loop.id);
  }, [onRemoveLoop]);

  const currentCountText =
    subTab === 'sentences'
      ? `${bookmarks.length}문장`
      : subTab === 'trackmarks'
      ? `${trackmarks.length}개`
      : `${savedLoops.length}구간`;

  return (
    <View style={styles.screen}>
      {/* 1. 상단 타이틀 & 서브탭 스위처 헤더 */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>학습 리뷰 & 복습</Text>
          <Text style={styles.subtitle}>
            북마크 문장, 트랙마크, A-B 루프를 한곳에서 복습하세요
          </Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{currentCountText}</Text>
        </View>
      </View>

      {/* Sub-Tabs: 북마크 문장 vs 트랙마크 vs A-B 루프 */}
      <View style={styles.segmentBar}>
        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'sentences' && styles.segmentBtnSentencesActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSubTab('sentences');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="bookmark"
            size={14}
            color={subTab === 'sentences' ? ACCENT_COLORS.emerald.success : colors.textMuted}
          />
          <Text
            style={[
              styles.segmentText,
              subTab === 'sentences' && styles.segmentTextSentencesActive,
            ]}
          >
            북마크 ({bookmarks.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'trackmarks' && styles.segmentBtnTrackmarksActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSubTab('trackmarks');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="flag"
            size={14}
            color={subTab === 'trackmarks' ? ACCENT_COLORS.sky.primary : colors.textMuted}
          />
          <Text
            style={[
              styles.segmentText,
              subTab === 'trackmarks' && styles.segmentTextTrackmarksActive,
            ]}
          >
            트랙마크 ({trackmarks.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'loops' && styles.segmentBtnLoopsActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSubTab('loops');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="repeat"
            size={14}
            color={subTab === 'loops' ? ACCENT_COLORS.amber.primary : colors.textMuted}
          />
          <Text
            style={[
              styles.segmentText,
              subTab === 'loops' && styles.segmentTextLoopsActive,
            ]}
          >
            A-B 루프 ({savedLoops.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* 2. 본문 스크롤 리스트 */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {/* 2-A. 문장 북마크 탭 */}
        {subTab === 'sentences' && (
          <>
            <View style={styles.hintBox}>
              <Ionicons name="hand-left-outline" size={16} color={ACCENT_COLORS.emerald.success} />
              <Text style={styles.hintText}>
                문장을 길게 눌러 드래그하면 iOS 내장 메뉴로 말하기·복사·사전 찾기·번역을
                쓸 수 있습니다. AI에 붙여넣을 수도 있습니다.
              </Text>
            </View>

            {bookmarks.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="bookmark-outline" size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>저장된 문장이 없습니다</Text>
                <Text style={styles.emptyDesc}>
                  플레이어에서 자막을 터치하거나 북마크 아이콘을 탭하면{'\n'}해당 구간과 함께 보관함에 저장됩니다.
                </Text>
              </View>
            ) : (
              bookmarks.map((bookmark) => {
                const isCopied = copiedId === bookmark.id;
                return (
                  <View key={bookmark.id} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <View style={styles.cardThumbWrap}>
                        {bookmark.thumb ? (
                          <Image source={{ uri: bookmark.thumb }} style={styles.cardThumb} resizeMode="cover" />
                        ) : (
                          <View style={styles.cardThumbFallback}>
                            <Ionicons name="videocam-outline" size={16} color={colors.textMuted} />
                          </View>
                        )}
                        <View style={styles.cardThumbSepiaOverlay} pointerEvents="none" />
                      </View>
                      <View style={styles.videoInfo}>
                        <Text style={styles.videoTitle} numberOfLines={1}>
                          {bookmark.videoTitle}
                        </Text>
                        <Text style={styles.videoMeta} numberOfLines={1}>
                          {bookmark.channel || 'YouTube'} • {bookmark.label}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.playBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                          onPlayBookmark(bookmark);
                        }}
                        accessibilityLabel="이 문장 구간 재생"
                      >
                        <Ionicons name="play" size={18} color="#000000" style={{ marginLeft: 2 }} />
                      </TouchableOpacity>
                    </View>

                    <SelectableText text={bookmark.text} style={styles.sentenceText} />

                    {bookmark.ko ? (
                      <SelectableText text={bookmark.ko} style={styles.translationText} />
                    ) : null}

                    <View style={styles.timeRow}>
                      <Ionicons name="time-outline" size={13} color={colors.textMuted} />
                      <Text style={styles.timeText}>
                        {formatTime(bookmark.start)} - {formatTime(bookmark.end)}
                      </Text>
                    </View>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() =>
                          handleCopy(
                            bookmark.id,
                            bookmark.ko ? `${bookmark.text}\n${bookmark.ko}` : bookmark.text
                          )
                        }
                      >
                        <Ionicons name="copy-outline" size={15} color={colors.textMuted} />
                        <Text style={styles.actionText}>{isCopied ? '복사됨' : '복사'}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.actionBtn} onPress={() => handleAskAI(bookmark)}>
                        <Ionicons name="sparkles-outline" size={15} color={ACCENT_COLORS.emerald.success} />
                        <Text style={[styles.actionText, { color: ACCENT_COLORS.emerald.success }]}>AI에게 묻기</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.actionBtn} onPress={() => handleRemoveBookmarkWithAlert(bookmark)}>
                        <Ionicons name="trash-outline" size={15} color={ACCENT_COLORS.rose.primary} />
                        <Text style={[styles.actionText, { color: ACCENT_COLORS.rose.primary }]}>삭제</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {/* 2-B. 트랙마크 탭 */}
        {subTab === 'trackmarks' && (
          <>
            <View style={[styles.hintBox, styles.hintBoxTrackmarks]}>
              <Ionicons name="flag-outline" size={16} color={ACCENT_COLORS.sky.primary} />
              <Text style={styles.hintText}>
                플레이어 자막 우측 ▽ 버튼으로 찍은 트랙마크 목록입니다. 재생 버튼을 누르면 해당 타임스탬프로 즉시 이동합니다.
              </Text>
            </View>

            {trackmarks.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="flag-outline" size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>저장된 트랙마크가 없습니다</Text>
                <Text style={styles.emptyDesc}>
                  플레이어에서 자막 우측 끝 ▽ 버튼을 눌러{'\n'}중요한 순간을 트랙마크로 기록해보세요.
                </Text>
              </View>
            ) : (
              trackmarks.map((tm, idx) => {
                const isCopied = copiedId === `tm-${tm.id}`;
                const effectiveThumb = ThumbnailService.getEffectiveThumb(tm.thumb, tm.videoId, tm.time);
                return (
                  <View key={tm.id ?? `tm-${idx}`} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <View style={styles.cardThumbWrap}>
                        {effectiveThumb ? (
                          <Image source={{ uri: effectiveThumb }} style={styles.cardThumb} resizeMode="cover" />
                        ) : (
                          <View
                            style={[
                              styles.cardThumbFallback,
                              { backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#e0f2fe' },
                            ]}
                          >
                            <Ionicons name="flag" size={16} color={ACCENT_COLORS.sky.primary} />
                          </View>
                        )}
                        <View style={styles.cardThumbSepiaOverlay} pointerEvents="none" />
                      </View>

                      <View style={styles.videoInfo}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                          <View style={styles.trackmarkIndexBadge}>
                            <Text style={styles.trackmarkIndexText}>#{idx + 1}</Text>
                          </View>
                          <Text style={styles.trackmarkTimeLabel}>{tm.timeLabel}</Text>
                          <Text style={styles.videoMeta}>{tm.dateLabel}</Text>
                        </View>
                        <Text style={styles.videoTitle} numberOfLines={1}>
                          {tm.videoTitle || (tm.videoId ? `영상: ${tm.videoId}` : '트랙마크')}
                          {tm.channel ? ` • ${tm.channel}` : ''}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={[styles.playBtn, styles.playBtnTrackmark]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                          onPlayTrackmark?.(tm);
                        }}
                        accessibilityLabel="이 트랙마크 지점으로 재생"
                      >
                        <Ionicons name="play" size={18} color="#000000" style={{ marginLeft: 2 }} />
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.trackmarkSnippetText}>
                      {tm.text || '마킹된 구간'}
                    </Text>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => handleCopy(`tm-${tm.id}`, tm.text || tm.timeLabel)}
                      >
                        <Ionicons name="copy-outline" size={15} color={colors.textMuted} />
                        <Text style={styles.actionText}>{isCopied ? '복사됨' : '복사'}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.actionBtn, { marginLeft: 'auto' }]}
                        onPress={() => handleRemoveTrackmarkWithAlert(tm)}
                      >
                        <Ionicons name="trash-outline" size={15} color={ACCENT_COLORS.rose.primary} />
                        <Text style={[styles.actionText, { color: ACCENT_COLORS.rose.primary }]}>삭제</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {/* 2-C. A-B 루프 탭 */}
        {subTab === 'loops' && (
          <>
            <View style={[styles.hintBox, styles.hintBoxLoops]}>
              <Ionicons name="repeat-outline" size={16} color={ACCENT_COLORS.amber.primary} />
              <Text style={styles.hintText}>
                플레이어 컨트롤에서 A-B 반복 설정한 집중 연습 구간 목록입니다. 자막이 지원되지 않는 구간도 정확히 보존되며 원클릭으로 반복 재생할 수 있습니다.
              </Text>
            </View>

            {savedLoops.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="repeat-outline" size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>저장된 A-B 루프가 없습니다</Text>
                <Text style={styles.emptyDesc}>
                  플레이어 컨트롤에서 A-B 버튼을 눌러 구간을 설정하면{'\n'}집중 연습한 루프가 자동으로 저장됩니다.
                </Text>
              </View>
            ) : (
              savedLoops.map((loop, idx) => {
                const isCopied = copiedId === `loop-${loop.id}`;
                const loopDuration = Math.max(0, loop.end - loop.start).toFixed(1);
                return (
                  <View key={loop.id ?? `loop-${idx}`} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <View style={styles.cardThumbWrap}>
                        {loop.thumb ? (
                          <Image source={{ uri: loop.thumb }} style={styles.cardThumb} resizeMode="cover" />
                        ) : (
                          <View
                            style={[
                              styles.cardThumbFallback,
                              { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : '#fef3c7' },
                            ]}
                          >
                            <Ionicons name="repeat" size={16} color={ACCENT_COLORS.amber.primary} />
                          </View>
                        )}
                        <View style={styles.cardThumbSepiaOverlay} pointerEvents="none" />
                      </View>

                      <View style={styles.videoInfo}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                          <View style={styles.loopBadge}>
                            <Text style={styles.loopBadgeText}>A-B</Text>
                          </View>
                          <Text style={styles.loopTimeLabel}>
                            {loop.label || `${formatTime(loop.start)} - ${formatTime(loop.end)}`}
                          </Text>
                        </View>
                        <Text style={styles.videoTitle} numberOfLines={1}>
                          {loop.videoTitle || loop.title}
                          {loop.channel ? ` • ${loop.channel}` : ''}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={[styles.playBtn, styles.playBtnLoop]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                          onPlayLoop?.(loop);
                        }}
                        accessibilityLabel="이 A-B 구간 재생"
                      >
                        <Ionicons name="play" size={18} color="#000000" style={{ marginLeft: 2 }} />
                      </TouchableOpacity>
                    </View>

                    {loop.text ? (
                      <SelectableText text={loop.text} style={styles.sentenceText} />
                    ) : null}

                    <View style={styles.timeRow}>
                      <Ionicons name="repeat-outline" size={13} color={ACCENT_COLORS.amber.primary} />
                      <Text style={styles.timeText}>
                        {formatTime(loop.start)} ~ {formatTime(loop.end)} ({loopDuration}초 집중 반복)
                      </Text>
                    </View>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() =>
                          handleCopy(
                            `loop-${loop.id}`,
                            loop.text
                              ? `${loop.text}\n(${loop.videoTitle || ''} ${loop.label})`
                              : `${loop.videoTitle || '루프'} ${loop.label}`
                          )
                        }
                      >
                        <Ionicons name="copy-outline" size={15} color={colors.textMuted} />
                        <Text style={styles.actionText}>{isCopied ? '복사됨' : '복사'}</Text>
                      </TouchableOpacity>

                      {loop.text ? (
                        <TouchableOpacity style={styles.actionBtn} onPress={() => handleAskAILoop(loop)}>
                          <Ionicons name="sparkles-outline" size={15} color={ACCENT_COLORS.amber.primary} />
                          <Text style={[styles.actionText, { color: ACCENT_COLORS.amber.primary }]}>AI에게 묻기</Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        style={[styles.actionBtn, { marginLeft: 'auto' }]}
                        onPress={() => handleRemoveLoopWithAlert(loop)}
                      >
                        <Ionicons name="trash-outline" size={15} color={ACCENT_COLORS.rose.primary} />
                        <Text style={[styles.actionText, { color: ACCENT_COLORS.rose.primary }]}>삭제</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
});

ReviewScreen.displayName = 'ReviewScreen';
