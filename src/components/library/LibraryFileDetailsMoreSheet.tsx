import React from 'react';
import { Modal, TouchableOpacity, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportedFileItem } from '../../types';
import { useTheme } from '../../theme';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';

export interface LibraryFileDetailsMoreSheetProps {
  visible: boolean;
  file: ExportedFileItem;
  isDark: boolean;
  colors: ReturnType<typeof useTheme>['colors'];
  styles: LibraryFileDetailsStyles;
  isMedia: boolean;
  onClose: () => void;
  onParentClose: () => void;
  onPairSubtitle?: (file: ExportedFileItem) => void;
  onAddToPlaylist?: (file: ExportedFileItem) => void;
  onRename?: (file: ExportedFileItem) => void;
  onMove?: (file: ExportedFileItem) => void;
  onShare?: (file: ExportedFileItem) => void;
  onCopy?: (file: ExportedFileItem) => void;
  onDelete?: (file: ExportedFileItem) => void;
}

export const LibraryFileDetailsMoreSheet: React.FC<LibraryFileDetailsMoreSheetProps> = React.memo(({
  visible,
  file,
  isDark,
  colors,
  styles,
  isMedia,
  onClose,
  onParentClose,
  onPairSubtitle,
  onAddToPlaylist,
  onRename,
  onMove,
  onShare,
  onCopy,
  onDelete,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={styles.optionsModalOverlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <View style={styles.optionsSheet} onStartShouldSetResponder={() => true}>
          <View style={styles.optionsSheetHandle} />
          <Text style={styles.optionsSheetTitle} numberOfLines={1}>
            {file.fileName}
          </Text>

          <View style={styles.optionsActionList}>
            {isMedia && onPairSubtitle && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onParentClose();
                  onPairSubtitle(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="film-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>
                  {file.pairedSubtitleId ? '자막 변경 / 연결' : '자막 파일 연결 (SRT / SMI)'}
                </Text>
              </TouchableOpacity>
            )}

            {isMedia && onAddToPlaylist && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onParentClose();
                  onAddToPlaylist(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="list-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>플레이리스트에 담기</Text>
              </TouchableOpacity>
            )}

            {onRename && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onParentClose();
                  onRename(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="pencil-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>이름 변경</Text>
              </TouchableOpacity>
            )}

            {onMove && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onParentClose();
                  onMove(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="arrow-redo-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>다른 폴더로 이동</Text>
              </TouchableOpacity>
            )}

            {onShare && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onShare(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="share-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>외부 공유 / 내보내기</Text>
              </TouchableOpacity>
            )}

            {file.content && onCopy && (
              <TouchableOpacity
                style={styles.optionsActionRow}
                onPress={() => {
                  onClose();
                  onCopy(file);
                }}
              >
                <View style={styles.optionsActionIcon}>
                  <Ionicons name="copy-outline" size={17} color={colors.textSecondary} />
                </View>
                <Text style={styles.optionsActionText}>전체 자막 텍스트 복사</Text>
              </TouchableOpacity>
            )}

            {onDelete && (
              <TouchableOpacity
                style={[styles.optionsActionRow, { borderBottomWidth: 0 }]}
                onPress={() => {
                  onClose();
                  onParentClose();
                  onDelete(file);
                }}
              >
                <View style={[styles.optionsActionIcon, styles.optionsActionIconDanger]}>
                  <Ionicons name="trash-outline" size={17} color={isDark ? '#f87171' : '#dc2626'} />
                </View>
                <Text style={[styles.optionsActionText, { color: isDark ? '#f87171' : '#dc2626' }]}>
                  보관함에서 삭제
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.optionsCloseBtn}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={styles.optionsCloseBtnText}>취소</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
});

LibraryFileDetailsMoreSheet.displayName = 'LibraryFileDetailsMoreSheet';
