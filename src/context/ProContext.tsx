import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
import { AuthProModal, type AuthProModalProps, type AuthProModalTab } from '../components/AuthProModal';
import {
  getSettingBool,
  getSettingNumber,
  getSettingString,
  setSettingBool,
  setSettingNumber,
  setSettingString,
} from '../db/storage';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  syncLibraryWithCloud,
  updateCloudProStatus,
  type AuthResult,
  type CloudUser,
} from '../services/accountSyncService';
import { WORKER_BASE_URL } from '../services/curatedService';
import {
  DEFAULT_VAD_REPEAT_PAUSE,
  DEFAULT_VAD_SENSITIVITY,
  DEFAULT_VAD_TARGET_INTERVAL,
  DEFAULT_VAD_WAVEFORM_WINDOW,
  TARGET_INTERVAL_OPTIONS,
  type RepeatPauseMode,
  type SoundDetectionSensitivity,
  type WaveformWindowOption,
} from '../services/vadService';

const PRO_ENABLED_KEY = 'pro_enabled';
const AUTH_TOKEN_KEY = 'auth_token';
const AUTH_USER_JSON_KEY = 'auth_user_json';
const VAD_SENSITIVITY_KEY = 'vad_sensitivity';
const VAD_TARGET_INTERVAL_KEY = 'vad_target_interval';
const VAD_REPEAT_PAUSE_KEY = 'vad_repeat_pause';
const VAD_WAVEFORM_WINDOW_KEY = 'vad_waveform_window';

const VALID_TARGET_INTERVALS = new Set<number>(
  TARGET_INTERVAL_OPTIONS.map((o) => o.value)
);

function parseStoredUser(rawJson: string): CloudUser | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Partial<CloudUser> | null;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.email !== 'string') {
      return null;
    }
    const role: 'user' | 'admin' = parsed.role === 'admin' ? 'admin' : 'user';
    return {
      id: parsed.id,
      email: parsed.email,
      role,
      isPro: typeof parsed.isPro === 'boolean' ? parsed.isPro : role === 'admin',
    };
  } catch {
    return null;
  }
}

function normalizeSensitivity(raw: string): SoundDetectionSensitivity {
  if (raw === 'veryNoisy' || raw === 'noisy') return 'noisy';
  if (raw === 'veryQuiet' || raw === 'quiet') return 'quiet';
  return DEFAULT_VAD_SENSITIVITY;
}

function normalizeTargetInterval(raw: number): number {
  return VALID_TARGET_INTERVALS.has(raw) ? raw : DEFAULT_VAD_TARGET_INTERVAL;
}

function normalizeRepeatPause(raw: string): RepeatPauseMode {
  return raw === 'auto' ? 'auto' : DEFAULT_VAD_REPEAT_PAUSE;
}

function normalizeWaveformWindow(raw: string): WaveformWindowOption {
  if (raw === '10') return 10;
  if (raw === '20') return 20;
  if (raw === '40') return 40;
  return DEFAULT_VAD_WAVEFORM_WINDOW;
}

