import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { TYPOGRAPHY } from '../../../theme/tokens';
import {
  HostFormat,
  PodcastChannel,
  VoiceGender,
} from '../../../types/podcast';

interface ChannelTagEditorProps {
  channel: PodcastChannel;
  onUpdateTag: (patch: {
    voiceGender?: VoiceGender | null;
    hostFormat?: HostFormat | null;
    mood?: string | null;
    isKids?: boolean;
    isLegend?: boolean;
    isEnded?: boolean;
  }) => void;
}

export function ChannelTagEditor({ channel, onUpdateTag }: ChannelTagEditorProps) {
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
        보이스 태그 (필터 분류용)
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
        <View style={styles.chSettingsRateBlock}>
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, fontWeight: '600' },
            ]}
          >
            성별 · 진행
          </Text>
          <View style={styles.chRateChips}>
            {(['여성', '남성'] as const).map((g) => {
              const active = channel.voiceGender === g;
              return (
                <Pressable
                  key={g}
                  onPress={() =>
                    onUpdateTag({
                      voiceGender: active ? null : g,
                    })
                  }
                  style={[
                    styles.chRateChip,
                    {
                      backgroundColor: active
                        ? colors.brandAccent
                        : colors.bgElevated,
                      borderColor: active
                        ? colors.brandAccent
                        : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: active ? '#FFFFFF' : colors.textPrimary,
                        fontWeight: active ? '700' : '500',
                      },
                    ]}
                  >
                    {g}
                  </Text>
                </Pressable>
              );
            })}
            {(['단독', '더블'] as const).map((h) => {
              const active = channel.hostFormat === h;
              return (
                <Pressable
                  key={h}
                  onPress={() =>
                    onUpdateTag({
                      hostFormat: active ? null : h,
                    })
                  }
                  style={[
                    styles.chRateChip,
                    {
                      backgroundColor: active
                        ? colors.brandAccent
                        : colors.bgElevated,
                      borderColor: active
                        ? colors.brandAccent
                        : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: active ? '#FFFFFF' : colors.textPrimary,
                        fontWeight: active ? '700' : '500',
                      },
                    ]}
                  >
                    {h === '단독' ? '단독 진행' : '더블·토크'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.chSettingsRateBlock,
            {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.borderSubtle,
            },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, fontWeight: '600' },
            ]}
          >
            특수 분류
          </Text>
          <View style={styles.chRateChips}>
            <Pressable
              onPress={() =>
                onUpdateTag({
                  isKids: !channel.isKids,
                })
              }
              style={[
                styles.chRateChip,
                {
                  backgroundColor: channel.isKids
                    ? colors.brandAccent
                    : colors.bgElevated,
                  borderColor: channel.isKids
                    ? colors.brandAccent
                    : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: channel.isKids ? '#FFFFFF' : colors.textPrimary,
                    fontWeight: channel.isKids ? '700' : '500',
                  },
                ]}
              >
                키즈
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onUpdateTag({
                  mood:
                    channel.mood === '오디오 극장'
                      ? null
                      : '오디오 극장',
                })
              }
              style={[
                styles.chRateChip,
                {
                  backgroundColor:
                    channel.mood === '오디오 극장'
                      ? colors.brandAccent
                      : colors.bgElevated,
                  borderColor:
                    channel.mood === '오디오 극장'
                      ? colors.brandAccent
                      : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color:
                      channel.mood === '오디오 극장'
                        ? '#FFFFFF'
                        : colors.textPrimary,
                    fontWeight:
                      channel.mood === '오디오 극장' ? '700' : '500',
                  },
                ]}
              >
                오디오 극장
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onUpdateTag({
                  isLegend: !channel.isLegend,
                })
              }
              style={[
                styles.chRateChip,
                {
                  backgroundColor: channel.isLegend
                    ? colors.brandAccent
                    : colors.bgElevated,
                  borderColor: channel.isLegend
                    ? colors.brandAccent
                    : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: channel.isLegend ? '#FFFFFF' : colors.textPrimary,
                    fontWeight: channel.isLegend ? '700' : '500',
                  },
                ]}
              >
                레전드
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onUpdateTag({
                  isEnded: !channel.isEnded,
                })
              }
              style={[
                styles.chRateChip,
                {
                  backgroundColor: channel.isEnded
                    ? colors.textPrimary
                    : colors.bgElevated,
                  borderColor: channel.isEnded
                    ? colors.textPrimary
                    : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: channel.isEnded
                      ? colors.bgElevated
                      : colors.textPrimary,
                    fontWeight: channel.isEnded ? '700' : '500',
                  },
                ]}
              >
                종영
              </Text>
            </Pressable>
          </View>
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
  chSettingsRateBlock: {
    padding: 14,
    gap: 10,
  },
  chRateChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chRateChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
