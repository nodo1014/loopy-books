/* eslint-disable react-hooks/refs, react-hooks/immutability */
import { useRef, useCallback, useEffect } from 'react';
import {
  Animated,
  PanResponder,
  useWindowDimensions,
  Platform,
  Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

export interface UseTrackmarkSheetPanOptions {
  visible: boolean;
  onClose: () => void;
}

// ⭐️ 사용자가 조정한 트랙마크 시트 높이 비율 (모달을 닫았다 다시 열어도 위치 유지)
interface TrackmarkPersistentStore {
  lastUserSettledHeight: number | null;
}

const trackmarkSheetStore: TrackmarkPersistentStore = {
  lastUserSettledHeight: null,
};

export function useTrackmarkSheetPan({
  visible,
  onClose,
}: UseTrackmarkSheetPanOptions) {
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // ─────────────────────────────────────────────────────────────
  // 1. 주요 높이 경계값 계산 — 스마트핏 ↔ 전체화면 2-Tier 스냅 체계
  //
  //  [전체화면]  ↑ maxHeight
  //  ──────── midFullFirst (중간 분기선: 이상이면 전체화면, 미만이면 스마트핏)
  //  [스마트핏]  ↑ firstDockHeight  ← 초기 오픈 위치 (SmartFit 4:3 가로 영상 하단 끝선)
  //  ──────── dismissThreshold (firstDockHeight - 50: 이하로 내리면 닫힘)
  //  [닫힘]
  // ─────────────────────────────────────────────────────────────
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? 24 : 12);
  const maxHeight = windowHeight - topInset - 4; // 전체화면 커버

  // ⭐️ 1차 고정 (초기값): SmartFit(4:3) 가로 영상 하단 끝선 위치 — 약 507pt
  const smartFitVideoHeight = Math.round(windowWidth * 0.75);
  const firstDockHeight = Math.max(
    380,
    windowHeight - (insets.top + smartFitVideoHeight)
  );

  // ⭐️ 스마트핏과 전체화면의 중간 분기선 (위치 스냅용)
  const midFullFirst = Math.round((maxHeight + firstDockHeight) / 2);

  // ⭐️ 닫힘 임계점: 스마트핏 높이에서 50pt만 내려도 시원하게 닫힘
  const dismissThreshold = Math.max(160, firstDockHeight - 50);

  // ⭐️ 전체화면 판별 기준선 (70% 이상)
  const fullSnapThreshold = Math.round(windowHeight * 0.70);

  // 초기 열림 높이 (기억된 사용자 높이가 있으면 우선, 없으면 스마트핏 1차 고정)
  const initialTargetHeight = trackmarkSheetStore.lastUserSettledHeight !== null
    ? Math.max(dismissThreshold + 40, Math.min(maxHeight, trackmarkSheetStore.lastUserSettledHeight))
    : firstDockHeight;

  const heightAnim = useRef(new Animated.Value(initialTargetHeight)).current;
  const currentHeightRef = useRef<number>(initialTargetHeight);
  // ⭐️ 시트 고정 단계 추적
  type SheetDockStage = 'fullscreen' | 'first' | 'second' | 'third';
  const currentStageRef = useRef<SheetDockStage>('first');
  // ⭐️ 첫 렌더링 순간 화면에 시트가 번쩍 노출되는 플리커(깜빡임)를 원천 차단하기 위해 화면 바닥 아래로 초기화
  const dragTranslateY = useRef(new Animated.Value(windowHeight || 800)).current;

  useEffect(() => {
    const id = heightAnim.addListener(({ value }) => {
      currentHeightRef.current = value;
    });
    return () => heightAnim.removeListener(id);
  }, [heightAnim]);

  // 2. 닫기 애니메이션 (네이티브 드라이버 기반 부드러운 슬라이드 다운 & Fail-safe 보장)
  const isClosingRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClose = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    currentStageRef.current = 'first';
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    // ⭐️ 닫힐 때 시트 높이를 초기화하여 다음 오픈 시 1차 고정(초기값)으로 복귀
    trackmarkSheetStore.lastUserSettledHeight = null;

    let closed = false;
    const triggerClose = () => {
      if (!closed) {
        closed = true;
        isClosingRef.current = false;
        if (closeTimerRef.current) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        onClose();
      }
    };

    // ⭐️ 화면 바닥 아래로 완전히 밀어내어 중간 끊김 방지
    const curH = currentHeightRef.current || initialTargetHeight;
    const targetDismissY = Math.max(curH + 100, windowHeight || 800);

    // ⭐️ 뚝 떨어지지 않고 부드러운 감속(Cubic Out) 슬라이드 다운
    Animated.timing(dragTranslateY, {
      toValue: targetDismissY,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      triggerClose();
    });

    // Fail-safe: 애니메이션 프레임 드랍으로 콜백 지연 시에도 280ms 후 강제 닫힘 보장
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(triggerClose, 280);
  }, [dragTranslateY, initialTargetHeight, onClose, windowHeight]);

  // 3. 열릴 때 슬라이드 업 & 상태 동기화 (네이티브 드라이버로 프레임 드랍 없이 100% 즉시 솟아오름)
  const prevVisibleRef = useRef<boolean>(false);
  useEffect(() => {
    if (visible) {
      if (!prevVisibleRef.current) {
        isClosingRef.current = false;
        currentStageRef.current = 'first';

        const target = trackmarkSheetStore.lastUserSettledHeight !== null
          ? Math.max(dismissThreshold + 40, Math.min(maxHeight, trackmarkSheetStore.lastUserSettledHeight))
          : firstDockHeight;

        // ⭐️ 높이는 온전한 크기로 즉시 배치하여 FlatList 레이아웃 재계산 렉 원천 차단
        heightAnim.setValue(target);
        currentHeightRef.current = target;

        // ⭐️ 바닥 아래에서 위로 솟아오르는 슬라이드 업은 네이티브 UI 스레드에서 즉시 실행!
        dragTranslateY.setValue(target);

        Animated.spring(dragTranslateY, {
          toValue: 0,
          damping: 26,
          stiffness: 260,
          useNativeDriver: true,
        }).start();
      }
    } else {
      isClosingRef.current = false;
      currentStageRef.current = 'first';
      // ⭐️ 백드롭 탭이나 외부 상태로 닫힐 때도 확실하게 위치 초기화!
      trackmarkSheetStore.lastUserSettledHeight = null;
      dragTranslateY.setValue(windowHeight || 800);
    }
    prevVisibleRef.current = visible;
  }, [visible, firstDockHeight, maxHeight, dismissThreshold, heightAnim, dragTranslateY, windowHeight]);

  // ⭐️ 컴포넌트 unmount 시 정리
  useEffect(() => {
    return () => {
      isClosingRef.current = false;
      prevVisibleRef.current = false;
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  // 4. 스냅 토글 (그랩 핸들 탭: 스마트핏 1차 고정 ↔ 전체화면 상호 전환)
  const handleToggleExpand = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const cur = currentHeightRef.current;
    const isNearFull = cur >= fullSnapThreshold - 20;
    const nextTarget = isNearFull ? firstDockHeight : maxHeight;

    trackmarkSheetStore.lastUserSettledHeight = nextTarget;
    Animated.spring(heightAnim, {
      toValue: nextTarget,
      damping: 22,
      stiffness: 260,
      useNativeDriver: false,
    }).start();
  }, [heightAnim, maxHeight, firstDockHeight, fullSnapThreshold]);

  // 5. 드래그 제스처 핸들러 (PanResponder - 스마트핏 ↔ 전체화면 2-Tier 관성 스냅)
  const dragStartHeightRef = useRef<number>(initialTargetHeight);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 3,
      onPanResponderGrant: () => {
        heightAnim.stopAnimation();
        dragTranslateY.stopAnimation();
        dragStartHeightRef.current = currentHeightRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const startH = dragStartHeightRef.current;
        const rawNextHeight = startH - gesture.dy;

        // 전체화면 위로 초과 드래그 시 고무줄 탄성 저항
        if (rawNextHeight > maxHeight) {
          const overDrag = rawNextHeight - maxHeight;
          heightAnim.setValue(maxHeight + Math.sqrt(overDrag) * 2.5);
          return;
        }

        // 그 외: 손가락 움직임 1:1 자유 연속 반영
        heightAnim.setValue(Math.max(40, rawNextHeight));
      },
      onPanResponderRelease: (_, gesture) => {
        const { dy, vy } = gesture;
        const curHeight = currentHeightRef.current;
        const startHeight = dragStartHeightRef.current;
        // ⭐️ 시작점이 초기위치(스마트핏)보다 높은 상태(전체화면 쪽)인지 판별
        const isFromUpper = startHeight > firstDockHeight + 25;

        // ── 1) 단순 미세 탭 (6pt 이내 움직임) ➔ 스마트핏 ↔ 전체화면 즉시 토글 ──
        if (Math.abs(dy) <= 6 && Math.abs(gesture.dx) <= 6) {
          handleToggleExpand();
          return;
        }

        // ── 2) 관성 플릭 (속도 vy 또는 이동거리 dy 기반 방향성 스냅) ──
        // vy < -0.25 또는 dy < -30 : ⬆️ 상향 플릭 ➔ 어디서든 단번에 전체화면으로 촥! 확대
        // vy > 0.25 또는 dy > 30   : ⬇️ 하향 플릭
        if (Math.abs(vy) > 0.25 || Math.abs(dy) > 30) {
          if (vy < -0.25 || dy < -30) {
            // ⬆️ 위로 튕기기 (상향 관성) ➔ 어디서든 단번에 전체화면으로 촥! 확대
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            trackmarkSheetStore.lastUserSettledHeight = maxHeight;
            Animated.spring(heightAnim, {
              toValue: maxHeight,
              damping: 22,
              stiffness: 260,
              useNativeDriver: false,
            }).start();
            return;
          }

          if (vy > 0.25 || dy > 30) {
            // ⬇️ 아래로 튕기기 (하향 관성)
            if (isFromUpper) {
              // ⭐️ 전체화면 등 상단에서 내릴 때는 세게 던지더라도 아예 닫히지 않고,
              // 반드시 초기위치(스마트핏)에 한 번 안전하게 걸려서 멈춤!
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              trackmarkSheetStore.lastUserSettledHeight = firstDockHeight;
              Animated.spring(heightAnim, {
                toValue: firstDockHeight,
                damping: 22,
                stiffness: 260,
                useNativeDriver: false,
              }).start();
              return;
            }

            // 초기위치(스마트핏) 또는 그 이하 위치에서 아래로 튕김 ➔ 단번에 즉시 닫힘!
            handleClose();
            return;
          }
        }

        // ── 3) 천천히 드래그 후 손 뗌 (현재 높이 curHeight 기반 존 스냅) ──
        // A. 전체화면 등 상단에서 끌어내린 경우: 반드시 초기위치(스마트핏)에 한 번 걸림!
        if (isFromUpper) {
          if (curHeight >= midFullFirst) {
            // 중간선 이상에 머물렀으면 ➔ 전체화면 유지
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            trackmarkSheetStore.lastUserSettledHeight = maxHeight;
            Animated.spring(heightAnim, {
              toValue: maxHeight,
              damping: 22,
              stiffness: 260,
              useNativeDriver: false,
            }).start();
            return;
          }

          // 중간선 아래로 내렸으면 ➔ 초기위치(스마트핏)에 안전하게 안착
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          trackmarkSheetStore.lastUserSettledHeight = firstDockHeight;
          Animated.spring(heightAnim, {
            toValue: firstDockHeight,
            damping: 22,
            stiffness: 260,
            useNativeDriver: false,
          }).start();
          return;
        }

        // B. 초기위치(스마트핏)에서 아래로 50pt 이상 내렸으면 ➔ 미련 없이 즉시 닫힘
        if (curHeight < dismissThreshold) {
          handleClose();
          return;
        }

        // C. 초기위치에서 전체화면 중간 이상으로 올렸으면 ➔ 전체화면 스냅
        if (curHeight >= midFullFirst) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          trackmarkSheetStore.lastUserSettledHeight = maxHeight;
          Animated.spring(heightAnim, {
            toValue: maxHeight,
            damping: 22,
            stiffness: 260,
            useNativeDriver: false,
          }).start();
          return;
        }

        // D. 그 외 (스마트핏 주변) ➔ 스마트핏으로 쫀득하게 안착
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        trackmarkSheetStore.lastUserSettledHeight = firstDockHeight;
        Animated.spring(heightAnim, {
          toValue: firstDockHeight,
          damping: 22,
          stiffness: 260,
          useNativeDriver: false,
        }).start();
      },
      onPanResponderTerminate: () => {
        // 제스처 가로채기 시: 스마트핏 위치로 안전 복귀
        Animated.spring(heightAnim, {
          toValue: trackmarkSheetStore.lastUserSettledHeight ?? firstDockHeight,
          damping: 22,
          stiffness: 260,
          useNativeDriver: false,
        }).start();
      },
    })
  ).current;

  return {
    heightAnim,
    dragTranslateY,
    panResponder,
    handleClose,
    handleToggleExpand,
    maxHeight,
    firstDockHeight,
    fullSnapThreshold,
  };
}
