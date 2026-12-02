import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Sentence, SentenceBookmark, HighValueSentence, ExportedFileItem } from '../types';
import {
  ExportFormat,
  ExportScope,
  ExportLanguage,
  ExportOptions,
  exportAndSaveToLibrary,
  shareExportedFile
} from '../services/exportService';
import { useTheme } from '../theme';
import { isLearningWorthySentence } from '../core/quizEngine';

interface Props {
  visible: boolean;
  video: { title: string; channel?: string; youtubeId?: string };
  sentences: Sentence[];
  bookmarks?: SentenceBookmark[];
  highValueDB?: Map<number, HighValueSentence>;
  onClose: () => void;
  onShowToast?: (message: string, duration?: number, icon?: keyof typeof Ionicons.glyphMap) => void;
  onExportSuccess?: (file: ExportedFileItem) => void;
  onNavigateToLibrary?: () => void;
  useNativeModal?: boolean;
}

interface FormatOption {
  format: ExportFormat;
  title: string;
  tag: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    format: 'epub',
    title: 'EPUB 전자책',
    tag: 'e-Book',
    desc: 'Apple 도서, 킨들, 리더기 완벽 호환',
    icon: 'book',
    color: '#3b82f6'
  },
  {
    format: 'pdf',
    title: 'PDF 학습지 / 인쇄',
    tag: 'Print & Pad',
    desc: 'A4 2열 대역본 및 굿노트/빈칸 워크시트',
    icon: 'document-attach',
    color: '#ef4444'
  },
  {
    format: 'csv',
    title: 'CSV 스프레드시트',
    tag: 'Anki / Excel',
    desc: '엑셀, 넘버스 및 Anki/Quizlet 단어장',
    icon: 'grid',
    color: '#10b981'
  },
  {
    format: 'txt',
    title: 'TXT 텍스트 스크립트',
    tag: 'Notes',
    desc: '노션, 옵시디언, 메모장 필기용',
    icon: 'document-text',
    color: '#f59e0b'
  }
];

