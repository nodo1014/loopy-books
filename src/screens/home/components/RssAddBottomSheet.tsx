import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet } from '../../../components/BottomSheet';
import { useTheme } from '../../../context/ThemeContext';
import { TYPOGRAPHY } from '../../../theme/tokens';

interface RssAddBottomSheetProps {
  visible: boolean;
  rssUrl: string;
  onChangeRssUrl: (url: string) => void;
  onSubmitRss: () => void;
  onClose: () => void;
}

export function RssAddBottomSheet({
  visible,
  rssUrl,
  onChangeRssUrl,
  onSubmitRss,
  onClose,
}: RssAddBottomSheetProps) {
  const { colors } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      title="RSS 주소 추가"
      onClose={onClose}
    >
      <View style={{ gap: 12 }}>
        <TextInput
          value={rssUrl}
          onChangeText={onChangeRssUrl}
          placeholder="RSS 주소 또는 애플 팟캐스트 링크 (podcasts.apple.com/...)"
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            TYPOGRAPHY.body,
            styles.searchInput,
            { backgroundColor: colors.bgGrouped, color: colors.textPrimary },
          ]}
        />
        <Pressable
          onPress={onSubmitRss}
          style={[styles.primaryBtn, { backgroundColor: colors.brandAccent }]}
        >
          <Text style={[TYPOGRAPHY.bodyMedium, { color: '#FFFFFF' }]}>
            추가
          </Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  searchInput: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
