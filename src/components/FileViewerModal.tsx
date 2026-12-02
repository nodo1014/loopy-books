/**
 * FileViewerModal
 * ──────────────
 * 보관함에서 바로 열 수 있는 고성능 인앱 문서 뷰어 (서식 없는 미리보기)
 *
 * 1. PDF 뷰어 (PdfViewer)
 *    • iOS WKWebView 네이티브 PDF 렌더링 (핀치 줌, 고해상도 벡터 페이지)
 *    • 파일 캐시 유실 시 sentences 기반 즉시 복구/재생성 자동 폴백
 *    • 공유 (AirDrop, 파일 앱 등) 및 인쇄(Print) 지원
 *
 * 2. TXT 텍스트 뷰어 (TxtViewer)
 *    • 서식 없는(Plain text) 순수 텍스트 미리보기
 *    • 줄 수 / 글자 수 카운터, 글자 크기(A-/A+) 조절, 폰트(고정폭/고딕) 토글
 *    • 전체 복사 및 공유 지원 (편집기 제거)
 *
 * 3. CSV / SRT / 기타 데이터 뷰어 (DataViewer)
 *    • 텍스트/표 형태 뷰어 + 복사 & 공유
 */

import React, {
  useState,
  useCallback,
  useEffect,
  useMemo,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExportedFileItem } from '../types';
import { shareExportedFile, generatePdfHtml } from '../services/exportService';
import { StorageService } from '../services/storage';
import { useTheme } from '../theme';

let PrintModule: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  PrintModule = require('expo-print');
} catch {}

let SharingModule: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SharingModule = require('expo-sharing');
} catch {}

// ─────────────────────────────────────────
// Props
// ─────────────────────────────────────────
export interface FileViewerModalProps {
  visible: boolean;
  file: ExportedFileItem | null;
  onClose: () => void;
  onUpdateFile?: (updatedFile: ExportedFileItem) => void;
  onOpenReader?: (file: ExportedFileItem) => void;
}

// ─────────────────────────────────────────
// Helper constants & functions
// ─────────────────────────────────────────
const FORMAT_CONFIG: Record<
  string,
  { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  pdf: { label: 'PDF 문서', color: '#ef4444', icon: 'document-text' },
  txt: { label: 'TXT 텍스트', color: '#3b82f6', icon: 'document-text' },
  csv: { label: 'CSV 표', color: '#10b981', icon: 'grid' },
  srt: { label: 'SRT 자막', color: '#8b5cf6', icon: 'film' },
  epub: { label: 'EPUB 전자책', color: '#f59e0b', icon: 'book' },
};

function getFormatInfo(format: string) {
  return FORMAT_CONFIG[format] ?? {
    label: format.toUpperCase(),
    color: '#71717a',
    icon: 'document',
  };
}

