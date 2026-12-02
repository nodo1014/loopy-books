import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Check,
  Download,
  Folder,
  FolderPlus,
  Pencil,
  X,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import type {
  ExportMode,
  ExportProgress,
  ExportResult,
} from '../services/downloadExportService';
import { FONTS, HIT_SLOP_44, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export type FolderManageModalState =
  | { mode: 'create' }
  | { mode: 'rename'; currentName: string }
  | { mode: 'move'; selectedCount: number; currentFolder?: string }
  | {
      mode: 'export';
      episodeCount: number;
      selectedQueueCount?: number;
      targetLabel?: string;
      folderName?: string;
    }
  | {
      mode: 'confirm';
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      destructive?: boolean;
      onConfirm: () => void | Promise<void>;
    };

export interface FolderManageModalProps {
  state: FolderManageModalState | null;
  folders: string[];
  onClose: () => void;
  onCreateFolder: (name: string) => void | Promise<void>;
  onRenameFolder: (oldName: string, newName: string) => void | Promise<void>;
  onMoveToFolder: (targetFolder: string) => void | Promise<void>;
  onStartExport: (
    mode: ExportMode,
    onProgress: (progress: ExportProgress) => void,
    signal?: AbortSignal
  ) => Promise<ExportResult>;
}

function getPlatformExportHint(): string {
  if (Platform.OS !== 'web') {
    return '모바일 안내: 기기 폴더를 1회 선택하면 선택한 폴더 안으로 일괄 저장됩니다.';
  }
  const hasDirectoryPicker =
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window &&
    typeof (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker === 'function';

  return hasDirectoryPicker
    ? 'Chrome / Edge 안내: 기기 폴더를 1회 선택하면 선택한 폴더 안으로 일괄 저장됩니다.'
    : 'Safari 등 기타 브라우저 안내: 폴더 직접 쓰기를 지원하지 않아 ZIP 파일 1개로 묶어 저장됩니다.';
}

function getExportMethodSummaryLabel(method: ExportResult['method']): string {
  if (method === 'directory-picker') return '선택한 폴더로 일괄 저장 완료';
  if (method === 'zip') return 'ZIP 파일 1개로 묶어 다운로드 시작됨';
  return '기기 폴더로 일괄 내보내기 완료';
}

function getStateKey(state: FolderManageModalState): string {
  if (state.mode === 'rename') return `rename:${state.currentName}`;
  if (state.mode === 'move') return `move:${state.selectedCount}:${state.currentFolder ?? ''}`;
  if (state.mode === 'export') {
    return `export:${state.episodeCount}:${state.selectedQueueCount ?? 0}:${state.folderName ?? ''}`;
  }
  if (state.mode === 'confirm') return `confirm:${state.title}:${state.message}`;
  return 'create';
}

export function FolderManageModal(props: FolderManageModalProps) {
  if (!props.state) return null;
  return (
    <FolderManageModalContent
      key={getStateKey(props.state)}
      {...props}
      state={props.state}
    />
  );
}

function FolderManageModalContent({
  state,
  folders,
  onClose,
  onCreateFolder,
  onRenameFolder,
  onMoveToFolder,
  onStartExport,
}: Omit<FolderManageModalProps, 'state'> & {
  state: FolderManageModalState;
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [folderInput, setFolderInput] = useState(
    state.mode === 'rename' ? state.currentName : ''
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [exportMode, setExportMode] = useState<ExportMode>('copy');
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isCancelingExport, setIsCancelingExport] = useState(false);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
    };
  }, []);

  const exportHint = useMemo(() => getPlatformExportHint(), []);

  const isExporting = state.mode === 'export' && busy;
  const canDismissBackdrop = !busy;

  const handleRequestClose = () => {
    if (canDismissBackdrop) onClose();
  };

  const handleSubmitCreateOrRename = async () => {
    if (busy) return;
    const trimmed = folderInput.trim();
    if (!trimmed) {
      setErrorText('폴더 이름을 입력해주세요.');
      return;
    }

    if (state.mode === 'create') {
      if (folders.includes(trimmed)) {
        setErrorText('이미 같은 이름의 폴더가 있습니다.');
        return;
      }
      setBusy(true);
      setErrorText(null);
      try {
        await onCreateFolder(trimmed);
        onClose();
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : '폴더를 생성하지 못했습니다.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (state.mode === 'rename') {
      if (trimmed === state.currentName) {
        onClose();
        return;
      }
      if (folders.includes(trimmed)) {
        setErrorText('이미 같은 이름의 폴더가 있습니다.');
        return;
      }
      setBusy(true);
      setErrorText(null);
      try {
        await onRenameFolder(state.currentName, trimmed);
        onClose();
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : '폴더 이름을 변경하지 못했습니다.');
      } finally {
        setBusy(false);
      }
    }
  };

  const handleMoveToTarget = async (targetName: string) => {
    if (busy) return;
    const trimmed = targetName.trim();
    if (!trimmed) {
      setErrorText('이동할 폴더 이름을 입력해주세요.');
      return;
    }
    setBusy(true);
    setErrorText(null);
    try {
      await onMoveToFolder(trimmed);
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '폴더 이동에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunExport = async () => {
    if (busy || state.mode !== 'export') return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsCancelingExport(false);
    setBusy(true);
    setExportError(null);
    setExportResult(null);
    setExportProgress({ completed: 0, total: state.episodeCount, currentTitle: '' });
    try {
      const result = await onStartExport(
        exportMode,
        setExportProgress,
        controller.signal
      );
      setExportResult(result);
    } catch (err) {
      if (controller.signal.aborted) {
        setExportResult({
          exportedCount: 0,
          failedCount: 0,
          method: Platform.OS === 'web' ? 'directory-picker' : 'native-saf',
          canceled: true,
        });
      } else {
        setExportError(err instanceof Error ? err.message : '내보내기 중 오류가 발생했습니다.');
      }
    } finally {
      exportAbortRef.current = null;
      setIsCancelingExport(false);
      setBusy(false);
    }
  };

  const handleCancelExport = () => {
    if (!exportAbortRef.current) return;
    setIsCancelingExport(true);
    exportAbortRef.current.abort();
  };

  const handleConfirm = async () => {
    if (busy || state.mode !== 'confirm') return;
    setBusy(true);
    setErrorText(null);
    try {
      await state.onConfirm();
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '작업을 처리하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const progressRatio =
    exportProgress && exportProgress.total > 0
      ? Math.min(1, Math.max(0, exportProgress.completed / exportProgress.total))
      : 0;

  const modalTitle =
    state.mode === 'create'
      ? '새 폴더 만들기'
      : state.mode === 'rename'
        ? '폴더 이름 변경'
        : state.mode === 'move'
          ? '폴더 이동'
          : state.mode === 'export'
            ? '기기 폴더로 내보내기'
            : state.title;

  return (
    <Modal visible={Boolean(state)} transparent animationType="fade" onRequestClose={handleRequestClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlayRoot}>
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleRequestClose}
            accessibilityRole="button"
            accessibilityLabel="모달 닫기"
          />
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgElevated,
                borderColor: colors.borderSubtle,
                marginBottom: Math.max(12, insets.bottom),
              },
            ]}
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTitleWrap}>
                {state.mode === 'create' ? (
                  <FolderPlus size={20} color={colors.brandAccent} />
                ) : state.mode === 'rename' ? (
                  <Pencil size={18} color={colors.brandAccent} />
                ) : state.mode === 'move' ? (
                  <Folder size={20} color={colors.brandAccent} />
                ) : state.mode === 'export' ? (
                  <Download size={20} color={colors.brandAccent} />
                ) : (
                  <AlertTriangle size={20} color={state.destructive ? '#EF4444' : colors.brandAccent} />
                )}
                <Text style={[TYPOGRAPHY.headline, styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {modalTitle}
                </Text>
              </View>

              {canDismissBackdrop ? (
                <Pressable onPress={onClose} hitSlop={HIT_SLOP_44} style={styles.closeBtn} accessibilityLabel="닫기">
                  <X size={18} color={colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            {/* CREATE / RENAME */}
            {state.mode === 'create' || state.mode === 'rename' ? (
              <View style={styles.section}>
                <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                  {state.mode === 'create'
                    ? '에피소드를 분류할 새 폴더 이름을 입력하세요.'
                    : `"${state.currentName}" 폴더의 새 이름을 입력하세요.`}
                </Text>
                <TextInput
                  value={folderInput}
                  onChangeText={(text) => {
                    setFolderInput(text);
                    if (errorText) setErrorText(null);
                  }}
                  placeholder="예: 영어 쉐도잉, 출퇴근"
                  placeholderTextColor={colors.textSecondary}
                  autoFocus
                  selectTextOnFocus={state.mode === 'rename'}
                  maxLength={60}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleSubmitCreateOrRename()}
                  editable={!busy}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgGrouped,
                      borderColor: errorText ? '#EF4444' : colors.borderSubtle,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
                <View style={styles.buttonRow}>
                  <Pressable onPress={onClose} disabled={busy} style={[styles.secondaryBtn, { backgroundColor: colors.bgGrouped }]}>
                    <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>취소</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleSubmitCreateOrRename()}
                    disabled={busy}
                    style={[styles.primaryBtn, { backgroundColor: colors.brandAccent }, busy && { opacity: 0.7 }]}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>{state.mode === 'create' ? '만들기' : '변경'}</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* MOVE */}
            {state.mode === 'move' ? (
              <View style={styles.section}>
                <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                  선택한 {state.selectedCount}개 에피소드를 이동할 폴더를 선택하세요.
                </Text>
                <ScrollView
                  style={[styles.folderList, { borderColor: colors.borderSubtle, backgroundColor: colors.bgGrouped }]}
                  keyboardShouldPersistTaps="handled"
                >
                  {folders.length === 0 ? (
                    <View style={styles.emptyFolderList}>
                      <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                        기존 폴더가 없습니다. 아래에서 새 폴더를 만드세요.
                      </Text>
                    </View>
                  ) : (
                    folders.map((folderName, idx) => {
                      const isCurrent = state.currentFolder === folderName;
                      return (
                        <Pressable
                          key={folderName}
                          disabled={busy || isCurrent}
                          onPress={() => void handleMoveToTarget(folderName)}
                          style={({ pressed }) => [
                            styles.folderRow,
                            idx < folders.length - 1 && {
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: colors.borderSubtle,
                            },
                            pressed && !isCurrent && { backgroundColor: isDark ? '#2E2E35' : '#E5E7EB' },
                            isCurrent && { opacity: 0.55 },
                          ]}
                        >
                          <Folder size={17} color={colors.brandAccent} />
                          <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                            {folderName}
                          </Text>
                          {isCurrent ? (
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>현재 폴더</Text>
                          ) : null}
                        </Pressable>
                      );
                    })
                  )}
                </ScrollView>

                <View style={styles.quickCreateBox}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
                    새 폴더 만들고 바로 이동
                  </Text>
                  <View style={styles.quickCreateRow}>
                    <TextInput
                      value={folderInput}
                      onChangeText={(text) => {
                        setFolderInput(text);
                        if (errorText) setErrorText(null);
                      }}
                      placeholder="새 폴더 이름"
                      placeholderTextColor={colors.textSecondary}
                      maxLength={60}
                      returnKeyType="done"
                      onSubmitEditing={() => void handleMoveToTarget(folderInput)}
                      editable={!busy}
                      style={[
                        styles.input,
                        styles.quickCreateInput,
                        {
                          backgroundColor: colors.bgGrouped,
                          borderColor: errorText ? '#EF4444' : colors.borderSubtle,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => void handleMoveToTarget(folderInput)}
                      disabled={busy || !folderInput.trim()}
                      style={[
                        styles.quickMoveBtn,
                        { backgroundColor: colors.brandAccent },
                        (busy || !folderInput.trim()) && { opacity: 0.5 },
                      ]}
                    >
                      {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.quickMoveBtnText}>이동</Text>}
                    </Pressable>
                  </View>
                </View>

                {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

                <Pressable
                  onPress={onClose}
                  disabled={busy}
                  style={[styles.secondaryBtn, styles.fullWidthBtn, { backgroundColor: colors.bgGrouped }]}
                >
                  <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>취소</Text>
                </Pressable>
              </View>
            ) : null}

            {/* EXPORT */}
            {state.mode === 'export' ? (
              <View style={styles.section}>
                <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
                  {state.targetLabel ? `${state.targetLabel} · ` : ''}
                  {state.episodeCount}개 에피소드
                </Text>

                {!isExporting && !exportResult && !exportError ? (
                  <>
                    {(state.selectedQueueCount ?? 0) > 0 ? (
                      <View style={[styles.hintBox, { backgroundColor: isDark ? '#2A2212' : '#FFFBEB', borderColor: isDark ? '#92400E' : '#FCD34D' }]}>
                        <Text style={[TYPOGRAPHY.footnote, { color: isDark ? '#FCD34D' : '#92400E' }]}>
                          다운로드 중/대기 중인 {state.selectedQueueCount}개 항목은 제외되며, 다운로드 완료된 에피소드({state.episodeCount}개)만 내보냅니다.
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.modeOptions}>
                      {(
                        [
                          {
                            key: 'copy' as const,
                            title: '복사 (앱에도 보관)',
                            desc: '기기 폴더로 내보낸 뒤에도 앱 오프라인 보관함에 파일을 유지합니다.',
                          },
                          {
                            key: 'move' as const,
                            title: '이동 (내보낸 후 앱 보관함에서 삭제)',
                            desc: '기기 폴더에 저장한 뒤 앱 내 저장 파일을 삭제해 공간을 절약합니다.',
                          },
                        ] as const
                      ).map((opt) => (
                        <Pressable
                          key={opt.key}
                          onPress={() => setExportMode(opt.key)}
                          style={[
                            styles.modeCard,
                            {
                              backgroundColor: colors.bgGrouped,
                              borderColor: exportMode === opt.key ? colors.brandAccent : colors.borderSubtle,
                            },
                          ]}
                        >
                          <View style={styles.modeCardHeader}>
                            <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '700' }]}>
                              {opt.title}
                            </Text>
                            {exportMode === opt.key ? <Check size={17} color={colors.brandAccent} /> : null}
                          </View>
                          <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>{opt.desc}</Text>
                        </Pressable>
                      ))}
                    </View>

                    <View
                      style={[
                        styles.hintBox,
                        { backgroundColor: isDark ? '#1E293B' : '#F3F4F6', borderColor: colors.borderSubtle },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>{exportHint}</Text>
                    </View>

                    <View style={styles.buttonRow}>
                      <Pressable onPress={onClose} style={[styles.secondaryBtn, { backgroundColor: colors.bgGrouped }]}>
                        <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>취소</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleRunExport()}
                        disabled={state.episodeCount === 0}
                        style={[
                          styles.primaryBtn,
                          { backgroundColor: colors.brandAccent },
                          state.episodeCount === 0 && { opacity: 0.5 },
                        ]}
                      >
                        <Text style={styles.primaryBtnText}>
                          {exportMode === 'move' ? '이동 시작' : '내보내기 시작'}
                        </Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}

                {isExporting ? (
                  <View style={styles.progressBox}>
                    <View style={styles.progressHeader}>
                      <ActivityIndicator size="small" color={colors.brandAccent} />
                      <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                        내보내는 중... ({exportProgress?.completed ?? 0} / {exportProgress?.total ?? state.episodeCount})
                      </Text>
                    </View>
                    <View style={[styles.progressTrack, { backgroundColor: colors.bgGrouped }]}>
                      <View
                        style={[
                          styles.progressFill,
                          { backgroundColor: colors.brandAccent, width: `${Math.round(progressRatio * 100)}%` },
                        ]}
                      />
                    </View>
                    {exportProgress?.currentTitle ? (
                      <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]} numberOfLines={2}>
                        {exportProgress.currentTitle}
                      </Text>
                    ) : null}
                    <View style={styles.buttonRow}>
                      <Pressable
                        onPress={handleCancelExport}
                        disabled={isCancelingExport}
                        style={[
                          styles.secondaryBtn,
                          { backgroundColor: colors.bgGrouped },
                          isCancelingExport && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.subhead, { color: '#EF4444', fontWeight: '600' }]}>
                          {isCancelingExport ? '취소 중...' : '내보내기 취소'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {!isExporting && exportResult ? (
                  <View style={styles.resultBox}>
                    <View style={[styles.hintBox, { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle }]}>
                      {exportResult.canceled ? (
                        <View style={{ gap: 4 }}>
                          <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>
                            {exportResult.exportedCount > 0
                              ? '내보내기가 중간에 취소되었습니다.'
                              : '폴더 선택 또는 작업이 취소되어 내보내기가 중단되었습니다.'}
                          </Text>
                          {exportResult.exportedCount > 0 ? (
                            <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                              취소 전까지 {exportResult.exportedCount}개 에피소드가 내보내졌으며, 작업 취소로 인해 앱 보관함의 원본 파일은 삭제하지 않고 유지했습니다.
                            </Text>
                          ) : null}
                        </View>
                      ) : (
                        <View style={{ gap: 4 }}>
                          <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '700' }]}>
                            {getExportMethodSummaryLabel(exportResult.method)}
                          </Text>
                          <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                            성공 {exportResult.exportedCount}개
                            {exportResult.failedCount > 0 ? ` · 실패 ${exportResult.failedCount}개` : ''}
                          </Text>
                          {exportMode === 'move' && exportResult.exportedCount > 0 ? (
                            exportResult.method === 'zip' ? (
                              <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                                ZIP 다운로드는 브라우저에서 비동기 저장되므로 안전을 위해 앱 내 로컬 파일은 삭제하지 않고 유지했습니다.
                              </Text>
                            ) : (
                              <Text style={[TYPOGRAPHY.footnote, { color: colors.accentSuccess }]}>
                                내보낸 {exportResult.exportedCount}개 에피소드를 앱 보관함에서 삭제했습니다.
                              </Text>
                            )
                          ) : null}
                        </View>
                      )}
                    </View>

                    <View style={styles.buttonRow}>
                      {exportResult.canceled ? (
                        <Pressable onPress={() => setExportResult(null)} style={[styles.secondaryBtn, { backgroundColor: colors.bgGrouped }]}>
                          <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>다시 선택</Text>
                        </Pressable>
                      ) : null}
                      <Pressable onPress={onClose} style={[styles.primaryBtn, { backgroundColor: colors.brandAccent }]}>
                        <Text style={styles.primaryBtnText}>확인</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {!isExporting && exportError ? (
                  <View style={styles.resultBox}>
                    <View
                      style={[
                        styles.hintBox,
                        { backgroundColor: isDark ? '#3B1818' : '#FEF2F2', borderColor: '#EF4444' },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.footnote, { color: '#EF4444' }]}>{exportError}</Text>
                    </View>
                    <View style={styles.buttonRow}>
                      <Pressable onPress={onClose} style={[styles.secondaryBtn, { backgroundColor: colors.bgGrouped }]}>
                        <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>닫기</Text>
                      </Pressable>
                      <Pressable onPress={() => void handleRunExport()} style={[styles.primaryBtn, { backgroundColor: colors.brandAccent }]}>
                        <Text style={styles.primaryBtnText}>다시 시도</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* CONFIRM */}
            {state.mode === 'confirm' ? (
              <View style={styles.section}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, lineHeight: 22 }]}>
                  {state.message}
                </Text>
                {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
                <View style={styles.buttonRow}>
                  <Pressable onPress={onClose} disabled={busy} style={[styles.secondaryBtn, { backgroundColor: colors.bgGrouped }]}>
                    <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {state.cancelLabel ?? '취소'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleConfirm()}
                    disabled={busy}
                    style={[
                      styles.primaryBtn,
                      { backgroundColor: state.destructive ? '#EF4444' : colors.brandAccent },
                      busy && { opacity: 0.7 },
                    ]}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>{state.confirmLabel ?? '확인'}</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.screenPadding },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '85%',
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 },
  headerTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  headerTitle: { fontWeight: '700', flex: 1 },
  closeBtn: { padding: 4 },
  section: { gap: 12 },
  input: { borderWidth: 1, borderRadius: RADIUS.md, paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 11 : 9, fontSize: 15, fontFamily: FONTS.regular },
  errorText: { color: '#EF4444', fontSize: 13, fontFamily: FONTS.medium },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: { flex: 1, height: 44, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryBtn: { flex: 1, height: 44, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', fontFamily: FONTS.bold },
  fullWidthBtn: { flex: undefined, width: '100%' },
  folderList: { maxHeight: 220, borderRadius: RADIUS.md, borderWidth: StyleSheet.hairlineWidth },
  emptyFolderList: { padding: 16, alignItems: 'center' },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 12 },
  quickCreateBox: { marginTop: 2 },
  quickCreateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickCreateInput: { flex: 1 },
  quickMoveBtn: { height: 42, paddingHorizontal: 16, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center' },
  quickMoveBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', fontFamily: FONTS.bold },
  modeOptions: { gap: 8 },
  modeCard: { borderWidth: 1.5, borderRadius: RADIUS.md, padding: 12, gap: 4 },
  modeCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  hintBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADIUS.md, padding: 12 },
  progressBox: { gap: 10, paddingVertical: 4 },
  progressHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { height: 8, borderRadius: RADIUS.full, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: RADIUS.full },
  resultBox: { gap: 12 },
});
