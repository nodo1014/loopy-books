import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Platform,
  Alert,
  Linking
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { YouTubeLoginModalProps } from './YouTubeLoginModal.web';

const SAFARI_UA_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

// 🔑 웹뷰 환경 패스키(WebAuthn) 비활성화 주입 스크립트:
// 웹뷰에서는 시스템 Credential Manager가 지원되지 않아 패스키 인증 시도 시 "Something went wrong" 에러가 발생합니다.
// 플랫폼 패스키 미지원 상태(isUserVerifyingPlatformAuthenticatorAvailable = false)를 반환하도록 사전 설정하여
// 구글이 실패하는 패스키 대신 '비밀번호 입력' 및 '모바일 2단계 인증'으로 즉시 안내하도록 유도합니다.
const INJECTED_BEFORE_LOAD_SCRIPT = `
  (function() {
    try {
      if (window.PublicKeyCredential) {
        window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = function() {
          return Promise.resolve(false);
        };
        if (typeof window.PublicKeyCredential.isConditionalMediationAvailable === 'function') {
          window.PublicKeyCredential.isConditionalMediationAvailable = function() {
            return Promise.resolve(false);
          };
        }
      }
      if (navigator.credentials) {
        var origGet = navigator.credentials.get;
        navigator.credentials.get = function(opt) {
          if (opt && opt.publicKey) {
            return Promise.reject(new DOMException('Passkey not supported in WebView', 'NotSupportedError'));
          }
          return origGet ? origGet.apply(navigator.credentials, arguments) : Promise.reject(new Error('Not supported'));
        };
      }
    } catch(e) {}

    // 🚫 유튜브 앱(Universal Link / Intent / vnd.youtube / Smart App Banner) 납치 원천 봉쇄
    try {
      // 1) iOS Smart App Banner 제거
      var metaApple = document.querySelector('meta[name="apple-itunes-app"]');
      if (metaApple && metaApple.parentNode) metaApple.parentNode.removeChild(metaApple);

      // 2) 유튜브 내부 '앱 프로모션 표시됨' 쿠키/스토리지 사전 주입 (앱 열기 팝업/배너 방지)
      document.cookie = 'app_promo_dismissed=1; domain=.youtube.com; path=/; max-age=31536000';
      try { sessionStorage.setItem('yt-app-promo-dismissed', 'true'); } catch(e) {}

      // 3) window.open 무력화 (외부 앱 스킴/팝업 방지)
      window.open = function(url) {
        if (url) {
          var u = url.toString();
          if (
            u.indexOf('vnd.youtube') !== -1 ||
            u.indexOf('youtube://') !== -1 ||
            u.indexOf('intent:') !== -1 ||
            u.indexOf('itms-apps') !== -1 ||
            u.indexOf('play.google.com') !== -1 ||
            u.indexOf('apps.apple.com') !== -1
          ) {
            return null;
          }
          window.location.href = u;
        }
        return null;
      };
    } catch(e) {}
  })();
  true;
`;