// ─────────────────────────────────────────
// 1. PDF 뷰어 컴포넌트
// ─────────────────────────────────────────
const PdfViewer: React.FC<{
  file: ExportedFileItem;
  onFileUpdated?: (file: ExportedFileItem) => void;
}> = ({ file, onFileUpdated }) => {
  const { colors } = useTheme();
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const [fallbackHtml, setFallbackHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState<boolean>(false);

  // PDF 경로 검증 및 필요 시 자동 복구/재생성
  useEffect(() => {
    let cancelled = false;

    async function initPdf() {
      setLoading(true);
      setErrorMsg(null);
      setFallbackHtml(null);

      try {
        // 1) 기존 fileUri가 유효한지 확인
        if (file.fileUri) {
          const info = await FileSystem.getInfoAsync(file.fileUri);
          if (info.exists) {
            if (!cancelled) {
              setResolvedUri(file.fileUri);
              setLoading(false);
            }
            return;
          }
        }

        // 2) fileUri가 없거나 유실된 경우: sentences가 있으면 PDF 재합성
        if (file.sentences && file.sentences.length > 0) {
          const html = generatePdfHtml(
            file.sentences,
            { title: file.videoTitle },
            {
              format: 'pdf',
              scope: 'all',
              language: 'dual',
              includeTimestamps: true,
              includeSentenceNumbers: false,
              includeVocabulary: true,
            }
          );

          if (PrintModule?.printToFileAsync) {
            try {
              const { uri } = await PrintModule.printToFileAsync({ html });
              if (uri) {
                // Storage 및 상위 상태 업데이트
                await StorageService.updateExportedFile(file.id, { fileUri: uri });
                if (!cancelled) {
                  setResolvedUri(uri);
                  setLoading(false);
                  onFileUpdated?.({ ...file, fileUri: uri });
                }
                return;
              }
            } catch (printErr) {
              console.warn('[PdfViewer] printToFileAsync failed, falling back to HTML:', printErr);
            }
          }

          // Print 모듈이 없거나 실패하면 HTML 직접 렌더링
          if (!cancelled) {
            setFallbackHtml(html);
            setLoading(false);
          }
          return;
        }

        // 3) sentences도 없고 파일도 없는 경우
        if (!cancelled) {
          setErrorMsg('PDF 파일 경로를 찾을 수 없으며 자막 문장 정보가 없습니다.');
          setLoading(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'PDF 파일을 불러오는 중 오류가 발생했습니다.');
          setLoading(false);
        }
      }
    }

    initPdf();
    return () => {
      cancelled = true;
    };
  }, [file, onFileUpdated]);

  // 공유 핸들러
  const handleShare = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsSharing(true);
    try {
      const targetUri = resolvedUri || file.fileUri;
      if (SharingModule?.shareAsync && targetUri) {
        await SharingModule.shareAsync(targetUri, {
          mimeType: 'application/pdf',
          dialogTitle: `${file.fileName} 공유`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        await shareExportedFile({ ...file, fileUri: targetUri || undefined });
      }
    } catch (e: any) {
      Alert.alert('공유 실패', e?.message || '파일을 공유할 수 없습니다.');
    } finally {
      setIsSharing(false);
    }
  }, [resolvedUri, file]);

  // 인쇄 핸들러
  const handlePrint = useCallback(async () => {
    if (!PrintModule?.printAsync) {
      Alert.alert('알림', '현재 환경에서 시스템 인쇄를 지원하지 않습니다.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      if (resolvedUri) {
        await PrintModule.printAsync({ uri: resolvedUri });
      } else if (fallbackHtml) {
        await PrintModule.printAsync({ html: fallbackHtml });
      }
    } catch (e: any) {
      console.warn('[PdfViewer] Print error:', e);
    }
  }, [resolvedUri, fallbackHtml]);

  // 파일이 위치한 디렉토리 readAccessUrl 계산
  const readAccessUrl = useMemo(() => {
    if (!resolvedUri) return undefined;
    const lastSlash = resolvedUri.lastIndexOf('/');
    return lastSlash !== -1 ? resolvedUri.substring(0, lastSlash + 1) : undefined;
  }, [resolvedUri]);

  return (
    <View style={pdfStyles.container}>
      {/* 본문 WebView */}
      {resolvedUri ? (
        <WebView
          source={{ uri: resolvedUri }}
          style={pdfStyles.webview}
          originWhitelist={['*', 'file://*']}
          allowFileAccess={true}
          allowUniversalAccessFromFileURLs={true}
          allowingReadAccessToURL={readAccessUrl}
          scalesPageToFit={true}
          bounces={true}
          scrollEnabled={true}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={(e) => {
            setLoading(false);
            setErrorMsg(`PDF 렌더링 오류: ${e.nativeEvent.description}`);
          }}
        />
      ) : fallbackHtml ? (
        <WebView
          source={{ html: fallbackHtml }}
          style={pdfStyles.webview}
          originWhitelist={['*']}
          scalesPageToFit={true}
          scrollEnabled={true}
          onLoadEnd={() => setLoading(false)}
        />
      ) : null}

      {/* 로딩 인디케이터 */}
      {loading && (
        <View style={pdfStyles.loadingOverlay}>
          <ActivityIndicator size="large" color="#ef4444" />
          <Text style={pdfStyles.loadingText}>PDF 문서 불러오는 중…</Text>
        </View>
      )}

      {/* 에러 오버레이 */}
      {Boolean(errorMsg) && !loading && (
        <View style={pdfStyles.errorOverlay}>
          <Ionicons name="alert-circle-outline" size={44} color="#ef4444" />
          <Text style={pdfStyles.errorTitle}>PDF를 열 수 없습니다</Text>
          <Text style={pdfStyles.errorDesc}>{errorMsg}</Text>
        </View>
      )}

      {/* 하단 툴바: 공유 / 인쇄 */}
      <View style={[pdfStyles.bottomToolbar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <View style={pdfStyles.bottomInfoWrap}>
          <Ionicons name="document-text" size={14} color="#ef4444" />
          <Text style={[pdfStyles.bottomInfoText, { color: colors.textSecondary }]} numberOfLines={1}>
            {file.fileName}
          </Text>
        </View>

        <View style={pdfStyles.bottomActionRow}>
          {PrintModule?.printAsync && (
            <TouchableOpacity
              style={[pdfStyles.toolBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={handlePrint}
              activeOpacity={0.8}
            >
              <Ionicons name="print-outline" size={15} color={colors.textPrimary} />
              <Text style={[pdfStyles.toolBtnText, { color: colors.textPrimary }]}>인쇄</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[pdfStyles.toolBtn, pdfStyles.toolBtnPrimary]}
            onPress={handleShare}
            disabled={isSharing}
            activeOpacity={0.8}
          >
            {isSharing ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Ionicons name="share-outline" size={15} color="#ffffff" />
                <Text style={[pdfStyles.toolBtnText, { color: '#ffffff', fontWeight: '700' }]}>
                  공유 / 저장
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

// ─────────────────────────────────────────
// 2. TXT 텍스트 뷰어 컴포넌트 (서식 없는 미리보기)
// ─────────────────────────────────────────
const TxtViewer: React.FC<{ file: ExportedFileItem }> = ({ file }) => {
  const { colors } = useTheme();
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [fontSize, setFontSize] = useState<number>(14);
  const [isMonospace, setIsMonospace] = useState<boolean>(false);

  // 파일 로드
  useEffect(() => {
    let cancelled = false;

    async function loadText() {
      setLoading(true);
      try {
        let text = '';
        if (file.fileUri) {
          const info = await FileSystem.getInfoAsync(file.fileUri);
          if (info.exists) {
            text = await FileSystem.readAsStringAsync(file.fileUri, {
              encoding: FileSystem.EncodingType.UTF8,
            });
          } else if (file.content) {
            text = file.content;
          }
        } else if (file.content) {
          text = file.content;
        }

        if (!cancelled) {
          setContent(text || '(파일 내용이 비어있습니다)');
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          const fallback = file.content || '(파일을 불러올 수 없습니다)';
          setContent(fallback);
          setLoading(false);
        }
      }
    }

    loadText();
    return () => {
      cancelled = true;
    };
  }, [file.id, file.fileUri, file.content]);

  // 통계 계산: 줄 수, 글자 수, 단어 수
  const stats = useMemo(() => {
    const lines = content.length > 0 ? content.split('\n').length : 0;
    const chars = content.length;
    const words = content.trim().length > 0 ? content.trim().split(/\s+/).length : 0;
    return { lines, chars, words };
  }, [content]);

  // 전체 복사
  const handleCopyAll = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(content);
    Alert.alert('복사 완료', '전체 텍스트가 클립보드에 복사되었습니다.');
  }, [content]);

  // 공유
  const handleShare = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await shareExportedFile({ ...file, content });
  }, [file, content]);

  // 글자 크기
  const handleFontSmaller = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFontSize((prev) => Math.max(11, prev - 1));
  }, []);

  const handleFontBigger = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFontSize((prev) => Math.min(24, prev + 1));
  }, []);

  if (loading) {
    return (
      <View style={editorStyles.centered}>
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text style={editorStyles.loadingText}>텍스트 파일 불러오는 중…</Text>
      </View>
    );
  }

  return (
    <View style={[editorStyles.container, { backgroundColor: colors.background }]}>
      {/* 뷰어 상단 보조 툴바: 통계, 글자 크기, 글꼴, 복사, 공유 */}
      <View style={[editorStyles.toolbar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {/* 통계 배지 */}
        <View style={editorStyles.statsWrap}>
          <Text style={[editorStyles.statsText, { color: colors.textSecondary }]}>
            {stats.lines}줄 • {stats.words}단어 • {stats.chars.toLocaleString()}자
          </Text>
        </View>

        {/* 툴바 우측 액션: 글자 크기, 글꼴, 복사, 공유 */}
        <View style={editorStyles.toolbarActions}>
          {/* 글자 크기 조절기 */}
          <View style={[editorStyles.stepperWrap, { backgroundColor: colors.surfaceElevated }]}>
            <TouchableOpacity
              style={editorStyles.stepperBtn}
              onPress={handleFontSmaller}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={[editorStyles.stepperBtnText, { color: colors.textSecondary }]}>A-</Text>
            </TouchableOpacity>
            <Text style={[editorStyles.stepperValueText, { color: colors.textPrimary }]}>{fontSize}</Text>
            <TouchableOpacity
              style={editorStyles.stepperBtn}
              onPress={handleFontBigger}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={[editorStyles.stepperBtnText, { color: colors.textSecondary }]}>A+</Text>
            </TouchableOpacity>
          </View>

          {/* 폰트 토글 */}
          <TouchableOpacity
            style={[
              editorStyles.iconBtn,
              { backgroundColor: colors.surfaceElevated },
              isMonospace && editorStyles.iconBtnActive
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setIsMonospace((prev) => !prev);
            }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Ionicons
              name="code-slash"
              size={13}
              color={isMonospace ? '#3b82f6' : colors.textSecondary}
            />
          </TouchableOpacity>

          {/* 복사 */}
          <TouchableOpacity
            style={[editorStyles.iconBtn, { backgroundColor: colors.surfaceElevated }]}
            onPress={handleCopyAll}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
          </TouchableOpacity>

          {/* 공유 */}
          <TouchableOpacity
            style={[editorStyles.iconBtn, { backgroundColor: colors.surfaceElevated }]}
            onPress={handleShare}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Ionicons name="share-outline" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* 서식 없는 순수 텍스트 미리보기 스크롤 영역 */}
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 18, paddingBottom: 60 }}
        showsVerticalScrollIndicator={true}
      >
        <Text
          style={{
            color: colors.textPrimary,
            fontSize,
            lineHeight: Math.round(fontSize * 1.6),
            fontFamily: isMonospace
              ? Platform.select({ ios: 'Menlo', android: 'monospace' })
              : undefined,
          }}
          selectable={true}
        >
          {content}
        </Text>
      </ScrollView>
    </View>
  );
};

// ─────────────────────────────────────────
// 3. CSV / SRT / EPUB 뷰어
// ─────────────────────────────────────────
const GenericDataViewer: React.FC<{ file: ExportedFileItem }> = ({ file }) => {
  const { colors } = useTheme();
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        let text = '';
        if (file.fileUri) {
          const info = await FileSystem.getInfoAsync(file.fileUri);
          if (info.exists) {
            text = await FileSystem.readAsStringAsync(file.fileUri, {
              encoding: FileSystem.EncodingType.UTF8,
            });
          }
        }
        if (!text && file.content) {
          text = file.content;
        }
        if (!cancelled) {
          setContent(text || '(파일 내용이 비어있습니다)');
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setContent(file.content || '(파일을 불러올 수 없습니다)');
          setLoading(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [file.id, file.content, file.fileUri]);

  const handleCopy = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(content);
    Alert.alert('복사 완료', '클립보드에 복사되었습니다.');
  }, [content]);

  const handleShare = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await shareExportedFile(file);
  }, [file]);

  if (loading) {
    return (
      <View style={editorStyles.centered}>
        <ActivityIndicator size="large" color="#10b981" />
        <Text style={editorStyles.loadingText}>파일 불러오는 중…</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[editorStyles.toolbar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Text style={[editorStyles.statsText, { color: colors.textSecondary }]}>
          {content.split('\n').length}줄 • {content.length.toLocaleString()}자
        </Text>
        <View style={editorStyles.toolbarActions}>
          <TouchableOpacity style={[editorStyles.iconBtn, { backgroundColor: colors.surfaceElevated }]} onPress={handleCopy}>
            <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity style={[editorStyles.iconBtn, { backgroundColor: colors.surfaceElevated }]} onPress={handleShare}>
            <Ionicons name="share-outline" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      >
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: 13,
            lineHeight: 20,
            fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
          }}
          selectable={true}
        >
          {content}
        </Text>
      </ScrollView>
    </View>
  );
};

