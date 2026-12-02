/**
 * GlobalStatusBar — 앱 전체 백그라운드 작업 진행 상황 표시 시스템
 *
 * 고정 높이 슬롯을 항상 확보하여 메시지가 나타나도 레이아웃이 움직이지 않음.
 * 번역 진행, 자막 로딩, 기타 백그라운드 작업 모두 이 채널을 사용.
 *
 * 사용법:
 *   1. App 최상단에서 <GlobalStatusProvider> 로 감싸기
 *   2. SafeAreaView 내부 원하는 위치에 <AppStatusBar /> 배치
 *   3. 어디서든 useGlobalStatus().setStatus({ text, level }) 호출
 */
import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StyleProp, ViewStyle, TextStyle } from 'react-native';

export type StatusLevel = 'info' | 'success' | 'warning' | 'error';

export interface GlobalStatusMessage {
  text: string;
  level?: StatusLevel;
  /** 자동 사라짐 ms (없으면 수동 해제까지 유지) */
  autoDismissMs?: number;
  onPress?: () => void;
}

export interface ScreenHudMessage {
  id: number;
  text: string;
  subText?: string;
  autoDismissMs?: number;
}

interface GlobalStatusContextValue {
  message: GlobalStatusMessage | null;
  setStatus: (msg: GlobalStatusMessage | null) => void;
  clearStatus: () => void;
  hudMessage: ScreenHudMessage | null;
  showHud: (text: string, subText?: string, autoDismissMs?: number) => void;
  hideHud: () => void;
}

const GlobalStatusContext = createContext<GlobalStatusContextValue>({
  message: null,
  setStatus: () => {},
  clearStatus: () => {},
  hudMessage: null,
  showHud: () => {},
  hideHud: () => {},
});

export function useGlobalStatus() {
  return useContext(GlobalStatusContext);
}

// ─── Provider ────────────────────────────────────────────────────────────────

interface ProviderProps {
  children: React.ReactNode;
}

export function GlobalStatusProvider({ children }: ProviderProps) {
  const [message, setMessage] = useState<GlobalStatusMessage | null>(null);
  const autoDismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ⭐️ 화면 중앙/상단 플로팅 액션 HUD 메시지 (반복, 구간이동, 자막 등 실시간 피드백)
  const [hudMessage, setHudMessage] = useState<ScreenHudMessage | null>(null);
  const hudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStatus = useCallback((msg: GlobalStatusMessage | null) => {
    if (autoDismissTimer.current) {
      clearTimeout(autoDismissTimer.current);
      autoDismissTimer.current = null;
    }
    // ⭐️ 렌더 도중 setState 충돌 방지를 위해 다음 틱으로 스케줄링
    setTimeout(() => {
      setMessage(msg);
      if (msg?.autoDismissMs) {
        autoDismissTimer.current = setTimeout(() => {
          setMessage(null);
        }, msg.autoDismissMs);
      }
    }, 0);
  }, []);

  const clearStatus = useCallback(() => {
    if (autoDismissTimer.current) {
      clearTimeout(autoDismissTimer.current);
      autoDismissTimer.current = null;
    }
    setTimeout(() => {
      setMessage(null);
    }, 0);
  }, []);

  const showHud = useCallback((text: string, subText?: string, autoDismissMs = 1300) => {
    if (hudTimerRef.current) {
      clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
    setTimeout(() => {
      setHudMessage({
        id: Date.now(),
        text,
        subText,
        autoDismissMs
      });
      hudTimerRef.current = setTimeout(() => {
        setHudMessage(null);
      }, autoDismissMs);
    }, 0);
  }, []);

  const hideHud = useCallback(() => {
    if (hudTimerRef.current) {
      clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
    setTimeout(() => {
      setHudMessage(null);
    }, 0);
  }, []);

  return (
    <GlobalStatusContext.Provider value={{ message, setStatus, clearStatus, hudMessage, showHud, hideHud }}>
      {children}
    </GlobalStatusContext.Provider>
  );
}

// ─── 고정 높이 상태 바 컴포넌트 ─────────────────────────────────────────────
// App의 SafeAreaView 내부, 컨트롤 영역 바로 아래(또는 위)에 배치.
// 내용이 없어도 HEIGHT만큼 공간을 항상 확보 → 컨트롤 영역이 절대 움직이지 않음.

export const GLOBAL_STATUS_BAR_HEIGHT = 18; // px

const LEVEL_COLORS: Record<StatusLevel, string> = {
  info: '#6b7280',
  success: '#22c55e',
  warning: '#f59e0b',
  error: '#ef4444',
};

export function AppStatusBar({
  style,
  textStyle
}: {
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
} = {}) {
  const { message } = useGlobalStatus();
  const color = message?.level ? LEVEL_COLORS[message.level] : LEVEL_COLORS.info;

  return (
    <View style={[styles.slot, style]}>
      {message ? (
        message.onPress ? (
          <TouchableOpacity onPress={message.onPress} activeOpacity={0.7} style={styles.inner}>
            <Text style={[styles.text, { color }, textStyle]} numberOfLines={1}>
              {message.text}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.inner}>
            <Text style={[styles.text, { color }, textStyle]} numberOfLines={1}>
              {message.text}
            </Text>
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    height: GLOBAL_STATUS_BAR_HEIGHT,
    width: '100%',
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: 14,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: {
    fontSize: 10.5,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
});