interface ProContextValue {
  isPro: boolean;
  setIsPro: (enabled: boolean) => void;
  vadSensitivity: SoundDetectionSensitivity;
  setVadSensitivity: (value: SoundDetectionSensitivity) => void;
  vadTargetInterval: number;
  setVadTargetInterval: (seconds: number) => void;
  vadRepeatPause: RepeatPauseMode;
  setVadRepeatPause: (mode: RepeatPauseMode) => void;
  waveformWindow: WaveformWindowOption;
  setWaveformWindow: (value: WaveformWindowOption) => void;
  user: CloudUser | null;
  authToken: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<AuthResult>;
  registerWithEmail: (email: string, password: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  syncAccount: () => Promise<boolean>;
  openProGate: (
    featureTitle?: string,
    featureDescription?: string,
    onUnlocked?: () => void
  ) => void;
  openAuthModal: () => void;
  closeAuthProModal: () => void;
  registerInlineAuthHost: () => () => void;
  authProModalProps: AuthProModalProps;
}

const ProContext = createContext<ProContextValue | null>(null);

export function ProProvider({ children }: { children: React.ReactNode }) {
  const [isPro, setIsProState] = useState<boolean>(() =>
    getSettingBool(PRO_ENABLED_KEY, false)
  );
  const [authToken, setAuthToken] = useState<string | null>(() => {
    const stored = getSettingString(AUTH_TOKEN_KEY, '').trim();
    return stored || null;
  });
  const [user, setUser] = useState<CloudUser | null>(() =>
    parseStoredUser(getSettingString(AUTH_USER_JSON_KEY, ''))
  );
  const [authLoading, setAuthLoading] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [inlineAuthHostCount, setInlineAuthHostCount] = useState(0);
  const [modalInitialTab, setModalInitialTab] = useState<AuthProModalTab>('pro');
  const [gateFeatureTitle, setGateFeatureTitle] = useState<string | undefined>(undefined);
  const [gateFeatureDescription, setGateFeatureDescription] = useState<string | undefined>(
    undefined
  );
  const [hasPendingUnlock, setHasPendingUnlock] = useState(false);
  const pendingUnlockCallbackRef = useRef<(() => void) | null>(null);
  const shouldRunUnlockCallbackRef = useRef(false);
  const [unlockCommitTick, setUnlockCommitTick] = useState(0);
  const authEpochRef = useRef(0);

  const [vadSensitivity, setVadSensitivityState] = useState<SoundDetectionSensitivity>(
    () => normalizeSensitivity(getSettingString(VAD_SENSITIVITY_KEY, DEFAULT_VAD_SENSITIVITY))
  );
  const [vadTargetInterval, setVadTargetIntervalState] = useState<number>(() =>
    normalizeTargetInterval(
      getSettingNumber(VAD_TARGET_INTERVAL_KEY, DEFAULT_VAD_TARGET_INTERVAL)
    )
  );
  const [vadRepeatPause, setVadRepeatPauseState] = useState<RepeatPauseMode>(() =>
    normalizeRepeatPause(getSettingString(VAD_REPEAT_PAUSE_KEY, DEFAULT_VAD_REPEAT_PAUSE))
  );
  const [waveformWindow, setWaveformWindowState] = useState<WaveformWindowOption>(() =>
    normalizeWaveformWindow(
      getSettingString(VAD_WAVEFORM_WINDOW_KEY, String(DEFAULT_VAD_WAVEFORM_WINDOW))
    )
  );

  const persistAuthSession = useCallback(
    (nextToken: string | null, nextUser: CloudUser | null) => {
      setSettingString(AUTH_TOKEN_KEY, nextToken ?? '');
      setSettingString(AUTH_USER_JSON_KEY, nextUser ? JSON.stringify(nextUser) : '');
      setAuthToken(nextToken);
      setUser(nextUser);
    },
    []
  );

  // Verify existing session token on mount in background
  useEffect(() => {
    const storedToken = getSettingString(AUTH_TOKEN_KEY, '').trim();
    if (!storedToken || !WORKER_BASE_URL) return;

    let active = true;
    const epoch = authEpochRef.current;
    void fetchCurrentUser(storedToken).then((res) => {
      if (!active || authEpochRef.current !== epoch) return;
      if (res.success && res.user) {
        const nextPro = Boolean(res.user.isPro);
        persistAuthSession(storedToken, res.user);
        setSettingBool(PRO_ENABLED_KEY, nextPro);
        setIsProState(nextPro);
      } else if (res.status === 401) {
        persistAuthSession(null, null);
        setSettingBool(PRO_ENABLED_KEY, false);
        setIsProState(false);
      }
    });

    return () => {
      active = false;
    };
  }, [persistAuthSession]);

  const setIsPro = useCallback(
    (enabled: boolean) => {
      setSettingBool(PRO_ENABLED_KEY, enabled);
      setIsProState(enabled);

      if (authToken && WORKER_BASE_URL) {
        const epoch = authEpochRef.current;
        setUser((prev) => {
          if (!prev) return prev;
          const updated = { ...prev, isPro: enabled };
          setSettingString(AUTH_USER_JSON_KEY, JSON.stringify(updated));
          return updated;
        });
        void updateCloudProStatus(authToken, enabled)
          .then((res) => {
            if (authEpochRef.current !== epoch) return;
            if (!res.success && res.status === 401) {
              persistAuthSession(null, null);
              setSettingBool(PRO_ENABLED_KEY, false);
              setIsProState(false);
            } else if (!res.success) {
              console.warn('Failed to update cloud Pro status:', res.error);
            }
          })
          .catch((err) => {
            console.warn('Failed to update cloud Pro status:', err);
          });
      }
    },
    [authToken, persistAuthSession]
  );

  const handleAuthSuccess = useCallback(
    (res: AuthResult): AuthResult => {
      if (!res.success || !res.user || !res.token) {
        return res;
      }

      const localProBeforeAuth = getSettingBool(PRO_ENABLED_KEY, false);
      const effectivePro = Boolean(res.user.isPro) || localProBeforeAuth;
      const syncedUser: CloudUser = { ...res.user, isPro: effectivePro };

      persistAuthSession(res.token, syncedUser);
      setSettingBool(PRO_ENABLED_KEY, effectivePro);
      setIsProState(effectivePro);

      if (!res.user.isPro && localProBeforeAuth && WORKER_BASE_URL) {
        void updateCloudProStatus(res.token, true).catch((err) => {
          console.warn('Failed to sync local Pro status to cloud:', err);
        });
      }
      void syncLibraryWithCloud(res.token);

      return { ...res, user: syncedUser };
    },
    [persistAuthSession]
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const epoch = ++authEpochRef.current;
      setAuthLoading(true);
      try {
        const res = await loginAccount(email, password);
        if (authEpochRef.current !== epoch) {
          return { success: false, error: '인증 요청이 취소되었습니다.' };
        }
        return handleAuthSuccess(res);
      } finally {
        setAuthLoading(false);
      }
    },
    [handleAuthSuccess]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const epoch = ++authEpochRef.current;
      setAuthLoading(true);
      try {
        const res = await registerAccount(email, password);
        if (authEpochRef.current !== epoch) {
          return { success: false, error: '인증 요청이 취소되었습니다.' };
        }
        return handleAuthSuccess(res);
      } finally {
        setAuthLoading(false);
      }
    },
    [handleAuthSuccess]
  );

  const logout = useCallback(async () => {
    authEpochRef.current += 1;
    const currentToken = authToken || getSettingString(AUTH_TOKEN_KEY, '').trim();
    if (currentToken) {
      void logoutAccount(currentToken);
    }
    persistAuthSession(null, null);
    setSettingBool(PRO_ENABLED_KEY, false);
    setIsProState(false);
  }, [authToken, persistAuthSession]);

  const syncAccount = useCallback(async (): Promise<boolean> => {
    if (!authToken || !WORKER_BASE_URL) return false;
    const epoch = authEpochRef.current;
    setAuthLoading(true);
    try {
      const [libraryOk, userRes] = await Promise.all([
        syncLibraryWithCloud(authToken),
        fetchCurrentUser(authToken),
      ]);
      if (authEpochRef.current !== epoch) return false;
      if (userRes.success && userRes.user) {
        const nextPro = Boolean(userRes.user.isPro);
        persistAuthSession(authToken, userRes.user);
        setSettingBool(PRO_ENABLED_KEY, nextPro);
        setIsProState(nextPro);
      } else if (userRes.status === 401) {
        persistAuthSession(null, null);
        setSettingBool(PRO_ENABLED_KEY, false);
        setIsProState(false);
        return false;
      }
      return libraryOk;
    } finally {
      setAuthLoading(false);
    }
  }, [authToken, persistAuthSession]);

  const closeAuthProModal = useCallback(() => {
    setModalVisible(false);
    setHasPendingUnlock(false);
    pendingUnlockCallbackRef.current = null;
    shouldRunUnlockCallbackRef.current = false;
  }, []);

  const registerInlineAuthHost = useCallback(() => {
    setInlineAuthHostCount((c) => c + 1);
    return () => {
      setInlineAuthHostCount((c) => Math.max(0, c - 1));
    };
  }, []);

  const openProGate = useCallback(
    (featureTitle?: string, featureDescription?: string, onUnlocked?: () => void) => {
      pendingUnlockCallbackRef.current = onUnlocked ?? null;
      shouldRunUnlockCallbackRef.current = false;
      setHasPendingUnlock(Boolean(onUnlocked));
      setGateFeatureTitle(featureTitle);
      setGateFeatureDescription(featureDescription);
      setModalInitialTab('pro');
      setModalVisible(true);
    },
    []
  );

  const openAuthModal = useCallback(() => {
    pendingUnlockCallbackRef.current = null;
    shouldRunUnlockCallbackRef.current = false;
    setHasPendingUnlock(false);
    setGateFeatureTitle(undefined);
    setGateFeatureDescription(undefined);
    setModalInitialTab('auth');
    setModalVisible(true);
  }, []);

  const handleCompleteUnlock = useCallback(() => {
    setHasPendingUnlock(false);
    setModalVisible(false);
    if (pendingUnlockCallbackRef.current) {
      shouldRunUnlockCallbackRef.current = true;
      setUnlockCommitTick((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    if (
      !shouldRunUnlockCallbackRef.current ||
      modalVisible ||
      !isPro ||
      !pendingUnlockCallbackRef.current
    ) {
      return;
    }
    shouldRunUnlockCallbackRef.current = false;
    const callback = pendingUnlockCallbackRef.current;
    pendingUnlockCallbackRef.current = null;

    const delayMs = Platform.OS === 'ios' ? 280 : 50;
    const timer = setTimeout(() => {
      callback();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [modalVisible, isPro, unlockCommitTick]);

  const handleActivatePro = useCallback(() => {
    setIsPro(true);
    handleCompleteUnlock();
  }, [setIsPro, handleCompleteUnlock]);

  const handleDeactivatePro = useCallback(() => {
    setIsPro(false);
  }, [setIsPro]);

  const setVadSensitivity = useCallback((value: SoundDetectionSensitivity) => {
    const normalized = normalizeSensitivity(value);
    setSettingString(VAD_SENSITIVITY_KEY, normalized);
    setVadSensitivityState(normalized);
  }, []);

  const setVadTargetInterval = useCallback((seconds: number) => {
    const normalized = normalizeTargetInterval(seconds);
    setSettingNumber(VAD_TARGET_INTERVAL_KEY, normalized);
    setVadTargetIntervalState(normalized);
  }, []);

  const setVadRepeatPause = useCallback((mode: RepeatPauseMode) => {
    const normalized = normalizeRepeatPause(mode);
    setSettingString(VAD_REPEAT_PAUSE_KEY, normalized);
    setVadRepeatPauseState(normalized);
  }, []);

  const setWaveformWindow = useCallback((value: WaveformWindowOption) => {
    const normalized = normalizeWaveformWindow(String(value));
    setSettingString(VAD_WAVEFORM_WINDOW_KEY, String(normalized));
    setWaveformWindowState(normalized);
  }, []);

  const isAuthenticated = Boolean(authToken && user);

  const authProModalProps = useMemo<AuthProModalProps>(
    () => ({
      visible: modalVisible,
      initialTab: modalInitialTab,
      featureTitle: gateFeatureTitle,
      featureDescription: gateFeatureDescription,
      hasPendingUnlock,
      isPro,
      user,
      isAuthenticated,
      authLoading,
      onClose: closeAuthProModal,
      onActivatePro: handleActivatePro,
      onDeactivatePro: handleDeactivatePro,
      onCompleteUnlock: handleCompleteUnlock,
      onLogin: loginWithEmail,
      onRegister: registerWithEmail,
      onLogout: logout,
      onSyncAccount: syncAccount,
    }),
    [
      modalVisible,
      modalInitialTab,
      gateFeatureTitle,
      gateFeatureDescription,
      hasPendingUnlock,
      isPro,
      user,
      isAuthenticated,
      authLoading,
      closeAuthProModal,
      handleActivatePro,
      handleDeactivatePro,
      handleCompleteUnlock,
      loginWithEmail,
      registerWithEmail,
      logout,
      syncAccount,
    ]
  );

  const value = useMemo<ProContextValue>(
    () => ({
      isPro,
      setIsPro,
      vadSensitivity,
      setVadSensitivity,
      vadTargetInterval,
      setVadTargetInterval,
      vadRepeatPause,
      setVadRepeatPause,
      waveformWindow,
      setWaveformWindow,
      user,
      authToken,
      isAuthenticated,
      authLoading,
      loginWithEmail,
      registerWithEmail,
      logout,
      syncAccount,
      openProGate,
      openAuthModal,
      closeAuthProModal,
      registerInlineAuthHost,
      authProModalProps,
    }),
    [
      isPro,
      setIsPro,
      vadSensitivity,
      setVadSensitivity,
      vadTargetInterval,
      setVadTargetInterval,
      vadRepeatPause,
      setVadRepeatPause,
      waveformWindow,
      setWaveformWindow,
      user,
      authToken,
      isAuthenticated,
      authLoading,
      loginWithEmail,
      registerWithEmail,
      logout,
      syncAccount,
      openProGate,
      openAuthModal,
      closeAuthProModal,
      registerInlineAuthHost,
      authProModalProps,
    ]
  );

  return (
    <ProContext.Provider value={value}>
      {children}
      {inlineAuthHostCount === 0 ? <AuthProModal {...authProModalProps} /> : null}
    </ProContext.Provider>
  );
}

export function usePro(): ProContextValue {
  const ctx = useContext(ProContext);
  if (!ctx) {
    throw new Error('usePro must be used inside ProProvider');
  }
  return ctx;
}