export const ExportModal: React.FC<Props> = React.memo(({
  visible,
  video,
  sentences,
  bookmarks = [],
  highValueDB,
  onClose,
  onShowToast,
  onExportSuccess,
  onNavigateToLibrary,
  useNativeModal = true
}) => {
  const { colors, isDark } = useTheme();
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('epub');
  const [selectedScope, setSelectedScope] = useState<ExportScope>('all');
  const [selectedLang, setSelectedLang] = useState<ExportLanguage>('dual');
  const [includeTimestamps, setIncludeTimestamps] = useState<boolean>(false);
  const [includeSentenceNumbers, setIncludeSentenceNumbers] = useState<boolean>(false); // ⭐️ 기본값 미체크
  const [includeVocabulary, setIncludeVocabulary] = useState<boolean>(false); // ⭐️ 기본값 미체크
  const [isClozeWorksheet, setIsClozeWorksheet] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // 현재 영상에 매칭되는 북마크 개수 계산
  const videoBookmarksCount = bookmarks.filter(b =>
    !video.youtubeId || b.videoId === video.youtubeId
  ).length;

  // 핵심 학습 문장 개수 계산
  const quizCount = highValueDB ? highValueDB.size : sentences.filter(s => isLearningWorthySentence(s)).length;

  const handleExport = async (shouldShare: boolean = true) => {
    if (!sentences || sentences.length === 0) {
      Alert.alert('자막 없음', '현재 영상에 내보낼 수 있는 자막 문장이 없습니다. 자막이 준비된 후 다시 시도해 주세요.');
      return;
    }

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsExporting(true);

      const options: ExportOptions = {
        format: selectedFormat,
        scope: selectedScope,
        language: selectedLang,
        includeTimestamps,
        includeSentenceNumbers,
        includeVocabulary,
        isClozeWorksheet: selectedFormat === 'pdf' && isClozeWorksheet
      };

      const result = await exportAndSaveToLibrary(
        sentences,
        video,
        options,
        bookmarks,
        highValueDB
      );

      setIsExporting(false);

      if (result.success && result.fileItem) {
        onExportSuccess?.(result.fileItem);

        if (shouldShare) {
          // ⭐️ 바로 시스템 공유 시트(Apple Books, 파일 앱 저장, AirDrop 등) 열기
          try {
            await shareExportedFile(result.fileItem);
            onShowToast?.(
              `📁 '${result.fileItem.fileName}' 내보내기 완료`,
              2500,
              'checkmark-circle'
            );
          } catch {}
          onClose();
        } else {
          Alert.alert(
            '보관함 저장 완료',
            `'${result.fileItem.fileName}' 파일이 내장 보관함에 저장되었습니다.\n\n어떻게 진행할까요?`,
            [
              {
                text: '공유 / 앱으로 열기',
                onPress: async () => {
                  if (result.fileItem) {
                    await shareExportedFile(result.fileItem);
                  }
                  onClose();
                }
              },
              {
                text: '보관함으로 이동',
                onPress: () => {
                  onClose();
                  setTimeout(() => {
                    onNavigateToLibrary?.();
                  }, Platform.OS === 'ios' ? 250 : 50);
                }
              },
              {
                text: '완료 (닫기)',
                style: 'cancel',
                onPress: () => onClose()
              }
            ]
          );
        }
      } else {
        const errorMsg = result.error || '내보내기 중 문제가 발생했습니다.';
        if (onShowToast) {
          onShowToast(errorMsg, 3000, 'alert-circle');
        } else {
          Alert.alert('내보내기 오류', errorMsg);
        }
      }
    } catch (err: any) {
      setIsExporting(false);
      const errorMsg = err?.message || '내보내기 실패';
      if (onShowToast) {
        onShowToast(errorMsg, 3000, 'alert-circle');
      } else {
        Alert.alert('오류 발생', errorMsg);
      }
    }
  };

  if (!visible) return null;

  const modalContent = (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

      <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {/* Top Handle */}
        <View style={[styles.handle, { backgroundColor: colors.border }]} />

          {/* Header */}
          <View style={[styles.headerRow, { borderColor: colors.border }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <View style={styles.titleBadgeRow}>
                <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>자막 내보내기</Text>
                <View style={[styles.speaterBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
                  <Text style={[styles.speaterBadgeText, { color: colors.textPrimary }]}>스크립트 추출</Text>
                </View>
              </View>
              <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                {video.title || '학습 스크립트'}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* 1. 포맷 선택 (Format) */}
            <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>1. 파일 포맷 선택</Text>
            <View style={styles.formatGrid}>
              {FORMAT_OPTIONS.map((item) => {
                const isSelected = selectedFormat === item.format;
                return (
                  <TouchableOpacity
                    key={item.format}
                    style={[
                      styles.formatCard,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                      isSelected && [styles.formatCardActive, { backgroundColor: isDark ? '#3a3c40' : '#f4f4f5', borderColor: colors.textPrimary }]
                    ]}
                    activeOpacity={0.75}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedFormat(item.format);
                    }}
                  >
                    <View style={styles.formatCardHeader}>
                      <View
                        style={[
                          styles.iconBox,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                          isSelected && [styles.iconBoxActive, { backgroundColor: isDark ? '#3f3f46' : '#e4e4e7', borderColor: colors.textPrimary }]
                        ]}
                      >
                        <Ionicons
                          name={item.icon}
                          size={18}
                          color={isSelected ? (isDark ? '#ffffff' : '#000000') : colors.textSecondary}
                        />
                      </View>
                      <View style={[
                        styles.formatTag,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                        isSelected && [styles.formatTagActive, { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary }]
                      ]}>
                        <Text style={[
                          styles.formatTagText,
                          { color: colors.textSecondary },
                          isSelected && [styles.formatTagTextActive, { color: colors.background }]
                        ]}>
                          {item.tag}
                        </Text>
                      </View>
                    </View>

                    <Text style={[
                      styles.formatTitle,
                      { color: colors.textSecondary },
                      isSelected && [styles.formatTitleActive, { color: colors.textPrimary }]
                    ]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.formatDesc, { color: colors.textTertiary }]} numberOfLines={2}>
                      {item.desc}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 2. 내보낼 문장 범위 (Scope) */}
            <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>2. 내보낼 문장 범위</Text>
            <View style={styles.scopeRow}>
              <TouchableOpacity
                style={[
                  styles.scopeBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedScope === 'all' && [styles.scopeBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedScope('all');
                }}
              >
                <Text style={[
                  styles.scopeBtnText,
                  { color: colors.textSecondary },
                  selectedScope === 'all' && [styles.scopeBtnTextActive, { color: colors.textPrimary }]
                ]}>
                  전체 ({sentences.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.scopeBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedScope === 'bookmarks' && [styles.scopeBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedScope('bookmarks');
                }}
              >
                <Text
                  style={[
                    styles.scopeBtnText,
                    { color: colors.textSecondary },
                    selectedScope === 'bookmarks' && [styles.scopeBtnTextActive, { color: colors.textPrimary }]
                  ]}
                >
                  ⭐ 북마크 ({videoBookmarksCount})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.scopeBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedScope === 'quiz' && [styles.scopeBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedScope('quiz');
                }}
              >
                <Text
                  style={[
                    styles.scopeBtnText,
                    { color: colors.textSecondary },
                    selectedScope === 'quiz' && [styles.scopeBtnTextActive, { color: colors.textPrimary }]
                  ]}
                >
                  🎯 핵심 문장 ({quizCount})
                </Text>
              </TouchableOpacity>
            </View>

            {/* 3. 언어 설정 (Language) */}
            <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>3. 언어 표기 방식</Text>
            <View style={styles.langRow}>
              <TouchableOpacity
                style={[
                  styles.langBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedLang === 'dual' && [styles.langBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedLang('dual');
                }}
              >
                <Text style={[
                  styles.langBtnText,
                  { color: colors.textSecondary },
                  selectedLang === 'dual' && [styles.langBtnTextActive, { color: colors.textPrimary }]
                ]}>
                  한/영 동시 (대역)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.langBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedLang === 'en' && [styles.langBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedLang('en');
                }}
              >
                <Text style={[
                  styles.langBtnText,
                  { color: colors.textSecondary },
                  selectedLang === 'en' && [styles.langBtnTextActive, { color: colors.textPrimary }]
                ]}>
                  영어 원문만
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.langBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  selectedLang === 'ko' && [styles.langBtnActive, { backgroundColor: isDark ? '#3a3c40' : '#e4e4e7', borderColor: colors.textPrimary }]
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedLang('ko');
                }}
              >
                <Text style={[
                  styles.langBtnText,
                  { color: colors.textSecondary },
                  selectedLang === 'ko' && [styles.langBtnTextActive, { color: colors.textPrimary }]
                ]}>
                  한국어 해석만
                </Text>
              </TouchableOpacity>
            </View>

            {/* 4. 부가 옵션 (인덱스 번호 / 어휘 / 타임코드 / Cloze 시험지) */}
            <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>4. 추가 옵션</Text>
            <View style={styles.optionsList}>
              {/* 문장 인덱스 번호 (기본값 미체크) */}
              <TouchableOpacity
                style={[styles.toggleRow, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
                activeOpacity={0.7}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setIncludeSentenceNumbers(!includeSentenceNumbers);
                }}
              >
                <View style={styles.toggleLabelRow}>
                  <Ionicons name="list-outline" size={18} color={colors.textSecondary} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>문장 인덱스 번호 (#1, #2...)</Text>
                    <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>문장 순번을 표기합니다 (기본: 미체크)</Text>
                  </View>
                </View>
                <Ionicons
                  name={includeSentenceNumbers ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={includeSentenceNumbers ? '#22c55e' : colors.textTertiary}
                />
              </TouchableOpacity>

              {/* 어휘 (핵심 단어) (기본값 미체크) */}
              <TouchableOpacity
                style={[styles.toggleRow, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
                activeOpacity={0.7}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setIncludeVocabulary(!includeVocabulary);
                }}
              >
                <View style={styles.toggleLabelRow}>
                  <Ionicons name="school-outline" size={18} color={colors.textSecondary} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>어휘 (핵심 학습 단어)</Text>
                    <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>문장별 핵심 공략 어휘를 함께 표기합니다 (기본: 미체크)</Text>
                  </View>
                </View>
                <Ionicons
                  name={includeVocabulary ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={includeVocabulary ? '#22c55e' : colors.textTertiary}
                />
              </TouchableOpacity>

              {/* 타임코드 포함 */}
              <TouchableOpacity
                style={[styles.toggleRow, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
                activeOpacity={0.7}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setIncludeTimestamps(!includeTimestamps);
                }}
              >
                <View style={styles.toggleLabelRow}>
                  <Ionicons name="time-outline" size={18} color={colors.textSecondary} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>타임코드 포함</Text>
                    <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>[01:23 ~ 01:28] 시간 태그를 함께 표기합니다</Text>
                  </View>
                </View>
                <Ionicons
                  name={includeTimestamps ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={includeTimestamps ? '#22c55e' : colors.textTertiary}
                />
              </TouchableOpacity>

              {selectedFormat === 'pdf' && (
                <TouchableOpacity
                  style={[
                    styles.toggleRow,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    isClozeWorksheet && styles.specialOptionRowActive
                  ]}
                  activeOpacity={0.7}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsClozeWorksheet(!isClozeWorksheet);
                  }}
                >
                  <View style={styles.toggleLabelRow}>
                    <Text style={{ fontSize: 16 }}>📝</Text>
                    <View style={{ marginLeft: 8 }}>
                      <Text style={[styles.toggleLabel, { color: colors.textPrimary }, isClozeWorksheet && { fontWeight: '800' }]}>
                        빈칸 채우기 시험지 모드 (Cloze Worksheet)
                      </Text>
                      <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                        핵심 단어를 빈칸으로 변환하고 문서 맨 뒤에 정답지를 제공합니다
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={isClozeWorksheet ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={isClozeWorksheet ? (isDark ? '#ffffff' : colors.primary) : colors.textTertiary}
                  />
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>

          {/* Action Buttons: 기기로 내보내기(공유) + 보관함에 저장 */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.exportBtn, { backgroundColor: colors.textPrimary }, isExporting && styles.exportBtnDisabled]}
              onPress={() => handleExport(true)}
              disabled={isExporting}
              activeOpacity={0.8}
            >
              {isExporting ? (
                <>
                  <ActivityIndicator size="small" color={colors.background} />
                  <Text style={[styles.exportBtnText, { color: colors.background }]}>파일 생성 및 내보내는 중...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="share-outline" size={18} color={colors.background} />
                  <Text style={[styles.exportBtnText, { color: colors.background }]}>
                    {selectedFormat.toUpperCase()} 내보내기 (공유 / 다른 앱 열기)
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveToLibraryBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }, isExporting && styles.exportBtnDisabled]}
              onPress={() => handleExport(false)}
              disabled={isExporting}
              activeOpacity={0.7}
            >
              <Ionicons name="folder-outline" size={16} color={colors.textPrimary} style={{ marginRight: 6 }} />
              <Text style={[styles.saveToLibraryBtnText, { color: colors.textPrimary }]}>
                보관함에만 저장
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
  );

  if (useNativeModal) {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="slide"
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={onClose}
      >
        {modalContent}
      </Modal>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 9999 }]}>
      {modalContent}
    </View>
  );
});

ExportModal.displayName = 'ExportModal';

const styles: any = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(21, 23, 26, 0.72)',
    justifyContent: 'flex-end'
  },
  sheet: {
    backgroundColor: '#292a2d',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: '#3a3c40',
    maxHeight: '90%',
    paddingBottom: 34,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 20
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: '#3f3f46',
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: '#3a3c40'
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3
  },
  speaterBadge: {
    backgroundColor: '#3a3c40',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#3f3f46'
  },
  speaterBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700'
  },
  headerSubtitle: {
    color: '#71717a',
    fontSize: 12
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3a3c40',
    alignItems: 'center',
    justifyContent: 'center'
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 14
  },
  sectionTitle: {
    color: '#71717a',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
    marginTop: 14
  },
  formatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  formatCard: {
    width: '48.5%',
    backgroundColor: '#333438',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  formatCardActive: {
    backgroundColor: '#3a3c40',
    borderColor: '#ffffff'
  },
  formatCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#292a2d',
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  iconBoxActive: {
    backgroundColor: '#3f3f46',
    borderColor: '#52525b'
  },
  formatTag: {
    backgroundColor: '#292a2d',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  formatTagActive: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff'
  },
  formatTagText: {
    color: '#71717a',
    fontSize: 9.5,
    fontWeight: '700'
  },
  formatTagTextActive: {
    color: '#09090b',
    fontWeight: '800'
  },
  formatTitle: {
    color: '#a1a1aa',
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2
  },
  formatTitleActive: {
    color: '#ffffff',
    fontWeight: '800'
  },
  formatDesc: {
    color: '#71717a',
    fontSize: 11,
    lineHeight: 14
  },
  scopeRow: {
    flexDirection: 'row',
    gap: 8
  },
  scopeBtn: {
    flex: 1,
    backgroundColor: '#333438',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  scopeBtnActive: {
    backgroundColor: '#3a3c40',
    borderColor: '#3f3f46'
  },
  scopeBtnText: {
    color: '#71717a',
    fontSize: 12,
    fontWeight: '600'
  },
  scopeBtnTextActive: {
    color: '#ffffff',
    fontWeight: '700'
  },
  langRow: {
    flexDirection: 'row',
    gap: 8
  },
  langBtn: {
    flex: 1,
    backgroundColor: '#333438',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  langBtnActive: {
    backgroundColor: '#3a3c40',
    borderColor: '#3f3f46'
  },
  langBtnText: {
    color: '#71717a',
    fontSize: 12,
    fontWeight: '600'
  },
  langBtnTextActive: {
    color: '#ffffff',
    fontWeight: '700'
  },
  optionsList: {
    gap: 8,
    marginBottom: 20
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#333438',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3a3c40'
  },
  specialOptionRowActive: {
    backgroundColor: '#333438',
    borderColor: '#3f3f46'
  },
  toggleLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10
  },
  toggleLabel: {
    color: '#e5e7eb',
    fontSize: 13,
    fontWeight: '600'
  },
  toggleSub: {
    color: '#71717a',
    fontSize: 11,
    marginTop: 2
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8
  },
  exportBtn: {
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6
  },
  exportBtnDisabled: {
    opacity: 0.5
  },
  exportBtnText: {
    color: '#09090b',
    fontSize: 14.5,
    fontWeight: '800'
  },
  saveToLibraryBtn: {
    backgroundColor: '#3a3c40',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3f3f46'
  },
  saveToLibraryBtnText: {
    color: '#d4d4d8',
    fontSize: 13,
    fontWeight: '600'
  }
});
