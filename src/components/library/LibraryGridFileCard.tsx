import React from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem } from '../../types';
import { useTheme } from '../../theme';
import { getFormatMeta, FlatFileNode, getFileDuration, getEffectiveFileThumbnail } from '../libraryUtils';
import { getStyles } from '../LibraryScreen.styles';
import { formatTimeAgo } from './libraryComponentHelpers';

export interface LibraryGridFileCardProps {
  node: FlatFileNode;
  isSelected: boolean;
  isSelectMode: boolean;
  videoThumbUri?: string;
  onToggleSelect: (id: string) => void;
  onPress: (file: ExportedFileItem) => void;
  onLongPress: (file: ExportedFileItem) => void;
}

export const LibraryGridFileCard: React.FC<LibraryGridFileCardProps> = React.memo(({
  node,
  isSelected,
  isSelectMode,
  videoThumbUri,
  onToggleSelect,
  onPress,
  onLongPress,
}) => {
  const file = node.file;
  const { colors, isDark } = useTheme();
  const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const meta = getFormatMeta(file.format);
  const isVideo = file.format === 'video' || file.mediaType === 'video';
  const isAudio = file.format === 'audio' || file.mediaType === 'audio';
  const durationText = getFileDuration(file);
  const [thumbError, setThumbError] = React.useState(false);

  React.useEffect(() => {
    setThumbError(false);
  }, [file.id, file.thumb, videoThumbUri]);

  const effectiveThumbUri = !thumbError ? getEffectiveFileThumbnail(file, videoThumbUri) : undefined;

  return (
    <TouchableOpacity
      style={[styles.gridFileCard, isSelected && styles.gridFileCardSelected]}
      onPress={() => {
        if (isSelectMode) {
          onToggleSelect(file.id);
        } else {
          onPress(file);
        }
      }}
      onLongPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onLongPress(file);
      }}
      activeOpacity={0.75}
    >
      <View style={styles.gridFileThumbWrap}>
        {effectiveThumbUri ? (
          <Image
            source={{ uri: effectiveThumbUri }}
            style={styles.gridFileThumb}
            resizeMode="cover"
            onError={() => setThumbError(true)}
          />
        ) : (
          <View style={[styles.gridFileThumbPlaceholder, { backgroundColor: isDark ? '#26282c' : '#f0f1f4' }]}>
            <Ionicons
              name={
                isAudio
                  ? 'musical-notes'
                  : file.format === 'srt' || file.format === 'smi'
                  ? 'chatbubble-ellipses'
                  : file.format === 'pdf'
                  ? 'document-text'
                  : file.format === 'csv'
                  ? 'grid'
                  : file.format === 'epub'
                  ? 'book'
                  : meta.iconName
              }
              size={28}
              color={meta.color || colors.textSecondary}
            />
          </View>
        )}

        {durationText ? (
          <View style={styles.gridFileDurationBadge}>
            <Text style={styles.gridFileDurationText}>{durationText}</Text>
          </View>
        ) : null}

        {!isVideo && (
          <View style={[styles.gridFileFormatBadge, { backgroundColor: meta.bg || 'rgba(0,0,0,0.5)' }]}>
            <Text style={[styles.gridFileFormatText, { color: meta.color || colors.textPrimary }]}>
              {meta.label}
            </Text>
          </View>
        )}

        {isSelectMode && (
          <View style={styles.gridFileCheckbox}>
            <Ionicons
              name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={isSelected ? colors.tabBarActive : '#ffffff'}
            />
          </View>
        )}
      </View>

      <View style={styles.gridFileInfo}>
        <Text style={styles.gridFileCardTitle} numberOfLines={2} ellipsizeMode="middle">
          {file.fileName}
        </Text>
        <View style={styles.gridFileMetaRow}>
          <Text style={styles.gridFileMetaText}>{file.fileSize || '크기 미상'}</Text>
          <Text style={styles.gridFileMetaDot}>•</Text>
          <Text style={styles.gridFileMetaText}>{formatTimeAgo(file.createdAt)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

LibraryGridFileCard.displayName = 'LibraryGridFileCard';
