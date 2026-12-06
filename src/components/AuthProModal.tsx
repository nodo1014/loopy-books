import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  BookOpen,
  Check,
  Cloud,
  Crown,
  Download,
  Languages,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import type { AuthResult, CloudUser } from '../services/accountSyncService';
import { WORKER_BASE_URL } from '../services/curatedService';
import { RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export type AuthProModalTab = 'pro' | 'auth';

export interface AuthProModalProps {
  visible: boolean;
  inline?: boolean;
  initialTab: AuthProModalTab;
  featureTitle?: string;
  featureDescription?: string;
  hasPendingUnlock?: boolean;
  isPro: boolean;
  user: CloudUser | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  onClose: () => void;
  onActivatePro: () => void;
  onDeactivatePro: () => void;
  onCompleteUnlock: () => void;
  onLogin: (email: string, password: string) => Promise<AuthResult>;
  onRegister: (email: string, password: string) => Promise<AuthResult>;
  onLogout: () => Promise<void>;
  onSyncAccount: () => Promise<boolean>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PRO_BENEFITS = [
  {
    key: 'batch-download',
    title: '일괄 다운로드 & 오프라인 폴더 이동',
    desc: '교재 트랙을 한 번에 저장하고 기기 폴더로 내보내 오프라인 학습',
    Icon: Download,
    colorKey: 'brandAccent' as const,
  },
  {
    key: 'language-mode',
    title: '집중모드 (파형 문장 분석 · 제스처)',
    desc: '반복 문장 음성 파형 분할, 다크 절전 제스처 모드, 0.7x 배속 및 구간 반복 쉐도잉 지원',
    Icon: Languages,
    colorKey: 'accentLoop' as const,
  },
  {
    key: 'ebook-reader',
    title: '이북 정독 리더',
    desc: '원어·번역 2중 자막, 이북 정독 뷰어, 글자 크기 조절 및 PDF 인쇄 지원',
    Icon: BookOpen,
    colorKey: 'accentBookmark' as const,
  },
  {
    key: 'cloud-sync',
    title: '클라우드 계정 & 학습 진도 동기화',
    desc: '팔로우 교재와 북마크, Pro 상태를 클라우드에 안전하게 저장',
    Icon: Cloud,
    colorKey: 'accentSuccess' as const,
  },
];

function StatusBanner({
  type,
  text,
}: {
  type: 'success' | 'error' | 'warning';
  text: string;
}) {
  const { colors } = useTheme();
  const accent =
    type === 'success'
      ? colors.accentSuccess
      : type === 'warning'
        ? colors.accentBookmark
        : '#EF4444';
  const Icon = type === 'success' ? Check : AlertCircle;
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: `${accent}18`, borderColor: `${accent}55` },
      ]}
    >
      <Icon size={16} color={accent} />
      <Text
        style={[
          TYPOGRAPHY.footnote,
          { color: type === 'error' ? '#EF4444' : colors.textPrimary, flex: 1 },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

interface EmailAuthFormProps {
  authLoading: boolean;
  onLogin: (email: string, password: string) => Promise<AuthResult>;
  onRegister: (email: string, password: string) => Promise<AuthResult>;
  onAuthSuccess?: (result: AuthResult) => void;
}

function EmailAuthForm({
  authLoading,
  onLogin,
  onRegister,
  onAuthSuccess,
}: EmailAuthFormProps) {
  const { colors } = useTheme();
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMsg('올바른 이메일 주소를 입력해주세요.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('비밀번호는 6자리 이상 입력해주세요.');
      return;
    }
    if (!WORKER_BASE_URL) {
      setErrorMsg(
        '서버 URL(EXPO_PUBLIC_WORKER_URL)이 설정되지 않아 클라우드 인증을 진행할 수 없습니다.'
      );
      return;
    }

    setErrorMsg(null);
    const result =
      authMode === 'login'
        ? await onLogin(trimmedEmail, password)
        : await onRegister(trimmedEmail, password);

    if (!result.success) {
      setErrorMsg(result.error || '요청 처리 중 오류가 발생했습니다.');
      return;
    }
    onAuthSuccess?.(result);
  };

  return (
    <View style={styles.sectionGap}>
      <View
        style={[
          styles.modeToggleWrap,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
      >
        {(['login', 'register'] as const).map((m) => {
          const active = authMode === m;
          return (
            <Pressable
              key={m}
              onPress={() => {
                setAuthMode(m);
                setErrorMsg(null);
              }}
              style={[styles.modeToggleBtn, active && { backgroundColor: colors.bgElevated }]}
            >
              <Text
                style={[
                  TYPOGRAPHY.subhead,
                  {
                    color: active ? colors.textPrimary : colors.textSecondary,
                    fontWeight: active ? '700' : '500',
                  },
                ]}
              >
                {m === 'login' ? '로그인' : '회원가입'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!WORKER_BASE_URL ? (
        <StatusBanner
          type="warning"
          text="클라우드 서버(EXPO_PUBLIC_WORKER_URL)가 설정되지 않았습니다. Pro 멤버십 탭에서 로컬 테스트 활성화를 바로 이용할 수 있습니다."
        />
      ) : null}

      <View
        style={[
          styles.inputRow,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
      >
        <Mail size={18} color={colors.textSecondary} />
        <TextInput
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (errorMsg) setErrorMsg(null);
          }}
          placeholder="이메일 주소 (예: user@example.com)"
          placeholderTextColor={colors.textSecondary}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          editable={!authLoading}
          style={[styles.textInput, { color: colors.textPrimary }]}
        />
      </View>

      <View
        style={[
          styles.inputRow,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
      >
        <Lock size={18} color={colors.textSecondary} />
        <TextInput
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (errorMsg) setErrorMsg(null);
          }}
          placeholder="비밀번호 (6자 이상)"
          placeholderTextColor={colors.textSecondary}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
          editable={!authLoading}
          style={[styles.textInput, { color: colors.textPrimary }]}
        />
      </View>

      {errorMsg ? <StatusBanner type="error" text={errorMsg} /> : null}

      <Pressable
        onPress={() => void handleSubmit()}
        disabled={authLoading}
        style={({ pressed }) => [
          styles.primaryBtn,
          {
            backgroundColor: colors.brandAccent,
            opacity: authLoading ? 0.65 : pressed ? 0.85 : 1,
          },
        ]}
      >
        {authLoading ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={[TYPOGRAPHY.headline, { color: '#FFFFFF' }]}>
            {authMode === 'login' ? '로그인' : '회원가입'}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

export function AuthProModal(props: AuthProModalProps) {
  if (!props.visible) return null;
  if (props.inline) {
    return <AuthProModalContent key={props.initialTab} {...props} />;
  }
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={props.onClose}
    >
      <AuthProModalContent key={props.initialTab} {...props} />
    </Modal>
  );
}

function AuthProModalContent({
  visible: _visible,
  inline = false,
  initialTab,
  featureTitle,
  featureDescription,
  hasPendingUnlock = false,
  isPro,
  user,
  isAuthenticated,
  authLoading,
  onClose,
  onActivatePro,
  onDeactivatePro,
  onCompleteUnlock,
  onLogin,
  onRegister,
  onLogout,
  onSyncAccount,
}: AuthProModalProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  const [activeTab, setActiveTab] = useState<AuthProModalTab>(initialTab);
  const [inlineAuthOpen, setInlineAuthOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isWide = windowWidth >= 600;
  const maxCardHeight = Math.max(420, Math.round(windowHeight * 0.86));

  const handleSyncPress = async () => {
    setSyncing(true);
    setStatusBanner(null);
    try {
      const ok = await onSyncAccount();
      setStatusBanner(
        ok
          ? { type: 'success', text: '클라우드 구독 및 북마크 동기화가 완료되었습니다.' }
          : { type: 'error', text: '동기화에 실패했습니다. 잠시 후 다시 시도해주세요.' }
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleInlineAuthSuccess = (result: AuthResult) => {
    setInlineAuthOpen(false);
    if (result.user?.isPro && hasPendingUnlock) {
      onCompleteUnlock();
    }
  };

  const renderProBadge = (active: boolean) => (
    <View
      style={[
        styles.badgePill,
        { backgroundColor: active ? `${colors.accentSuccess}22` : `${colors.textSecondary}1F` },
      ]}
    >
      <Text
        style={[
          TYPOGRAPHY.caption,
          { color: active ? colors.accentSuccess : colors.textSecondary },
        ]}
      >
        {active ? 'Pro 활성' : '무료 플랜'}
      </Text>
    </View>
  );

  const content = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.backdrop}
    >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.bgElevated,
              borderColor: colors.borderSubtle,
              maxHeight: maxCardHeight,
              width: isWide ? 460 : '100%',
              marginBottom: isWide ? 0 : Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={[styles.headerRow, { borderBottomColor: colors.borderSubtle }]}>
            <View style={[styles.segmentedWrap, { backgroundColor: colors.bgGrouped }]}>
              {([
                { key: 'pro' as const, label: 'Pro 멤버십', Icon: Crown },
                { key: 'auth' as const, label: '계정', Icon: Cloud },
              ]).map(({ key, label, Icon }) => {
                const active = activeTab === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      setActiveTab(key);
                      setStatusBanner(null);
                    }}
                    style={[styles.segmentBtn, active && { backgroundColor: colors.bgElevated }]}
                  >
                    <Icon size={15} color={active ? colors.brandAccent : colors.textSecondary} />
                    <Text
                      style={[
                        TYPOGRAPHY.subhead,
                        {
                          color: active ? colors.textPrimary : colors.textSecondary,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={onClose}
              accessibilityLabel="닫기"
              style={[styles.closeBtn, { backgroundColor: colors.bgGrouped }]}
            >
              <X size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
          >
            {activeTab === 'pro' ? (
              <View style={styles.sectionGap}>
                <View style={styles.heroRow}>
                  <View style={[styles.heroIconWrap, { backgroundColor: `${colors.brandAccent}1A` }]}>
                    <Crown size={24} color={colors.brandAccent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.title3, { color: colors.textPrimary }]}>
                      {featureTitle || 'Podcast Books Pro 멤버십'}
                    </Text>
                    <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary, marginTop: 4 }]}>
                      {featureDescription ||
                        '집중모드(반복 문장 파형 분석·제스처), 이북 정독 리더, 일괄 다운로드를 사용할 수 있습니다.'}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.benefitCard,
                    { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                  ]}
                >
                  {PRO_BENEFITS.map((item, idx) => {
                    const Icon = item.Icon;
                    return (
                      <React.Fragment key={item.key}>
                        {idx > 0 ? (
                          <View
                            style={[styles.benefitDivider, { backgroundColor: colors.borderSubtle }]}
                          />
                        ) : null}
                        <View style={styles.benefitItem}>
                          <Icon size={18} color={colors[item.colorKey]} />
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}
                            >
                              {item.title}
                            </Text>
                            <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                              {item.desc}
                            </Text>
                          </View>
                        </View>
                      </React.Fragment>
                    );
                  })}
                </View>

                <View
                  style={[
                    styles.statusRow,
                    { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      현재 계정 상태
                    </Text>
                    <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, marginTop: 2 }]} numberOfLines={1}>
                      {isAuthenticated && user
                        ? user.email
                        : '로그인되지 않음 (로컬 테스트 가능)'}
                    </Text>
                  </View>
                  {renderProBadge(isPro)}
                </View>

                {isPro ? (
                  <View style={styles.sectionGap}>
                    <StatusBanner
                      type="success"
                      text="Podcast Books Pro가 활성화되어 있습니다. 모든 Pro 기능을 자유롭게 사용하실 수 있습니다."
                    />

                    {hasPendingUnlock ? (
                      <Pressable
                        onPress={onCompleteUnlock}
                        style={({ pressed }) => [
                          styles.primaryBtn,
                          { backgroundColor: colors.brandAccent, opacity: pressed ? 0.85 : 1 },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.headline, { color: '#FFFFFF' }]}>
                          기능 계속 사용하기
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={onDeactivatePro}
                      style={({ pressed }) => [
                        styles.secondaryBtn,
                        { borderColor: colors.borderSubtle, opacity: pressed ? 0.75 : 1 },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
                        Pro 비활성화 (무료 플랜 전환)
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.sectionGap}>
                    <Pressable
                      onPress={onActivatePro}
                      style={({ pressed }) => [
                        styles.primaryBtn,
                        { backgroundColor: colors.brandAccent, opacity: pressed ? 0.85 : 1 },
                      ]}
                    >
                      <Crown size={18} color="#FFFFFF" />
                      <Text style={[TYPOGRAPHY.headline, { color: '#FFFFFF' }]}>
                        {isAuthenticated ? 'Pro 활성화' : 'Pro 체험 활성화 (로컬 테스트)'}
                      </Text>
                    </Pressable>

                    {!isAuthenticated && WORKER_BASE_URL ? (
                      <View style={styles.sectionGap}>
                        <Pressable
                          onPress={() => setInlineAuthOpen((prev) => !prev)}
                          style={({ pressed }) => [
                            styles.secondaryBtn,
                            { borderColor: colors.borderSubtle, opacity: pressed ? 0.75 : 1 },
                          ]}
                        >
                          <Text
                            style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}
                          >
                            {inlineAuthOpen ? '로그인 / 회원가입 접기' : '로그인 / 회원가입 후 활성화'}
                          </Text>
                        </Pressable>

                        {inlineAuthOpen ? (
                          <EmailAuthForm
                            authLoading={authLoading}
                            onLogin={onLogin}
                            onRegister={onRegister}
                            onAuthSuccess={handleInlineAuthSuccess}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                )}
              </View>
            ) : isAuthenticated && user ? (
              <View style={styles.sectionGap}>
                <View
                  style={[
                    styles.accountCard,
                    { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={styles.accountTopRow}>
                    <View style={[styles.avatarCircle, { backgroundColor: `${colors.brandAccent}22` }]}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.brandAccent }]}>
                        {user.email.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
                        {user.email}
                      </Text>
                      <View style={styles.badgeRow}>
                        {renderProBadge(isPro)}
                        {user.role === 'admin' ? (
                          <View
                            style={[styles.badgePill, { backgroundColor: `${colors.brandAccent}22` }]}
                          >
                            <Text style={[TYPOGRAPHY.caption, { color: colors.brandAccent }]}>
                              관리자
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </View>
                </View>

                {statusBanner ? (
                  <StatusBanner type={statusBanner.type} text={statusBanner.text} />
                ) : null}

                <Pressable
                  onPress={() => void handleSyncPress()}
                  disabled={syncing || authLoading}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    {
                      backgroundColor: colors.brandAccent,
                      opacity: syncing ? 0.65 : pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {syncing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <RefreshCw size={17} color="#FFFFFF" />
                      <Text style={[TYPOGRAPHY.headline, { color: '#FFFFFF' }]}>
                        클라우드 동기화
                      </Text>
                    </>
                  )}
                </Pressable>

                {!isPro ? (
                  <Pressable
                    onPress={() => setActiveTab('pro')}
                    style={({ pressed }) => [
                      styles.secondaryBtn,
                      { borderColor: colors.borderSubtle, opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Crown size={16} color={colors.brandAccent} />
                    <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}>
                      Pro 멤버십 안내 보기
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => {
                    setStatusBanner(null);
                    void onLogout();
                  }}
                  disabled={authLoading}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    { borderColor: '#EF444444', opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <LogOut size={16} color="#EF4444" />
                  <Text style={[TYPOGRAPHY.subhead, { color: '#EF4444', fontWeight: '600' }]}>
                    로그아웃
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.sectionGap}>
                <View>
                  <Text style={[TYPOGRAPHY.title3, { color: colors.textPrimary }]}>
                    Podcast Books 계정 연동
                  </Text>
                  <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary, marginTop: 4 }]}>
                    구독 목록, 북마크 및 Pro 멤버십을 클라우드에 동기화합니다.
                  </Text>
                </View>

                <EmailAuthForm
                  authLoading={authLoading}
                  onLogin={onLogin}
                  onRegister={onRegister}
                  onAuthSuccess={handleInlineAuthSuccess}
                />
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
  );

  if (inline) {
    return (
      <View style={[StyleSheet.absoluteFill, { zIndex: 999 }]}>
        {content}
      </View>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.52)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  card: { borderRadius: SPACING.sheetRadius, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', maxWidth: 480 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  segmentedWrap: { flex: 1, flexDirection: 'row', borderRadius: RADIUS.md, padding: 3, gap: 4 },
  segmentBtn: { flex: 1, height: 36, borderRadius: RADIUS.sm + 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  closeBtn: { width: 36, height: 36, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  scrollBody: { padding: 18 },
  sectionGap: { gap: 13 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroIconWrap: { width: 48, height: 48, borderRadius: RADIUS.md + 4, alignItems: 'center', justifyContent: 'center' },
  benefitCard: { borderRadius: RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 12 },
  benefitItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  benefitDivider: { height: StyleSheet.hairlineWidth },
  statusRow: { borderRadius: RADIUS.md + 2, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.full },
  primaryBtn: { minHeight: 48, borderRadius: RADIUS.md + 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  secondaryBtn: { minHeight: 44, borderRadius: RADIUS.md + 2, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  modeToggleWrap: { flexDirection: 'row', borderRadius: RADIUS.md, borderWidth: StyleSheet.hairlineWidth, padding: 3, gap: 4 },
  modeToggleBtn: { flex: 1, height: 36, borderRadius: RADIUS.sm + 2, alignItems: 'center', justifyContent: 'center' },
  inputRow: { minHeight: 48, borderRadius: RADIUS.md + 2, borderWidth: 1, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  textInput: { flex: 1, fontSize: 15, paddingVertical: 10 },
  banner: { borderRadius: RADIUS.md, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  accountCard: { borderRadius: RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  accountTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarCircle: { width: 44, height: 44, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
});
