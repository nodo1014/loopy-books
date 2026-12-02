import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { styles, QUEUE_TOKENS } from './PlayerPlaylistQueueModal.styles';

interface EditBarProps {
  totalCount: number;
  onClearAll: () => void;
  tokens: typeof QUEUE_TOKENS;
  isAllSelected?: boolean;
  selectedCount?: number;
  onToggleSelectAll?: () => void;
  onDeleteSelected?: () => void;
}

export const PlayerPlaylistQueueEditBar: React.FC<EditBarProps> = React.memo(({
  totalCount,
  onClearAll,
  tokens,
}) => {
  return (
    <View style={[styles.selectionBar, { borderBottomColor: tokens.headerBorder }]}>
      <Text style={[styles.editBarInfoText, { color: tokens.textSecondary }]}>
        {`대기열 ${totalCount}곡`}
      </Text>

      <TouchableOpacity
        style={styles.clearAllBtn}
        onPress={onClearAll}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.6}
        accessibilityLabel="대기열 전체 삭제"
      >
        <Ionicons name="trash-outline" size={15} color={tokens.danger} style={{ marginRight: 4 }} />
        <Text style={[styles.clearAllText, { color: tokens.danger }]}>
          전체삭제
        </Text>
      </TouchableOpacity>
    </View>
  );
});

PlayerPlaylistQueueEditBar.displayName = 'PlayerPlaylistQueueEditBar';
