/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme, typography } from '../../theme';

interface FolderNameModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
  initialName?: string;
  isEditing?: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
}

export const FolderNameModal: React.FC<FolderNameModalProps> = ({
  visible,
  title,
  subtitle,
  placeholder,
  iconName,
  initialName = '',
  isEditing = false,
  onClose,
  onSubmit,
}) => {
  const { colors, isDark } = useTheme();
  const [name, setName] = useState(initialName);
  const inputRef = useRef<any>(null);

  useEffect(() => {
    if (visible) {
      setName(initialName || '');
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [visible, initialName]);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSubmit(trimmed);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View
          style={[
            styles.modalCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          {/* 아이콘 및 타이틀 */}
          <View style={styles.header}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: isDark ? '#2b2d31' : '#f0f1f4',
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
                },
              ]}
            >
              <Ionicons name={iconName || 'folder'} size={24} color={colors.textSecondary} />
            </View>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {title || (isEditing ? '폴더 이름 변경' : '새 폴더 생성')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {subtitle ||
                (isEditing
                  ? '변경할 폴더 이름을 입력해 주세요.'
                  : '파일들을 체계적으로 분류할 폴더 이름을 입력하세요.')}
            </Text>
          </View>

          {/* 입력 필드 */}
          <TextInput
            ref={inputRef}
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.inputBorder,
                color: colors.textPrimary,
              },
            ]}
            value={name}
            onChangeText={setName}
            placeholder={placeholder || '폴더 이름'}
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
            selectTextOnFocus
            autoCapitalize="none"
          />

          {/* 버튼 액션 바 */}
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[
                styles.cancelBtn,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
              }}
              activeOpacity={0.7}
            >
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                취소
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                {
                  backgroundColor: isDark ? '#35373c' : '#e4e5e9',
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
                },
                !name.trim() && styles.submitBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={!name.trim()}
              activeOpacity={0.8}
            >
              <Text style={[styles.submitBtnText, { color: isDark ? '#f4f4f5' : '#18181b' }]}>
                {isEditing ? '변경' : '생성'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  header: {
    alignItems: 'center',
    marginBottom: 18,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    ...typography.headlineBold,
    marginBottom: 4,
  },
  subtitle: {
    ...typography.footnote,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
  input: {
    ...typography.subheadline,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    ...typography.subheadlineSemibold,
  },
  submitBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.4,
  },
  submitBtnText: {
    ...typography.subheadlineSemibold,
  },
});
