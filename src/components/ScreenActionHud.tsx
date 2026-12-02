import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, Animated } from 'react-native';
import { useGlobalStatus, ScreenHudMessage } from '../services/globalStatus';

export interface ScreenActionHudProps {
  isShorts?: boolean;
  bottomOffset?: number; // ⭐️ 하단 주소창 배치 시 추가 상향 오프셋
}

interface ScreenActionHudItemProps {
  message: ScreenHudMessage;
}

const ScreenActionHudItem: React.FC<ScreenActionHudItemProps> = ({ message }) => {
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [translateYAnim] = useState(() => new Animated.Value(4));

  useEffect(() => {
    // 1. YouTube 스타일 빠른 페이드인 & 미세 슬라이드업
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true
      }),
      Animated.timing(translateYAnim, {
        toValue: 0,
        duration: 90,
        useNativeDriver: true
      })
    ]).start();

    // 2. 자동 소멸 직전 부드러운 페이드아웃
    const dismissMs = message.autoDismissMs || 1400;
    const fadeOutDelay = Math.max(200, dismissMs - 180);
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true
        }),
        Animated.timing(translateYAnim, {
          toValue: 3,
          duration: 180,
          useNativeDriver: true
        })
      ]).start();
    }, fadeOutDelay);

    return () => clearTimeout(timer);
  }, [message, opacityAnim, translateYAnim]);

  return (
    <Animated.View
      style={[
        styles.hudCapsule,
        {
          opacity: opacityAnim,
          transform: [{ translateY: translateYAnim }]
        }
      ]}
    >
      <View style={styles.contentColumn}>
        <Text style={styles.hudTitleText}>{message.text}</Text>
        {message.subText ? (
          <Text style={styles.hudSubText}>{message.subText}</Text>
        ) : null}
      </View>
    </Animated.View>
  );
};

ScreenActionHudItem.displayName = 'ScreenActionHudItem';

export const ScreenActionHud: React.FC<ScreenActionHudProps> = ({
  bottomOffset = 0
}) => {
  const { hudMessage } = useGlobalStatus();

  if (!hudMessage) return null;

  // ⭐️ 이 HUD는 플레이바 오버레이 내부에 렌더링되므로 bottom:100%가 이미 플레이바 위를 가리킵니다.
  //    (예전에는 playbar 높이를 한 번 더 더해 화면 위쪽으로 과도하게 떠 있었습니다)
  const totalOffset = (bottomOffset || 0) + 7;

  return (
    <View
      style={[
        styles.hudOverlay,
        {
          marginBottom: totalOffset
        }
      ]}
      pointerEvents="none"
    >
      <ScreenActionHudItem key={hudMessage.id} message={hudMessage} />
    </View>
  );
};

ScreenActionHud.displayName = 'ScreenActionHud';

const styles = StyleSheet.create({
  hudOverlay: {
    position: 'absolute',
    bottom: '100%', // ⭐️ 하단 독 / 플레이바 바로 위에 밀착
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999999, // 최상위 오버레이
    elevation: 25
  },
  hudCapsule: {
    backgroundColor: '#282828', // ⭐️ 유튜브 고유 불투명 다크 그레이 스낵바
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10, // 유튜브 기본 스낵바 둥글기
    borderWidth: 1,
    borderColor: '#3f3f46',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    elevation: 8,
    maxWidth: '92%'
  },
  contentColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1
  },
  hudTitleText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    color: '#f4f4f5',
    textAlign: 'center',
    letterSpacing: -0.2
  },
  hudSubText: {
    fontSize: 11.5,
    fontWeight: '500',
    lineHeight: 16,
    color: '#d4d4d8',
    textAlign: 'center',
    letterSpacing: -0.1,
    marginTop: 2
  }
});
