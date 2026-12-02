import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

export interface YouTubeLoginModalProps {
  visible: boolean;
  isLoggedIn: boolean;
  onClose: () => void;
  onLoginSuccess: () => void;
  onLogout: () => void;
}

export const YouTubeLoginModal: React.FC<YouTubeLoginModalProps> = ({
  visible,
  isLoggedIn,
  onClose,
  onLoginSuccess,
  onLogout
}) => {
  const handleOpenYouTubeInNewTab = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    if (typeof window !== 'undefined') {
      window.open('https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fm.youtube.com%2F', '_blank');
    }
  };

  const handleConfirmLogin = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    onLoginSuccess();
    onClose();
  };

  const handleLogoutPress = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    onLogout();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="logo-youtube" size={22} color="#ff0000" />
              <Text style={styles.title}>
                {isLoggedIn ? 'YouTube 계정 연동 관리' : 'YouTube 로그인'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={22} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {/* Body */}
          {isLoggedIn ? (
            <View style={styles.body}>
              <View style={styles.statusBadge}>
                <Ionicons name="checkmark-circle" size={18} color="#22c55e" />
                <Text style={styles.statusText}>YouTube 계정이 연동되어 있습니다</Text>
              </View>

              <View style={styles.infoBox}>
                <Text style={styles.infoTitle}>✨ 연동 혜택</Text>
                <Text style={styles.infoDesc}>• YouTube Premium 계정인 경우 프리미엄 혜택이 즉시 연동됩니다.</Text>
                <Text style={styles.infoDesc}>• 구독 채널 및 시청 기록이 연동됩니다.</Text>
              </View>

              <View style={styles.btnCol}>
                <TouchableOpacity style={styles.reopenBtn} onPress={handleOpenYouTubeInNewTab}>
                  <Ionicons name="open-outline" size={16} color="#ffffff" />
                  <Text style={styles.reopenBtnText}>새 탭에서 YouTube 열기</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogoutPress}>
                  <Ionicons name="log-out-outline" size={16} color="#ef4444" />
                  <Text style={styles.logoutBtnText}>로그아웃</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.body}>
              <Text style={styles.guideText}>
                YouTube(Google) 계정으로 로그인하면 <Text style={styles.boldWhite}>YouTube Premium 혜택</Text>과 <Text style={styles.boldWhite}>구독 채널 목록</Text>을 그대로 사용하실 수 있습니다.
              </Text>

              <View style={styles.webNoticeBox}>
                <Ionicons name="information-circle-outline" size={18} color="#3b82f6" />
                <Text style={styles.webNoticeText}>
                  웹 브라우저의 보안 정책상 새 탭에서 구글 로그인을 진행하신 후, 아래 [로그인 완료] 버튼을 눌러주세요.
                </Text>
              </View>

              <View style={styles.btnCol}>
                <TouchableOpacity style={styles.primaryLoginBtn} onPress={handleOpenYouTubeInNewTab}>
                  <Ionicons name="logo-youtube" size={18} color="#ffffff" />
                  <Text style={styles.primaryLoginBtnText}>YouTube 로그인 창 열기</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmLogin}>
                  <Ionicons name="checkmark" size={16} color="#22c55e" />
                  <Text style={styles.confirmBtnText}>로그인 완료 (연동 활성화)</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Footer */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>닫기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#16181d',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#1a1d24'
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff'
  },
  closeBtn: {
    padding: 4
  },
  body: {
    padding: 20,
    gap: 16
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.3)',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#22c55e'
  },
  infoBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 10,
    padding: 14,
    gap: 6
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#e5e7eb'
  },
  infoDesc: {
    fontSize: 12,
    color: '#9ca3af',
    lineHeight: 18
  },
  guideText: {
    fontSize: 13,
    color: '#9ca3af',
    lineHeight: 20
  },
  boldWhite: {
    color: '#ffffff',
    fontWeight: '700'
  },
  webNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    borderColor: 'rgba(59, 130, 246, 0.3)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12
  },
  webNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#93c5fd',
    lineHeight: 17
  },
  btnCol: {
    gap: 10,
    marginTop: 4
  },
  primaryLoginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#ff0000',
    paddingVertical: 12,
    borderRadius: 10
  },
  primaryLoginBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700'
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    borderColor: 'rgba(34, 197, 94, 0.4)',
    borderWidth: 1,
    paddingVertical: 11,
    borderRadius: 10
  },
  confirmBtnText: {
    color: '#22c55e',
    fontSize: 13,
    fontWeight: '700'
  },
  reopenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#262933',
    paddingVertical: 11,
    borderRadius: 10
  },
  reopenBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600'
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderWidth: 1,
    paddingVertical: 11,
    borderRadius: 10
  },
  logoutBtnText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '700'
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'flex-end',
    backgroundColor: '#16181d'
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12
  },
  cancelBtnText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600'
  }
});
