/* eslint-disable react-hooks/refs, react-hooks/purity */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  FlatList,
  FlatListProps,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../context/PlayerContext';
import { useTheme } from '../context/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';
import { MiniPlayer } from './MiniPlayer';

interface ScrollBridge {
  setAtTop: (atTop: boolean) => void;
  dismissSheet: () => void;
}

const BottomSheetScrollContext = createContext<ScrollBridge | null>(null);

function useBottomSheetScrollBridge<
  T extends Pick<ScrollViewProps, 'onScroll' | 'onScrollEndDrag' | 'scrollEventThrottle'>,
>(props: T) {
  const bridge = useContext(BottomSheetScrollContext);
  const { onScroll, onScrollEndDrag, scrollEventThrottle } = props;

  useEffect(() => {
    bridge?.setAtTop(true);
    return () => {
      bridge?.setAtTop(true);
    };
  }, [bridge]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      bridge?.setAtTop(e.nativeEvent.contentOffset.y <= 2);
      onScroll?.(e);
    },
    [bridge, onScroll]
  );

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (e.nativeEvent.contentOffset.y <= -48) {
        bridge?.dismissSheet();
      }
      onScrollEndDrag?.(e);
    },
    [bridge, onScrollEndDrag]
  );

  return {
    scrollEventThrottle: scrollEventThrottle ?? 16,
    onScroll: handleScroll,
    onScrollEndDrag: handleScrollEndDrag,
  };
}

export function BottomSheetScrollView(props: ScrollViewProps) {
  const scrollProps = useBottomSheetScrollBridge(props);
  return <ScrollView {...props} {...scrollProps} />;
}

export function BottomSheetFlatList<T>(props: FlatListProps<T>) {
  const scrollProps = useBottomSheetScrollBridge(props);
  return <FlatList {...props} {...scrollProps} />;
}

interface BottomSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  tall?: boolean;
  headerRight?: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}

