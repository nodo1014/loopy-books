import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import {
  APP_CHANGELOG,
  APP_VERSION,
  APP_VERSION_DISPLAY,
  AppReleaseNote,
  compareVersions,
} from '../../constants/appVersion';
import { RemoteAppVersionInfo } from '../../services/remoteConfigService';

export interface VersionHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  remoteVersionInfo: RemoteAppVersionInfo | null;
  isCheckingUpdate: boolean;
  onCheckUpdate: () => void;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  visible,
  onClose,
  remoteVersionInfo,
  isCheckingUpdate,
  onCheckUpdate,
}) => {
  const { isDark } = useTheme();

  const hasUpdate = Boolean(
    remoteVersionInfo?.latestVersion &&
      compareVersions(remoteVersionInfo.latestVersion, APP_VERSION) > 0
  );

  const mergedNotes = useMemo<AppReleaseNote[]>(() => {
    const remoteNotes = remoteVersionInfo?.releaseNotes ?? [];
    if (remoteNotes.length === 0) return APP_CHANGELOG;

    const seen = new Set<string>();
    const combined: AppReleaseNote[] = [];
    for (const note of [...remoteNotes, ...APP_CHANGELOG]) {
      const key = note.version.replace(/^v/i, '').trim();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(note);
      }
    }
    return combined;
  }, [remoteVersionInfo]);

  const handleOpenStore = () => {
    if (remoteVersionInfo?.storeUrl) {
      Linking.openURL(remoteVersionInfo.storeUrl).catch(() => {});
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, isDark && styles.containerDark]}>
        {/* 헤더 */}
        <View style={[styles.header, isDark && styles.headerDark]}>
          <Text style={[styles.headerTitle, isDark && styles.textDark]}>업데이트 내역</Text>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name="close-circle"
              size={26}
              color={isDark ? 'rgba(235, 235, 245, 0.45)' : 'rgba(60, 60, 67, 0.45)'}
            />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* 현재 버전 & 업데이트 상태 카드 */}
          <View style={[styles.statusCard, isDark && styles.cardDark]}>
            <View style={styles.statusTopRow}>
              <View>
                <Text style={[styles.statusLabel, isDark && styles.subTextDark]}>현재 설치된 버전</Text>
                <Text style={[styles.statusVersion, isDark && styles.textDark]}>
                  {APP_VERSION_DISPLAY}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  hasUpdate ? styles.statusBadgeUpdate : styles.statusBadgeLatest,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    hasUpdate ? styles.statusBadgeTextUpdate : styles.statusBadgeTextLatest,
                  ]}
                >
                  {hasUpdate
                    ? `v${remoteVersionInfo?.latestVersion} 가능`
                    : '최신 버전'}
                </Text>
              </View>
            </View>

            <View style={styles.statusActionRow}>
              <TouchableOpacity
                style={[styles.checkBtn, isDark && styles.checkBtnDark]}
                onPress={onCheckUpdate}
                disabled={isCheckingUpdate}
                activeOpacity={0.75}
              >
                {isCheckingUpdate ? (
                  <ActivityIndicator size="small" color="#0A84FF" />
                ) : (
                  <>
                    <Ionicons name="refresh" size={15} color="#0A84FF" />
                    <Text style={styles.checkBtnText}>업데이트 확인</Text>
                  </>
                )}
              </TouchableOpacity>

              {hasUpdate && Boolean(remoteVersionInfo?.storeUrl) && (
                <TouchableOpacity
                  style={styles.storeBtn}
                  onPress={handleOpenStore}
                  activeOpacity={0.8}
                >
                  <Ionicons name="arrow-down-circle" size={15} color="#FFFFFF" />
                  <Text style={styles.storeBtnText}>업데이트하기</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 버전별 릴리즈 노트 */}
          {mergedNotes.map((note) => (
            <View key={note.version} style={[styles.noteCard, isDark && styles.cardDark]}>
              <View style={styles.noteHeader}>
                <View style={styles.noteVersionPill}>
                  <Text style={styles.noteVersionText}>
                    v{note.version.replace(/^v/i, '')}
                  </Text>
                </View>
                <Text style={[styles.noteDate, isDark && styles.subTextDark]}>{note.date}</Text>
              </View>

              <Text style={[styles.noteTitle, isDark && styles.textDark]}>{note.title}</Text>

              <View style={styles.noteItems}>
                {note.items.map((item, idx) => (
                  <View key={idx} style={styles.noteItemRow}>
                    <Text style={[styles.bullet, isDark && styles.subTextDark]}>•</Text>
                    <Text style={[styles.noteItemText, isDark && styles.noteItemTextDark]}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  containerDark: {
    backgroundColor: '#000000',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.18)',
    backgroundColor: '#FFFFFF',
  },
  headerDark: {
    backgroundColor: '#1C1C1E',
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#000000',
  },
  closeBtn: {
    padding: 2,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  statusCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    gap: 14,
  },
  cardDark: {
    backgroundColor: '#1C1C1E',
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(60, 60, 67, 0.6)',
    marginBottom: 2,
  },
  statusVersion: {
    fontSize: 20,
    fontWeight: '700',
    color: '#000000',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusBadgeLatest: {
    backgroundColor: 'rgba(52, 199, 89, 0.15)',
  },
  statusBadgeUpdate: {
    backgroundColor: 'rgba(10, 132, 255, 0.15)',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusBadgeTextLatest: {
    color: '#34C759',
  },
  statusBadgeTextUpdate: {
    color: '#0A84FF',
  },
  statusActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  checkBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(10, 132, 255, 0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  checkBtnDark: {
    backgroundColor: 'rgba(10, 132, 255, 0.16)',
  },
  checkBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0A84FF',
  },
  storeBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#0A84FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  storeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  noteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  noteVersionPill: {
    backgroundColor: 'rgba(175, 82, 222, 0.15)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  noteVersionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#AF52DE',
  },
  noteDate: {
    fontSize: 12,
    color: 'rgba(60, 60, 67, 0.55)',
  },
  noteTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  noteItems: {
    gap: 6,
  },
  noteItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  bullet: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(60, 60, 67, 0.6)',
  },
  noteItemText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(60, 60, 67, 0.85)',
  },
  noteItemTextDark: {
    color: 'rgba(235, 235, 245, 0.82)',
  },
  textDark: {
    color: '#FFFFFF',
  },
  subTextDark: {
    color: 'rgba(235, 235, 245, 0.55)',
  },
});
