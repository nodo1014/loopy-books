import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportedFileItem } from '../../types';
import { useTheme } from '../../theme';
import { formatDateFull, getFormatMeta } from '../libraryUtils';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';

export interface LibraryFileSpecsSectionProps {
  styles: LibraryFileDetailsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
  file: ExportedFileItem;
  meta: ReturnType<typeof getFormatMeta>;
  fileSizeText: string;
  fileDurationText: string | null;
}

export const LibraryFileSpecsSection: React.FC<LibraryFileSpecsSectionProps> = React.memo(({
  styles,
  colors,
  file,
  meta,
  fileSizeText,
  fileDurationText,
}) => {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="information-circle-outline" size={17} color={colors.textPrimary} />
        <Text style={styles.sectionHeaderTitle}>파일 기본 정보</Text>
      </View>

      <View style={styles.specsList}>
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>파일 종류</Text>
          <Text style={styles.specValue}>{meta.fullName}</Text>
        </View>
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>파일 크기</Text>
          <Text style={styles.specValue}>{fileSizeText}</Text>
        </View>
        {fileDurationText && (
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>총 재생 시간</Text>
            <Text style={styles.specValue}>{fileDurationText}</Text>
          </View>
        )}
        {file.sentenceCount ? (
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>포함 문장</Text>
            <Text style={styles.specValue}>{file.sentenceCount}개 문장</Text>
          </View>
        ) : null}
        <View style={styles.specRow}>
          <Text style={styles.specLabel}>저장 위치</Text>
          <Text style={styles.specValue}>내 iPhone (앱 로컬 스토리지)</Text>
        </View>
        <View style={[styles.specRow, { borderBottomWidth: 0 }]}>
          <Text style={styles.specLabel}>추가 일시</Text>
          <Text style={styles.specValue}>{formatDateFull(file.createdAt)}</Text>
        </View>
      </View>
    </View>
  );
});

LibraryFileSpecsSection.displayName = 'LibraryFileSpecsSection';
