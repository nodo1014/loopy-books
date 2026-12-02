import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ChannelSettings } from '../../../db/storage';
import { TYPOGRAPHY } from '../../../theme/tokens';

interface ChannelPlaybackSettingsProps {
  channelCfg: ChannelSettings | null;
  onToggleContinuousPlay: (continuous: boolean) => void;
  onSetPlaybackRate?: (rate: number | null) => void;
}

export function ChannelPlaybackSettings({
  channelCfg,
  onToggleContinuousPlay,
}: ChannelPlaybackSettingsProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.chSettingsSection}>
      <Text
        style={[
          TYPOGRAPHY.caption,
          styles.chSettingsSectionLabel,
          { color: colors.textSecondary },
        ]}
      >
        재생 설정
      </Text>
      <View
        style={[
          styles.chSettingsGroup,
          {
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.chSettingsRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={[
                TYPOGRAPHY.subhead,
                { color: colors.textPrimary, fontWeight: '500' },
              ]}
            >
              연속 재생
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary },
              ]}
            >
              한 회차가 끝나면 다음 에피소드 자동 재생
            </Text>
          </View>
          <Switch
            value={channelCfg?.continuousPlay ?? true}
            onValueChange={onToggleContinuousPlay}
            trackColor={{
              false: colors.borderSubtle,
              true: colors.brandAccent,
            }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chSettingsSection: {
    gap: 8,
  },
  chSettingsSectionLabel: {
    paddingHorizontal: 4,
    fontWeight: '600',
  },
  chSettingsGroup: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  chSettingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});