export function BottomSheet({
  visible,
  title,
  subtitle,
  onClose,
  tall = false,
  headerRight,
  overlay,
  children,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const { setPlayerExpanded } = usePlayer();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isWide = windowWidth >= 600;

  const [translateY] = useState(() => new Animated.Value(0));
  const sheetHeightRef = useRef(Math.round(windowHeight * 0.75));
  const hasOverlayRef = useRef(false);
  const closingRef = useRef(false);
  const latestOnCloseRef = useRef(onClose);

  useLayoutEffect(() => {
    hasOverlayRef.current = Boolean(overlay);
  });
  useLayoutEffect(() => {
    latestOnCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    if (visible) {
      closingRef.current = false;
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const dismissSheet = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const targetY = Math.max(sheetHeightRef.current, windowHeight * 0.65, 360);
    Animated.timing(translateY, {
      toValue: targetY,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      closingRef.current = false;
      latestOnCloseRef.current();
    });
  }, [windowHeight, translateY]);

  const springBack = useCallback(() => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 0,
      speed: 22,
    }).start();
  }, [translateY]);

  const dismissSheetRef = useRef(dismissSheet);
  const springBackRef = useRef(springBack);
  useLayoutEffect(() => {
    dismissSheetRef.current = dismissSheet;
  });
  useLayoutEffect(() => {
    springBackRef.current = springBack;
  });

  // 핸들바 전용 PanResponder: 터치(탭) 시 닫기 + 아래로 스와이프/드래그 시 닫기
  const grabberTouchRef = useRef({ time: 0, x: 0, y: 0 });

  const grabberPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) => {
          return Math.abs(g.dy) > 2 || Math.abs(g.dx) > 2;
        },
        onMoveShouldSetPanResponderCapture: () => false,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, g) => {
          grabberTouchRef.current = {
            time: Date.now(),
            x: g.x0,
            y: g.y0,
          };
        },
        onPanResponderMove: (_, g) => {
          if (closingRef.current || hasOverlayRef.current) return;
          if (g.dy > 0) {
            translateY.setValue(g.dy);
          } else {
            translateY.setValue(g.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, g) => {
          if (closingRef.current) return;
          const elapsed = Date.now() - grabberTouchRef.current.time;
          const totalDist = Math.hypot(g.dx, g.dy);

          // 1. 핸들바 터치 / 탭 판정 (500ms 이내 & 이동거리 15px 미만) -> 즉시 닫기
          if (elapsed < 500 && totalDist < 15) {
            dismissSheetRef.current();
            return;
          }

          // 2. 핸들바 아래로 스와이프 (플릭) 또는 드래그 다운 -> 닫기
          const isFlickDown = g.dy > 12 && g.vy > 0.3;
          const isDragDown = g.dy > 40;

          if (isFlickDown || isDragDown) {
            dismissSheetRef.current();
          } else {
            springBackRef.current();
          }
        },
        onPanResponderTerminate: () => {
          if (!closingRef.current) {
            springBackRef.current();
          }
        },
      }),
    []
  );

  // 헤더/타이틀 영역 PanResponder: 버튼 터치는 유지하면서 타이틀 빈 영역 드래그 닫기 허용
  const headerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) => {
          if (closingRef.current || hasOverlayRef.current) return false;
          return g.dy > 6 && g.dy > Math.abs(g.dx) * 1.1;
        },
        onMoveShouldSetPanResponderCapture: () => false,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {},
        onPanResponderMove: (_, g) => {
          if (closingRef.current || hasOverlayRef.current) return;
          if (g.dy > 0) {
            translateY.setValue(g.dy);
          } else {
            translateY.setValue(g.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, g) => {
          if (closingRef.current) return;
          const isFlickDown = g.dy > 12 && g.vy > 0.3;
          const isDragDown = g.dy > 40;

          if (isFlickDown || isDragDown) {
            dismissSheetRef.current();
          } else {
            springBackRef.current();
          }
        },
        onPanResponderTerminate: () => {
          if (!closingRef.current) {
            springBackRef.current();
          }
        },
      }),
    []
  );

  const scrollBridge = useMemo<ScrollBridge>(
    () => ({
      setAtTop: () => {},
      dismissSheet: () => {
        dismissSheetRef.current();
      },
    }),
    []
  );

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, 320],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[styles.backdropWrap, { opacity: backdropOpacity }]}
        >
          <Pressable style={styles.backdrop} onPress={onClose} />
        </Animated.View>
        <Animated.View
          onLayout={(e) => {
            sheetHeightRef.current = e.nativeEvent.layout.height;
          }}
          style={[
            styles.sheet,
            tall && styles.sheetTall,
            isWide && styles.sheetWide,
            {
              backgroundColor: colors.bgElevated,
              paddingBottom: Math.max(insets.bottom, 20),
              transform: [{ translateY }],
            },
          ]}
        >
          {/* 핸들바 터치(탭) 및 아래로 스와이프 제스처 영역 */}
          <View
            {...grabberPanResponder.panHandlers}
            style={styles.grabberContainer}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="닫기"
            accessibilityHint="핸들바를 터치하거나 아래로 스와이프하여 닫습니다"
          >
            <View
              style={[styles.grabber, { backgroundColor: colors.borderSubtle }]}
            />
          </View>

          {/* 타이틀 및 헤더 액션 영역 */}
          <View {...headerPanResponder.panHandlers} style={styles.titleRow}>
            <View style={styles.titleBlock}>
              <Text
                style={[
                  TYPOGRAPHY.title2,
                  { color: colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {headerRight}
          </View>

          <BottomSheetScrollContext.Provider value={scrollBridge}>
            {children}
          </BottomSheetScrollContext.Provider>
          {tall ? (
            <View
              style={[
                styles.miniWrap,
                {
                  backgroundColor: colors.bgDock,
                  borderTopColor: colors.borderSubtle,
                },
              ]}
            >
              <MiniPlayer
                onExpand={() => {
                  onClose();
                  setPlayerExpanded(true);
                }}
              />
            </View>
          ) : null}
        </Animated.View>
        {overlay}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropWrap: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: SPACING.sheetRadius,
    borderTopRightRadius: SPACING.sheetRadius,
    paddingHorizontal: SPACING.screenPadding,
    maxHeight: '78%',
  },
  sheetTall: {
    height: '88%',
    maxHeight: '90%',
  },
  sheetWide: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  grabberContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    paddingBottom: 14,
    minHeight: 32,
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 2.5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  miniWrap: {
    marginHorizontal: -SPACING.screenPadding,
    paddingBottom: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
