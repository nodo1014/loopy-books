import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LocalPlaylist } from '../../types';
import { useTheme, typography } from '../../theme';

interface AddToPlaylistModalProps {
  visible: boolean;
  fileIds: string[];
  playlists: LocalPlaylist[];
  onClose: () => void;
  onAddToPlaylist: (playlistId: string, fileIds: string[]) => void;
  onCreatePlaylist: (name: string, fileIds: string[]) => Promise<LocalPlaylist | null>;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  visible,
  fileIds,
  playlists,
  onClose,
  onAddToPlaylist,
  onCreatePlaylist,
}) => {
  const { colors, isDark } = useTheme();
  const styles = getStyles(colors, isDark);

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const handleSelectPlaylist = (playlist: LocalPlaylist) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onAddToPlaylist(playlist.id, fileIds);
    onClose();
  };

  const handleCreateAndAdd = async () => {
    const trimmed = newPlaylistName.trim();
    if (!trimmed) {
      Alert.alert('알림', '플레이리스트 이름을 입력해주세요.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const created = await onCreatePlaylist(trimmed, fileIds);
    if (created) {
      setNewPlaylistName('');
      setIsCreatingNew(false);
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.container} onStartShouldSetResponder={() => true}>
          {/* 헤더 */}
          <View style={styles.header}>
            <View style={styles.titleWrap}>
              <Ionicons name="musical-notes" size={20} color={colors.textPrimary} style={{ marginRight: 8 }} />
              <Text style={styles.title}>플레이리스트에 추가</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            선택된 {fileIds.length}개 항목을 추가할 재생목록을 선택하세요.
          </Text>

          {/* 새 플레이리스트 만들기 인라인 입력창 */}
          {isCreatingNew ? (
            <View style={styles.createBox}>
              <TextInput
                style={styles.createInput}
                placeholder="플레이리스트 이름 입력"
                placeholderTextColor={colors.textMuted}
                value={newPlaylistName}
                onChangeText={setNewPlaylistName}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleCreateAndAdd}
              />
              <View style={styles.createActionsRow}>
                <TouchableOpacity
                  style={styles.cancelCreateBtn}
                  onPress={() => {
                    setIsCreatingNew(false);
                    setNewPlaylistName('');
                  }}
                >
                  <Text style={styles.cancelCreateText}>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmCreateBtn} onPress={handleCreateAndAdd}>
                  <Text style={styles.confirmCreateText}>생성 및 추가</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.newPlaylistBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setIsCreatingNew(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.newPlaylistIconBox}>
                <Ionicons name="add" size={18} color={colors.textSecondary} />
              </View>
              <Text style={styles.newPlaylistBtnText}>+ 새 플레이리스트 만들기</Text>
            </TouchableOpacity>
          )}

          {/* 기존 플레이리스트 목록 */}
          <ScrollView style={styles.listScroll} showsVerticalScrollIndicator={false}>
            {playlists.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>생성된 플레이리스트가 없습니다.</Text>
              </View>
            ) : (
              playlists.map((playlist) => {
                const isAlreadyIn = fileIds.every((id) => playlist.fileIds.includes(id));
                return (
                  <TouchableOpacity
                    key={playlist.id}
                    style={styles.playlistRow}
                    onPress={() => handleSelectPlaylist(playlist)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.playlistIconBox}>
                      <Ionicons name="list" size={18} color={colors.textSecondary} />
                    </View>
                    <View style={styles.playlistInfo}>
                      <Text style={styles.playlistName} numberOfLines={1}>
                        {playlist.name}
                      </Text>
                      <Text style={styles.playlistCount}>
                        {playlist.fileIds.length}개 항목
                        {isAlreadyIn ? ' • 이미 포함됨' : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const getStyles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 20,
    },
    container: {
      width: '100%',
      maxWidth: 380,
      maxHeight: '75%',
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 20,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.35,
      shadowRadius: 10,
      elevation: 8,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    titleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    title: {
      ...typography.headlineBold,
      color: colors.textPrimary,
    },
    closeBtn: {
      padding: 4,
    },
    subtitle: {
      ...typography.footnote,
      color: colors.textMuted,
      marginBottom: 16,
    },
    newPlaylistBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    newPlaylistIconBox: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: isDark ? '#2b2d31' : '#f0f1f4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    newPlaylistBtnText: {
      ...typography.subheadlineSemibold,
      color: colors.textPrimary,
    },
    createBox: {
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    createInput: {
      ...typography.subheadline,
      color: colors.textPrimary,
      paddingVertical: 8,
      paddingHorizontal: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      marginBottom: 10,
    },
    createActionsRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 8,
    },
    cancelCreateBtn: {
      paddingVertical: 7,
      paddingHorizontal: 13,
      borderRadius: 8,
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
    },
    cancelCreateText: {
      ...typography.footnoteSemibold,
      color: colors.textSecondary,
    },
    confirmCreateBtn: {
      backgroundColor: isDark ? '#35373c' : '#e4e5e9',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 8,
    },
    confirmCreateText: {
      ...typography.footnoteSemibold,
      color: isDark ? '#f4f4f5' : '#18181b',
    },
    listScroll: {
      maxHeight: 260,
    },
    emptyWrap: {
      paddingVertical: 24,
      alignItems: 'center',
    },
    emptyText: {
      ...typography.footnote,
      color: colors.textMuted,
    },
    playlistRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 11,
      paddingHorizontal: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    playlistIconBox: {
      width: 36,
      height: 36,
      borderRadius: 8,
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    playlistInfo: {
      flex: 1,
    },
    playlistName: {
      ...typography.subheadlineSemibold,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    playlistCount: {
      ...typography.caption1,
      color: colors.textMuted,
    },
  });
