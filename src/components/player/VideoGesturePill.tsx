import React, { useState, useRef, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useGestureFeedbackListeners } from '../../hooks/player/usePlayerGesturePanResponder';

export interface ActionPillData {
  icon?: any;
  title: string;
  accentColor?: string;
}

export interface SpeedPillData {
  label: string;
  icon: any;
}

export interface ToastPillData {
  message: string;
  icon?: string;
}

export interface VideoGesturePillProps {
  toastData?: ToastPillData | null;
  toastAnim?: Animated.Value;
  overrideSpeed?: number | null;
  isLandscape?: boolean;
  safeAreaTop?: number;
  /** 외부 주입 제스처 피드백 (하위 호환) */
  centerPill?: ActionPillData | null;
  pillFadeAnim?: Animated.Value;
  speedHud?: SpeedPillData | null;
  speedHudFadeAnim?: Animated.Value;
}

/**
 * ⭐️ 플레이어 최상단 헤더 중앙 일체형 알림 배너
 * 구간이동, 배속 변경(0.8x / 1.5x / 2.0x), 스마트핏 및 자막 토스트 등
 * 모든 플레이어 알림 배너를 영상 위 최상단 헤더 중앙에 일괄 고정 표시합니다.
 */
export const VideoGesturePill: React.FC<VideoGesturePillProps> = ({
  toastData,
  toastAnim,
  overrideSpeed,
  isLandscape = false,
  safeAreaTop = 0,
  centerPill: propCenterPill,
  pillFadeAnim: propPillFadeAnim,
  speedHud: propSpeedHud,
  speedHudFadeAnim: propSpeedHudFadeAnim,
}) => {
  // 내부 제스처 피드백 상태 (이벤트 버스 연동)
  const [internalCenterPill, setInternalCenterPill] = useState<ActionPillData | null>(null);
  const [internalPillFadeAnim] = useState(() => new Animated.Value(0));
  const pillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [internalSpeedHud, setInternalSpeedHud] = useState<SpeedPillData | null>(null);
  const [internalSpeedHudFadeAnim] = useState(() => new Animated.Value(0));

  // 전역 제스처 버스 구독 (구간이동, 제스처 배속 등)
  useGestureFeedbackListeners(
    useCallback(
      (pill) => {
        if (!pill) {
          setInternalCenterPill(null);
          return;
        }
        setInternalCenterPill(pill);
        internalPillFadeAnim.stopAnimation();
        internalPillFadeAnim.setValue(1);
        if (pillTimerRef.current) clearTimeout(pillTimerRef.current);

        pillTimerRef.current = setTimeout(() => {
          Animated.timing(internalPillFadeAnim, {
            toValue: 0,
            duration: 180,
            useNativeDriver: true,
          }).start(() => {
            setInternalCenterPill(null);
            pillTimerRef.current = null;
          });
        }, 750);
      },
      [internalPillFadeAnim]
    ),
    useCallback(
      (speed) => {
        setInternalSpeedHud(speed);
        if (speed) {
          internalSpeedHudFadeAnim.setValue(1);
        } else {
          Animated.timing(internalSpeedHudFadeAnim, {
            toValue: 0,
            duration: 150,
            useNativeDriver: true,
          }).start(() => {
            setInternalSpeedHud(null);
          });
        }
      },
      [internalSpeedHudFadeAnim]
    )
  );

  // 1. 배속 HUD 데이터 및 애니메이션 합성 (overrideSpeed 우선)
  const isOverrideActive = overrideSpeed !== undefined && overrideSpeed !== null && overrideSpeed > 0;
  const activeSpeedHud: SpeedPillData | null = isOverrideActive
    ? {
        label: `${overrideSpeed}x`,
        icon: (overrideSpeed ?? 1.0) < 1.0 ? 'play' : 'play-forward',
      }
    : propSpeedHud || internalSpeedHud;

  const effectiveSpeedFadeAnim = propSpeedHudFadeAnim || internalSpeedHudFadeAnim;

  useEffect(() => {
    if (isOverrideActive) {
      effectiveSpeedFadeAnim.setValue(1);
    } else if (!propSpeedHud && !internalSpeedHud) {
      Animated.timing(effectiveSpeedFadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
  }, [isOverrideActive, propSpeedHud, internalSpeedHud, effectiveSpeedFadeAnim]);

  // 2. 제스처 순간 액션 피드백 (구간이동, 재생/일시정지 등)
  const activeCenterPill = propCenterPill || internalCenterPill;
  const effectivePillFadeAnim = propPillFadeAnim || internalPillFadeAnim;

  // ⭐️ 영상 위 최상단 헤더 중앙 위치 오프셋:
  // - 세로모드: PlayerTopBar(44pt)의 정확한 수직 정중앙 (safeAreaTop + (44 - 26) / 2 = safeAreaTop + 9pt)
  // - 가로모드 (풀스크린): 노치/세이프에리어 아래 상단 중앙
  const topOffset = isLandscape ? Math.max(safeAreaTop, 12) + 6 : safeAreaTop + 9;

  return (
    <View
      style={[styles.pillContainer, { top: topOffset }]}
      pointerEvents="none"
    >
      {/* 🚀 1. 배속 캡슐 (2.0x 고속, 0.8x 정밀 청취 등) */}
      {activeSpeedHud && (
        <Animated.View style={{ opacity: effectiveSpeedFadeAnim }}>
          <View style={styles.speedHudPill}>
            <Ionicons name={activeSpeedHud.icon} size={13} color="#ffffff" />
            <Text style={styles.speedHudText}>{activeSpeedHud.label}</Text>
          </View>
        </Animated.View>
      )}

      {/* ⭐️ 2. 제스처 액션 순간 피드백 캡슐 (구간이동: 이전 문장, 다음 문장, 다시듣기, 북마크 등) */}
      {!activeSpeedHud && activeCenterPill && (
        <Animated.View style={{ opacity: effectivePillFadeAnim }}>
          <View
            style={[
              styles.pillGlass,
              activeCenterPill.accentColor ? { borderColor: `${activeCenterPill.accentColor}66` } : null,
            ]}
          >
            {activeCenterPill.icon ? (
              <Ionicons
                name={activeCenterPill.icon}
                size={13}
                color={activeCenterPill.accentColor || 'rgba(255, 255, 255, 0.95)'}
              />
            ) : null}
            <Text
              style={[
                styles.pillTitle,
                activeCenterPill.accentColor ? { color: activeCenterPill.accentColor } : null,
              ]}
              numberOfLines={1}
            >
              {activeCenterPill.title}
            </Text>
          </View>
        </Animated.View>
      )}

      {/* 🔔 3. 일반 알림 토스트 캡슐 (스마트핏 토글, 자막 모드 전환 등) */}
      {!activeSpeedHud && !activeCenterPill && toastData && toastAnim && (
        <Animated.View style={{ opacity: toastAnim }}>
          <View style={styles.pillGlass}>
            {toastData.icon ? (
              toastData.icon.startsWith('fit-to-screen') || toastData.icon.startsWith('closed-caption') ? (
                <MaterialCommunityIcons
                  name={toastData.icon as any}
                  size={13}
                  color="rgba(255, 255, 255, 0.95)"
                />
              ) : (
                <Ionicons
                  name={toastData.icon as any}
                  size={13}
                  color="rgba(255, 255, 255, 0.95)"
                />
              )
            ) : null}
            <Text style={styles.pillTitle} numberOfLines={1}>
              {toastData.message}
            </Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  pillContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  pillGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 22, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999, // ⭐️ Capsule / Pill 표준 코너 라운딩
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    maxWidth: '85%',
  },
  pillTitle: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  speedHudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 22, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999, // ⭐️ Capsule / Pill 표준 코너 라운딩
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  speedHudText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
