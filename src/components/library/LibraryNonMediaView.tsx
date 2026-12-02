import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportedFileItem } from '../../types';
import { useTheme } from '../../theme';
import { getFormatMeta } from '../libraryUtils';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';
import { LibraryFileSpecsSection } from './LibraryFileSpecsSection';

export interface LibraryNonMediaViewProps {
  styles: LibraryFileDetailsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
  isDark: boolean;
  file: ExportedFileItem;
  meta: ReturnType<typeof getFormatMeta>;
  fileSizeText: string;
  fileDurationText: string | null;
  copiedId?: string | null;
  onClose: () => void;
  onOpen?: (file: ExportedFileItem) => void;
  onShare?: (file: ExportedFileItem) => void;
  onCopy?: (file: ExportedFileItem) => void;
  onMove?: (file: ExportedFileItem) => void;
  onDelete?: (file: ExportedFileItem) => void;
}

export const LibraryNonMediaView: React.FC<LibraryNonMediaViewProps> = React.memo(({
  styles,
  colors,
  isDark,
  file,
  meta,
  fileSizeText,
  fileDurationText,
  copiedId,
  onClose,
  onOpen,
  onShare,
  onCopy,
  onMove,
  onDelete,
}) => {
  return (
    <ScrollView
      style={styles.scrollContainer}
      contentContainerStyle={styles.scrollContentContainer}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.nonMediaCard}>
        <View
          style={[
            styles.nonMediaIconBox,
            { backgroundColor: meta.bg, borderColor: meta.border },
          ]}
        >
          <Ionicons name={meta.iconName} size={40} color={meta.color} />
        </View>
        <Text style={styles.nonMediaFileName}>{file.fileName}</Text>
        <Text style={styles.nonMediaMetaSub}>
          {meta.fullName} · {fileSizeText}
          {file.sentenceCount ? ` · ${file.sentenceCount}개 문장` : ''}
        </Text>

        {/* 메인 뷰어 열기 액션 */}
        {onOpen && (
          <TouchableOpacity
            style={[styles.nonMediaPrimaryBtn, { backgroundColor: meta.badgeBg }]}
            onPress={() => {
              onClose();
              onOpen(file);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={
                file.format === 'epub'
                  ? 'open-outline'
                  : file.format === 'srt' || file.format === 'smi'
                  ? 'book-outline'
                  : 'eye-outline'
              }
              size={18}
              color="#ffffff"
            />
            <Text style={styles.nonMediaPrimaryBtnText}>
              {file.format === 'epub'
                ? '다른 앱으로 열기 / 공유'
                : file.format === 'srt' || file.format === 'smi'
                ? '대본보기로 열기'
                : `${file.format.toUpperCase()} 뷰어로 열기`}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <LibraryFileSpecsSection
        styles={styles}
        colors={colors}
        file={file}
        meta={meta}
        fileSizeText={fileSizeText}
        fileDurationText={fileDurationText}
      />

      {/* 비미디어 파일 추가 작업 버튼 그룹 */}
      <View style={styles.nonMediaActionGroup}>
        {onShare && (
          <TouchableOpacity
            style={styles.sheetActionBtnSecondary}
            onPress={() => onShare(file)}
            activeOpacity={0.8}
          >
            <Ionicons name="share-outline" size={17} color={colors.textPrimary} />
            <Text style={styles.sheetActionBtnSecondaryText}>외부 공유 / 내보내기</Text>
          </TouchableOpacity>
        )}

        {file.content && onCopy && (
          <TouchableOpacity
            style={styles.sheetActionBtnSecondary}
            onPress={() => onCopy(file)}
            activeOpacity={0.8}
          >
            <Ionicons name="copy-outline" size={17} color={colors.textPrimary} />
            <Text style={styles.sheetActionBtnSecondaryText}>
              {copiedId === file.id ? '클립보드에 복사됨!' : '전체 텍스트 복사'}
            </Text>
          </TouchableOpacity>
        )}

        {onMove && (
          <TouchableOpacity
            style={styles.sheetActionBtnSecondary}
            onPress={() => {
              onClose();
              onMove(file);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-redo-outline" size={17} color={colors.textSecondary} />
            <Text style={styles.sheetActionBtnSecondaryText}>다른 폴더로 이동</Text>
          </TouchableOpacity>
        )}

        {onDelete && (
          <TouchableOpacity
            style={[styles.sheetActionBtnSecondary, styles.sheetActionBtnDanger]}
            onPress={() => {
              onClose();
              onDelete(file);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="trash-outline" size={17} color={isDark ? '#f87171' : '#dc2626'} />
            <Text style={styles.sheetActionBtnDangerText}>보관함에서 삭제</Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
});

LibraryNonMediaView.displayName = 'LibraryNonMediaView';