// ─────────────────────────────────────────
// 메인 모달
// ─────────────────────────────────────────
export const FileViewerModal: React.FC<FileViewerModalProps> = ({
  visible,
  file,
  onClose,
  onUpdateFile,
  onOpenReader,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  if (!file) return null;

  const formatInfo = getFormatInfo(file.format);
  const isPdf = file.format === 'pdf';
  const isTxt = file.format === 'txt';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* ── 최상단 헤더 ── */}
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          {/* 포맷 배지 */}
          <View style={[styles.formatBadge, { backgroundColor: formatInfo.color }]}>
            <Ionicons name={formatInfo.icon} size={13} color="#ffffff" />
            <Text style={styles.formatBadgeText}>{file.format.toUpperCase()}</Text>
          </View>

          {/* 파일 메타 정보 */}
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              {file.fileName}
            </Text>
            <Text style={[styles.headerMeta, { color: colors.textSecondary }]} numberOfLines={1}>
              {file.videoTitle} • {file.sentenceCount}문장 {file.fileSize ? `• ${file.fileSize}` : ''}
            </Text>
          </View>

          {/* 닫기 버튼 */}
          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)' }]}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* ── 문서 본문 ── */}
        <View style={styles.body}>
          {isPdf ? (
            <PdfViewer file={file} onFileUpdated={onUpdateFile} />
          ) : isTxt ? (
            <TxtViewer file={file} />
          ) : file.format === 'epub' ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
              <Ionicons name="book-outline" size={54} color="#f59e0b" />
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
                EPUB 전자책 파일
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 20 }}>
                EPUB 파일은 Apple Books, Google Play 북 등{'\n'}전자책 전용 앱으로 열람할 수 있습니다.
              </Text>
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: '#f59e0b',
                  paddingHorizontal: 20,
                  paddingVertical: 12,
                  borderRadius: 10,
                  marginTop: 8,
                }}
                onPress={() => {
                  shareExportedFile(file);
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="open-outline" size={17} color="#ffffff" />
                <Text style={{ color: '#ffffff', fontSize: 13.5, fontWeight: '700' }}>
                  공유 / 다른 앱으로 열기
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <GenericDataViewer file={file} />
          )}
        </View>
      </View>
    </Modal>
  );
};