export const YouTubeLoginModal: React.FC<YouTubeLoginModalProps> = React.memo(({
  visible,
  isLoggedIn,
  onClose,
  onLoginSuccess,
  onLogout
}) => {
  const [showWebView, setShowWebView] = useState(!isLoggedIn);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUrl, setCurrentUrl] = useState('');
  const [isPasskeyStep, setIsPasskeyStep] = useState(false);
  const webViewRef = useRef<any>(null);
  const RNWebView = WebView as any;

  // Auto-dismiss loading overlay after 4 seconds to prevent screen freeze
  useEffect(() => {
    if (isLoading) {
      const timer = setTimeout(() => {
        setIsLoading(false);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [isLoading]);

  if (!visible) return null;

  const customUA = Platform.OS === 'ios' ? SAFARI_UA_IOS : CHROME_UA_ANDROID;

  const handleFinishLogin = () => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
    onLoginSuccess();
    onClose();
  };

  const handleLogoutPress = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    onLogout();
    setShowWebView(true);
    onClose();
  };

  // 패스키 화면 판별 (URL에 challenge/pk가 있거나 DOM에서 패스키 감지)
  const isPasskeyScreenUrl = currentUrl.includes('challenge/pk');
  const isPasskeyActive = isPasskeyScreenUrl || isPasskeyStep;

  // 비밀번호 입력 단계
  const isPasswordStep =
    currentUrl.includes('challenge/pwd') ||
    currentUrl.includes('/pwd');

  // 모바일 2단계 인증 (스마트폰에서 '예' 누르기, 보안코드 확인 등 - 패스키/비밀번호 화면 제외)
  const is2StepVerification =
    !isPasskeyActive &&
    !isPasswordStep &&
    (currentUrl.includes('challenge') ||
      currentUrl.includes('prompt') ||
      currentUrl.includes('two-step') ||
      currentUrl.includes('CheckCookie'));

  // 아이디/비밀번호 최초 입력 폼 단계인지 판별
  const isGoogleIdentifierOrPwd =
    !currentUrl ||
    currentUrl.includes('ServiceLogin') ||
    currentUrl.includes('identifier') ||
    isPasswordStep;

  const isPendingAuth = !isPasskeyActive && isGoogleIdentifierOrPwd && !is2StepVerification;

  // 패스키 대신 '다른 방법 시도(Try another way)' 버튼 자동 클릭 함수
  const handleSwitchToPasswordFromPasskey = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      webViewRef.current?.injectJavaScript(`
        (function() {
          var buttons = document.querySelectorAll('button, [role="button"], a');
          for (var i = 0; i < buttons.length; i++) {
            var b = buttons[i];
            var t = (b.textContent || b.innerText || '').trim();
            if (
              t.indexOf('다른 방법 시도') !== -1 ||
              t.indexOf('다른 방법으로') !== -1 ||
              t.toLowerCase().indexOf('try another way') !== -1
            ) {
              b.click();
              return true;
            }
          }
          return false;
        })();
        true;
      `);
    } catch {}
  };

  const handlePressDone = () => {
    if (isPasskeyActive) {
      handleSwitchToPasswordFromPasskey();
      return;
    }

    if (is2StepVerification) {
      // 📱 스마트폰에서 2단계 인증을 마친 경우
      Alert.alert(
        '모바일 인증(2단계 인증) 확인',
        '스마트폰에서 구글 알림("예" 누르기 또는 번호 탭)을 완료하셨습니까?\n\n완료하셨다면 [인증 완료 및 연동]을 눌러 YouTube 계정을 활성화하세요.',
        [
          { text: '다시 확인', style: 'cancel' },
          {
            text: '인증 완료 및 연동',
            style: 'default',
            onPress: () => {
              try {
                webViewRef.current?.injectJavaScript(`window.location.href = 'https://m.youtube.com'; true;`);
              } catch {}
              setTimeout(() => {
                handleFinishLogin();
              }, 700);
            }
          }
        ]
      );
      return;
    }

    if (isGoogleIdentifierOrPwd) {
      Alert.alert(
        '구글 로그인이 필요합니다',
        '화면의 "Email or phone" 입력창에 Google 계정(이메일 및 비밀번호)을 먼저 입력하여 로그인을 완료해 주세요.\n\n이미 모바일 인증까지 마친 상태라면 [이미 인증 완료함]을 눌러주세요.',
        [
          { text: '입력하러 가기', style: 'cancel' },
          {
            text: '이미 인증 완료함',
            onPress: () => handleFinishLogin()
          }
        ]
      );
      return;
    }

    handleFinishLogin();
  };

  const handleNavChange = (navState: any) => {
    const url = navState.url || '';
    setCurrentUrl(url);

    if (!url.includes('challenge/pk')) {
      setIsPasskeyStep(false);
    }

    // 유튜브 모바일 도메인 진입 확인 (SetSID 완료 후 m.youtube.com 이동 감지)
    const isYouTubeDomain =
      url.includes('m.youtube.com') ||
      (url.includes('youtube.com') && !url.includes('accounts.google.com') && !url.includes('accounts.youtube.com'));
    const isPureGoogleLoginHost = url.includes('accounts.google.com') || url.includes('ServiceLogin');

    if (isYouTubeDomain && !isPureGoogleLoginHost) {
      // User is authenticated and on YouTube page
      handleFinishLogin();
    }
  };

  // 구글 2단계 인증 앱 연동 및 외부 딥링크 처리 (유튜브 앱 납치는 원천 차단)
  const handleShouldStartLoadWithRequest = (request: any) => {
    const url = request?.url || '';
    const lowerUrl = url.toLowerCase();

    // 🚫 1. 유튜브 앱으로 튕기는 모든 인텐트/스킴 원천 차단
    if (
      lowerUrl.startsWith('intent:') ||
      lowerUrl.startsWith('vnd.youtube:') ||
      lowerUrl.startsWith('vnd.youtube.launch:') ||
      lowerUrl.startsWith('youtube:') ||
      lowerUrl.startsWith('itms-apps:') ||
      lowerUrl.startsWith('itms-appss:') ||
      lowerUrl.includes('scheme=vnd.youtube') ||
      lowerUrl.includes('package=com.google.android.youtube')
    ) {
      // Intent URL 내부의 fallback_url 또는 실제 웹 주소 추출
      let cleanTarget = 'https://m.youtube.com';
      try {
        const fallbackMatch = url.match(/browser_fallback_url=([^;&]+)/i);
        if (fallbackMatch && fallbackMatch[1]) {
          cleanTarget = decodeURIComponent(fallbackMatch[1]);
        } else {
          const match = url.match(/intent:\/\/([^#?]+)(\?[^#]*)?/i);
          if (match && match[1]) {
            cleanTarget = 'https://' + match[1] + (match[2] || '');
          }
        }
      } catch (e) {}

      // 외부 유튜브 앱으로 보내지 않고, 현재 웹뷰 내부에서 웹 주소로 유지
      try {
        webViewRef.current?.injectJavaScript(`window.location.replace('${cleanTarget}'); true;`);
      } catch {}

      // 만약 로그인이 완료된 후의 유튜브 주소라면 바로 연동 완료 처리
      if (
        cleanTarget.includes('youtube.com') &&
        !cleanTarget.includes('accounts.google.com') &&
        !cleanTarget.includes('ServiceLogin')
      ) {
        handleFinishLogin();
      }

      return false; // 외부 유튜브 앱 실행 절대 차단!
    }

    // 2. 구글 OTP/인증기 앱 등 2단계 인증용 외부 앱만 선택적으로 허용
    if (
      lowerUrl.startsWith('googleauthenticator:') ||
      lowerUrl.startsWith('otpauth:') ||
      lowerUrl.startsWith('tel:') ||
      lowerUrl.startsWith('mailto:')
    ) {
      try {
        Linking.openURL(url).catch(() => {});
      } catch {}
      return false;
    }

    return true;
  };

  // 웹뷰 내부 DOM 및 ytcfg 기반 실시간 로그인 성공 감지 스크립트
  const injectedLoginCheckScript = `
    (function() {
      // 1. 패스키 화면 감지 및 다른 방법 시도 버튼 하이라이트
      function checkPasskey() {
        try {
          var bodyText = (document.body && document.body.innerText) || '';
          var isPasskey =
            window.location.href.indexOf('/challenge/pk') !== -1 ||
            bodyText.indexOf('Use your passkey') !== -1 ||
            bodyText.indexOf('패스키를 사용') !== -1 ||
            bodyText.indexOf('Something went wrong') !== -1;
          if (isPasskey) {
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PASSKEY_DETECTED' }));
            }
            var buttons = document.querySelectorAll('button, [role="button"], a');
            for (var i = 0; i < buttons.length; i++) {
              var b = buttons[i];
              var t = (b.textContent || b.innerText || '').trim();
              if (
                t.indexOf('다른 방법 시도') !== -1 ||
                t.indexOf('다른 방법으로') !== -1 ||
                t.toLowerCase().indexOf('try another way') !== -1
              ) {
                b.style.outline = '2px solid #f59e0b';
                b.style.boxShadow = '0 0 10px rgba(245, 158, 11, 0.6)';
                break;
              }
            }
          }
        } catch(e) {}
      }
      setInterval(checkPasskey, 700);
      checkPasskey();

      // 2. 유튜브 로그인 성공 감지
      function check() {
        try {
          var host = window.location.hostname || '';
          if (host.indexOf('youtube.com') !== -1 && host.indexOf('accounts.youtube.com') === -1) {
            var isLoggedYtcfg = window.ytcfg && typeof window.ytcfg.get === 'function' && window.ytcfg.get('LOGGED_IN') === true;
            var hasProfile = Boolean(
              document.querySelector('ytm-mobile-topbar-renderer [aria-label*="계정"]') ||
              document.querySelector('ytm-mobile-topbar-renderer [aria-label*="Account"]') ||
              document.querySelector('img[src*="yt3.ggpht.com"]') ||
              document.querySelector('img[src*="yt4.ggpht.com"]') ||
              document.querySelector('ytm-profile-icon') ||
              document.querySelector('button[aria-label*="계정"]') ||
              document.querySelector('button[aria-label*="Account"]')
            );
            var hasSignInBtn = Boolean(document.querySelector('a[href*="/signin"], [aria-label*="Sign in"], button[aria-label*="로그인"]'));
            var hasCookie = document.cookie && (document.cookie.indexOf('LOGIN_INFO=') !== -1 || document.cookie.indexOf('SAPISID=') !== -1);

            if (isLoggedYtcfg || (hasProfile && !hasSignInBtn) || (hasCookie && window.location.pathname.indexOf('/signin') === -1)) {
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOGIN_SUCCESS' }));
              }
            }
          }
        } catch(e) {}
      }
      setInterval(check, 600);
      check();
    })();
    true;
  `;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'LOGIN_SUCCESS') {
        handleFinishLogin();
      } else if (data?.type === 'PASSKEY_DETECTED') {
        setIsPasskeyStep(true);
      }
    } catch {}
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeContainer}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <Ionicons name="logo-youtube" size={22} color="#ff0000" />
            <Text style={styles.headerTitle}>
              {isLoggedIn && !showWebView ? 'YouTube 계정 관리' : 'YouTube 로그인'}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {showWebView && (
              <>
                <TouchableOpacity
                  style={styles.refreshBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    webViewRef.current?.reload();
                  }}
                  onLongPress={() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    try {
                      if (typeof webViewRef.current?.clearCache === 'function') {
                        webViewRef.current.clearCache(true);
                      }
                    } catch {}
                    webViewRef.current?.reload();
                  }}
                  delayLongPress={350}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  activeOpacity={0.7}
                  accessibilityLabel="페이지 새로고침 (길게 누르면 캐시 삭제 강력 새로고침)"
                >
                  <Ionicons name="reload" size={16} color="#d1d5db" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.doneBtn,
                    isPasskeyActive && styles.doneBtnPasskey,
                    isPendingAuth && styles.doneBtnPending,
                    is2StepVerification && styles.doneBtn2Step
                  ]}
                  onPress={handlePressDone}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={
                      isPasskeyActive
                        ? 'key-outline'
                        : isPendingAuth
                        ? 'information-circle-outline'
                        : is2StepVerification
                        ? 'shield-checkmark'
                        : 'checkmark'
                    }
                    size={15}
                    color={
                      isPasskeyActive
                        ? '#f59e0b'
                        : isPendingAuth
                        ? '#9ca3af'
                        : is2StepVerification
                        ? '#38bdf8'
                        : '#22c55e'
                    }
                  />
                  <Text
                    style={[
                      styles.doneBtnText,
                      isPasskeyActive && styles.doneBtnTextPasskey,
                      isPendingAuth && styles.doneBtnTextPending,
                      is2StepVerification && styles.doneBtnText2Step
                    ]}
                  >
                    {isPasskeyActive
                      ? '비밀번호로 전환'
                      : isPendingAuth
                      ? '로그인 필요'
                      : is2StepVerification
                      ? '인증 완료 확인'
                      : '연동 완료'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.7}
            >
              <View style={styles.closeBtnPill}>
                <Ionicons name="close" size={16} color="#ffffff" />
                <Text style={styles.closeBtnText}>닫기</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Content */}
        {isLoggedIn && !showWebView ? (
          <View style={styles.accountCardContainer}>
            <View style={styles.accountCard}>
              <View style={styles.statusBadge}>
                <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
                <Text style={styles.statusBadgeText}>YouTube 연동 완료 (활성)</Text>
              </View>

              <View style={styles.benefitBox}>
                <Text style={styles.benefitTitle}>✨ 적용 중인 혜택</Text>
                <Text style={styles.benefitItem}>• YouTube Premium 계정 혜택(무광고/오프라인) 그대로 연동</Text>
                <Text style={styles.benefitItem}>• 구독 채널 및 맞춤 추천 영상 연동</Text>
                <Text style={styles.benefitItem}>• iOS 시스템 기본 보안 저장소(WKWebsiteDataStore) 쿠키 공유</Text>
              </View>

              <View style={styles.actionCol}>
                <TouchableOpacity
                  style={styles.switchAccountBtn}
                  onPress={() => setShowWebView(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="swap-horizontal" size={16} color="#ffffff" />
                  <Text style={styles.switchAccountBtnText}>다른 계정으로 로그인</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.logoutBtn}
                  onPress={handleLogoutPress}
                  activeOpacity={0.8}
                >
                  <Ionicons name="log-out-outline" size={16} color="#ef4444" />
                  <Text style={styles.logoutBtnText}>계정 연동 해제 (로그아웃)</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.webViewContainer}>
            {/* Guide strip */}
            <View
              style={[
                styles.guideStrip,
                isPasskeyActive && styles.guideStripPasskey,
                is2StepVerification && styles.guideStrip2Step
              ]}
            >
              <Ionicons
                name={
                  isPasskeyActive
                    ? 'key'
                    : is2StepVerification
                    ? 'shield-checkmark'
                    : 'shield-checkmark-outline'
                }
                size={16}
                color={isPasskeyActive ? '#f59e0b' : is2StepVerification ? '#38bdf8' : '#22c55e'}
              />
              <Text
                style={[
                  styles.guideStripText,
                  isPasskeyActive && styles.guideStripTextPasskey,
                  is2StepVerification && styles.guideStripText2Step
                ]}
                numberOfLines={2}
              >
                {isPasskeyActive
                  ? '🔑 웹뷰 환경에서는 패스키가 지원되지 않습니다. 아래 [다른 방법 시도]를 눌러 비밀번호로 로그인해 주세요.'
                  : is2StepVerification
                  ? '📱 스마트폰에서 2단계 인증("예" 누르기)을 마치셨다면 아래 [모바일 인증 완료 및 연동하기]를 눌러주세요.'
                  : '화면의 입력창에 Google 계정을 직접 입력하여 로그인해 주세요. (로그인 완료 시 자동 연동)'}
              </Text>
            </View>

            {/* In-app Webview for Google YouTube login */}
            <RNWebView
              ref={webViewRef}
              source={{
                uri: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fm.youtube.com%2F'
              }}
              userAgent={customUA}
              originWhitelist={['*']}
              sharedCookiesEnabled={true}
              thirdPartyCookiesEnabled={true}
              domStorageEnabled={true}
              javaScriptEnabled={true}
              allowsBackForwardNavigationGestures={true}
              setSupportMultipleWindows={false}
              javaScriptCanOpenWindowsAutomatically={true}
              incognito={false}
              cacheEnabled={true}
              onLoadStart={() => setIsLoading(true)}
              onLoadEnd={() => setIsLoading(false)}
              onNavigationStateChange={handleNavChange}
              onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
              injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_LOAD_SCRIPT}
              injectedJavaScript={injectedLoginCheckScript}
              onMessage={handleMessage}
              style={styles.webView}
            />

            {isLoading && (
              <View style={styles.loadingOverlay} pointerEvents="none">
                <ActivityIndicator size="large" color="#ff0000" />
                <Text style={styles.loadingText}>YouTube 로그인 페이지 불러오는 중...</Text>
              </View>
            )}

            {/* Bottom confirmation bar */}
            <View style={styles.bottomBar}>
              <Text style={styles.bottomBarHint}>
                {isPasskeyActive
                  ? '💡 패스키 오류 시 화면의 "다른 방법 시도"를 누르거나 아래 버튼을 탭하세요.'
                  : isPendingAuth
                  ? '💡 위 화면에서 Google 계정(이메일/비밀번호)을 직접 입력해 로그인하세요.'
                  : is2StepVerification
                  ? '💡 스마트폰에서 확인을 마쳤는데 화면이 안 바뀌면 아래 버튼을 탭하세요.'
                  : '로그인 완료 후 자동 닫히지 않으면 아래 버튼을 눌러주세요.'}
              </Text>
              <TouchableOpacity
                style={[
                  styles.bottomConfirmBtn,
                  isPasskeyActive && styles.bottomConfirmBtnPasskey,
                  isPendingAuth && styles.bottomConfirmBtnPending,
                  is2StepVerification && styles.bottomConfirmBtn2Step
                ]}
                onPress={handlePressDone}
                activeOpacity={0.85}
              >
                <Ionicons
                  name={
                    isPasskeyActive
                      ? 'key-outline'
                      : isPendingAuth
                      ? 'key-outline'
                      : is2StepVerification
                      ? 'shield-checkmark'
                      : 'checkmark-circle'
                  }
                  size={18}
                  color={
                    isPasskeyActive
                      ? '#ffffff'
                      : isPendingAuth
                      ? '#9ca3af'
                      : '#000000'
                  }
                />
                <Text
                  style={[
                    styles.bottomConfirmBtnText,
                    isPasskeyActive && styles.bottomConfirmBtnTextPasskey,
                    isPendingAuth && styles.bottomConfirmBtnTextPending,
                    is2StepVerification && styles.bottomConfirmBtnText2Step
                  ]}
                >
                  {isPasskeyActive
                    ? "👉 '다른 방법 시도' (비밀번호로 전환)"
                    : isPendingAuth
                    ? '구글 계정 입력 필요 (로그인 안내)'
                    : is2StepVerification
                    ? '모바일 인증 완료 및 연동하기'
                    : '로그인 완료 (연동 활성화)'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
});

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#0f0f0f'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#16181d'
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff'
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  refreshBtn: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: '#262933',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)'
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    borderColor: 'rgba(34, 197, 94, 0.4)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14
  },
  doneBtnPending: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.16)'
  },
  doneBtn2Step: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderColor: 'rgba(56, 189, 248, 0.4)'
  },
  doneBtnPasskey: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderColor: 'rgba(245, 158, 11, 0.4)'
  },
  doneBtnText: {
    color: '#22c55e',
    fontSize: 12,
    fontWeight: '700'
  },
  doneBtnTextPending: {
    color: '#9ca3af'
  },
  doneBtnText2Step: {
    color: '#38bdf8'
  },
  doneBtnTextPasskey: {
    color: '#f59e0b'
  },
  closeBtn: {
    padding: 2
  },
  closeBtnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#27272a',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)'
  },
  closeBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700'
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: '#0f0f0f'
  },
  guideStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(34, 197, 94, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  guideStrip2Step: {
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderBottomColor: 'rgba(56, 189, 248, 0.3)'
  },
  guideStripPasskey: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderBottomColor: 'rgba(245, 158, 11, 0.35)'
  },
  guideStripText: {
    flex: 1,
    fontSize: 12,
    color: '#a7f3d0',
    lineHeight: 16
  },
  guideStripText2Step: {
    color: '#bae6fd'
  },
  guideStripTextPasskey: {
    color: '#fde68a',
    fontWeight: '600'
  },
  webView: {
    flex: 1,
    backgroundColor: '#0f0f0f'
  },
  loadingOverlay: {
    ...(StyleSheet.absoluteFill as any),
    backgroundColor: 'rgba(15, 15, 15, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12
  },
  loadingText: {
    color: '#d1d5db',
    fontSize: 13,
    fontWeight: '500'
  },
  bottomBar: {
    padding: 12,
    backgroundColor: '#16181d',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8
  },
  bottomBarHint: {
    color: '#9ca3af',
    fontSize: 11,
    textAlign: 'center'
  },
  bottomConfirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#22c55e',
    paddingVertical: 12,
    borderRadius: 10
  },
  bottomConfirmBtnPending: {
    backgroundColor: '#262933',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)'
  },
  bottomConfirmBtn2Step: {
    backgroundColor: '#38bdf8'
  },
  bottomConfirmBtnPasskey: {
    backgroundColor: '#d97706',
    borderWidth: 1,
    borderColor: '#f59e0b'
  },
  bottomConfirmBtnText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '700'
  },
  bottomConfirmBtnTextPending: {
    color: '#9ca3af',
    fontWeight: '600'
  },
  bottomConfirmBtnText2Step: {
    color: '#000000',
    fontWeight: '800'
  },
  bottomConfirmBtnTextPasskey: {
    color: '#ffffff',
    fontWeight: '800'
  },
  accountCardContainer: {
    flex: 1,
    padding: 20,
    justifyContent: 'center'
  },
  accountCard: {
    backgroundColor: '#16181d',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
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
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12
  },
  statusBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#22c55e'
  },
  benefitBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    padding: 16,
    gap: 8
  },
  benefitTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 2
  },
  benefitItem: {
    fontSize: 13,
    color: '#9ca3af',
    lineHeight: 19
  },
  actionCol: {
    gap: 10,
    marginTop: 6
  },
  switchAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#262933',
    paddingVertical: 13,
    borderRadius: 10
  },
  switchAccountBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600'
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderWidth: 1,
    paddingVertical: 13,
    borderRadius: 10
  },
  logoutBtnText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '700'
  }
});

YouTubeLoginModal.displayName = 'YouTubeLoginModal';
