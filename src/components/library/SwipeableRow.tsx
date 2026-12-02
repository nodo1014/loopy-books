import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Animated,
  PanResponder,
  TouchableOpacity,
  StyleSheet,
  Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';

interface SwipeableRowProps {
  id: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  disabled?: boolean;
  onOptions?: () => void;
  onDelete: () => void;
  children: React.ReactNode;
  optionLabel?: string;
  optionIconName?: keyof typeof Ionicons.glyphMap;
  optionBgColor?: string;
  isFavorite?: boolean;
}

const ACTION_WIDTH = 140; // 옵션/즐겨찾기(70) + 삭제(70)

export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  id: _id,
  isOpen,
  onOpen,
  onClose,
  disabled = false,
  onOptions,
  onDelete,
  children,
  optionLabel = '옵션',
  optionIconName,
  optionBgColor,
  isFavorite = false,
}) => {
  const { colors, isDark } = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));

  // ⭐️ 튕김(바운스) 없는 부드러운 감속 열기 애니메이션
  const animateOpen = useCallback(() => {
    Animated.timing(translateX, {
      toValue: -ACTION_WIDTH,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateX]);

  // ⭐️ 튕김(바운스) 없는 부드러운 감속 닫기 애니메이션
  const animateClose = useCallback(() => {
    Animated.timing(translateX, {
      toValue: 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateX]);

  const handleClose = useCallback(() => {
    animateClose();
    onClose();
  }, [animateClose, onClose]);

  useEffect(() => {
    if (!isOpen) {
      animateClose();
    } else {
      animateOpen();
    }
  }, [isOpen, animateClose, animateOpen]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // ⭐️ 열려 있을 때 앞쪽 카드를 탭하면 제스처를 가로채서 닫음
        onStartShouldSetPanResponder: () => {
          return isOpen;
        },
        onMoveShouldSetPanResponder: (_, gestureState) => {
          if (disabled) return false;
          // ⭐️ 상하 스크롤 시 좌우로 헛돌거나 미끌거리지 않도록 확실한 수평 제스처만 캡처
          // 수평 이동 14px 이상 & 수평이 수직보다 2배 이상 클 때만 스와이프 동작
          return (
            Math.abs(gestureState.dx) > 14 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 2.0
          );
        },
        onPanResponderTerminationRequest: (_, gestureState) => {
          // 상하 스크롤 의도가 더 커지면 스크롤뷰에 부드럽게 제어권 양보
          return Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
        },
        onPanResponderGrant: () => {
          if (isOpen) {
            handleClose();
          }
        },
        onPanResponderMove: (_, gestureState) => {
          if (isOpen) {
            // 이미 열려 있을 때: 오른쪽으로 밀어 닫는 방향 제스처
            const newX = Math.min(0, Math.max(-ACTION_WIDTH - 20, -ACTION_WIDTH + gestureState.dx));
            translateX.setValue(newX);
          } else {
            // 닫혀 있을 때: 왼쪽으로 당기는 제스처
            const newX = Math.min(0, Math.max(-ACTION_WIDTH - 20, gestureState.dx));
            translateX.setValue(newX);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (isOpen) {
            // 이미 열려 있던 상태에서 오른쪽으로 살짝이라도 밀었으면 닫기
            if (gestureState.dx > 18 || gestureState.vx > 0.2) {
              handleClose();
            } else {
              // 여전히 열린 위치 고정
              animateOpen();
            }
          } else {
            // 닫혀 있던 상태에서 짧은 슬라이드(-18px)나 가벼운 튕김 발생 시 열기
            const shouldOpen = gestureState.dx < -18 || gestureState.vx < -0.2;
            if (shouldOpen) {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              animateOpen();
              onOpen();
            } else {
              handleClose();
            }
          }
        },
        onPanResponderTerminate: () => {
          if (isOpen) {
            animateOpen();
          } else {
            animateClose();
          }
        },
      }),
    [disabled, handleClose, animateClose, animateOpen, isOpen, onOpen, translateX]
  );

  const handleOptionsPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    animateClose();
    onClose();
    onOptions?.();
  };

  const handleDeletePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    animateClose();
    onClose();
    onDelete();
  };

  return (
    <View style={styles.container}>
      {/* ── 뒤쪽 액션 버튼 영역 (우측 정렬) ── */}
      <View
        style={[
          styles.actionsContainer,
          {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        {/* 1. 옵션 / 즐겨찾기 버튼 */}
        {onOptions && (
          <TouchableOpacity
            style={[
              styles.actionBtn,
              {
                backgroundColor:
                  optionBgColor ||
                  (optionLabel === '즐겨찾기'
                    ? (isFavorite ? (isDark ? '#d97706' : '#eab308') : (isDark ? '#3f3f46' : '#64748b'))
                    : (isDark ? '#334155' : '#64748b')),
              },
            ]}
            onPress={handleOptionsPress}
            activeOpacity={0.7}
          >
            <Ionicons
              name={
                optionIconName ||
                (optionLabel === '즐겨찾기'
                  ? (isFavorite ? 'star' : 'star-outline')
                  : 'ellipsis-horizontal')
              }
              size={19}
              color="#ffffff"
            />
            <Text style={styles.actionText} numberOfLines={1}>
              {optionLabel}
            </Text>
          </TouchableOpacity>
        )}

        {/* 2. 삭제 버튼 */}
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: '#ef4444' }]}
          onPress={handleDeletePress}
          activeOpacity={0.7}
        >
          <Ionicons name="trash" size={19} color="#ffffff" />
          <Text style={styles.actionText}>삭제</Text>
        </TouchableOpacity>
      </View>

      {/* ── 앞쪽 콘텐츠 영역 (슬라이드 애니메이션) ── */}
      <Animated.View
        style={[
          styles.frontContent,
          {
            backgroundColor: colors.background,
            transform: [{ translateX }],
          },
        ]}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    width: '100%',
    overflow: 'hidden',
  },
  actionsContainer: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: ACTION_WIDTH,
    flexDirection: 'row',
    alignItems: 'stretch',
    zIndex: 1,
  },
  actionBtn: {
    width: 70,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    marginTop: 4,
  },
  frontContent: {
    width: '100%',
    zIndex: 2,
  },
});
