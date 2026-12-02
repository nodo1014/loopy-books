import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppSettings } from '../types';
import { SettingsContent } from './SettingsContent';
import { SettingsTab } from './settings';
import { useTheme } from '../theme';

interface Props {
  visible: boolean;
  settings: AppSettings;
  onClose: () => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onOpenPaywall?: () => void;
  onTriggerSync50Channels?: () => void;
  sleepTimerMinutes?: number | null;
  sleepTimerRemainingSeconds?: number | null;
  onSetSleepTimer?: (minutes: number | null) => void;
  initialTab?: SettingsTab;
}

export const SettingsModal: React.FC<Props> = React.memo(({
  visible,
  settings,
  onClose,
  onUpdateSettings,
  onOpenPaywall,
  onTriggerSync50Channels,
  sleepTimerMinutes,
  sleepTimerRemainingSeconds,
  onSetSleepTimer,
  initialTab,
}) => {
  const { colors, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View style={styles.backdropContainer}>
        {/* Backdrop Pressable */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onClose();
          }}
        />

        {/* iOS Page Sheet Style Modal Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? '#000000' : '#F2F2F7',
              borderColor: isDark ? 'rgba(84, 84, 88, 0.4)' : colors.border,
            },
            isLandscape && styles.cardLandscape,
          ]}
        >
          {/* Top iOS Sheet Drag Handle */}
          <View style={styles.handleWrap}>
            <View style={[styles.dragPill, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.25)' : colors.border }]} />
          </View>

          {/* iOS Sheet Header */}
          <View style={styles.header}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>설정</Text>
            <TouchableOpacity
              style={styles.doneBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 14, right: 14 }}
              accessibilityLabel="설정 완료"
            >
              <Text style={[styles.doneBtnText, { color: '#0A84FF' }]}>완료</Text>
            </TouchableOpacity>
          </View>

          {/* Shared Settings Content */}
          <View style={styles.contentWrap}>
            <SettingsContent
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onOpenPaywall={onOpenPaywall}
              onTriggerSync50Channels={() => {
                onClose();
                onTriggerSync50Channels?.();
              }}
              isInsideModal
              sleepTimerMinutes={sleepTimerMinutes}
              sleepTimerRemainingSeconds={sleepTimerRemainingSeconds}
              onSetSleepTimer={onSetSleepTimer}
              initialTab={initialTab}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  card: {
    width: '100%',
    height: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingTop: 8,
    paddingBottom: 0,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 24,
  },
  cardLandscape: {
    maxWidth: 680,
    height: '95%',
    alignSelf: 'center',
  },
  handleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 16,
    marginBottom: 4,
  },
  dragPill: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
    opacity: 0.6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    minHeight: 44,
  },
  modalTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  doneBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  doneBtnText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  contentWrap: {
    flex: 1,
  },
});

SettingsModal.displayName = 'SettingsModal';