// ─────────────────────────────────────────
// 모달 전체 레이아웃 스타일
// ─────────────────────────────────────────
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#09090b',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#121215',
    gap: 10,
  },
  formatBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  formatBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  headerCenter: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    color: '#f4f4f5',
    fontSize: 13.5,
    fontWeight: '700',
  },
  headerMeta: {
    color: '#a1a1aa',
    fontSize: 11,
    marginTop: 1.5,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
});

// ─────────────────────────────────────────
// PDF 뷰어 전용 스타일
// ─────────────────────────────────────────
const pdfStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#18181b',
  },
  webview: {
    flex: 1,
    backgroundColor: '#18181b',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#09090b',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 10,
  },
  loadingText: {
    color: '#a1a1aa',
    fontSize: 13,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#09090b',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
    zIndex: 10,
  },
  errorTitle: {
    color: '#ef4444',
    fontSize: 15,
    fontWeight: '700',
  },
  errorDesc: {
    color: '#a1a1aa',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  bottomToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#121215',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  bottomInfoWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 12,
  },
  bottomInfoText: {
    color: '#a1a1aa',
    fontSize: 12,
    flex: 1,
  },
  bottomActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: '#27272a',
    borderWidth: 1,
    borderColor: '#3f3f46',
  },
  toolBtnPrimary: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  toolBtnText: {
    color: '#d4d4d8',
    fontSize: 11.5,
    fontWeight: '600',
  },
});

// ─────────────────────────────────────────
// TXT 텍스트 뷰어 전용 스타일
// ─────────────────────────────────────────
const editorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#09090b',
  },
  loadingText: {
    color: '#71717a',
    fontSize: 13,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#16161a',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    gap: 8,
  },
  statsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  statsText: {
    color: '#71717a',
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#27272a',
    borderRadius: 6,
    paddingHorizontal: 3,
    paddingVertical: 2,
    gap: 4,
  },
  stepperBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  stepperBtnText: {
    color: '#a1a1aa',
    fontSize: 10.5,
    fontWeight: '700',
  },
  stepperValueText: {
    color: '#f4f4f5',
    fontSize: 10.5,
    fontWeight: '600',
    minWidth: 16,
    textAlign: 'center',
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#27272a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#3b82f6',
  },
});
