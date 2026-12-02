import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';

export interface IosSegmentedTabItem<T extends string = string> {
  key: T;
  label: string;
  accessibilityLabel?: string;
}

export interface IosSegmentedTabsProps<T extends string = string> {
  items: readonly IosSegmentedTabItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  style?: StyleProp<ViewStyle>;
}

const TRACK_PADDING = 3;
const TRACK_HEIGHT = 34;

export function IosSegmentedTabs<T extends string = string>({
  items,
  activeKey,
  onChange,
  style,
}: IosSegmentedTabsProps<T>) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [translateX] = useState(() => new Animated.Value(0));
  const hasInitializedRef = useRef(false);
  const prevIndexRef = useRef<number>(-1);

  const activeIndex = useMemo(() => {
    const idx = items.findIndex((item) => item.key === activeKey);
    return idx >= 0 ? idx : 0;
  }, [items, activeKey]);

  const segmentWidth = useMemo(() => {
    if (trackWidth <= TRACK_PADDING * 2 || items.length === 0) return 0;
    return (trackWidth - TRACK_PADDING * 2) / items.length;
  }, [trackWidth, items.length]);

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const targetX = activeIndex * segmentWidth;

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      prevIndexRef.current = activeIndex;
      translateX.setValue(targetX);
      return;
    }

    if (prevIndexRef.current !== activeIndex) {
      prevIndexRef.current = activeIndex;
      Animated.spring(translateX, {
        toValue: targetX,
        useNativeDriver: true,
        damping: 22,
        stiffness: 260,
        mass: 0.8,
      }).start();
    } else {
      translateX.setValue(targetX);
    }
  }, [activeIndex, segmentWidth, translateX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - trackWidth) > 0.5) {
      setTrackWidth(nextWidth);
    }
  };

  return (
    <View
      style={[styles.track, style]}
      onLayout={handleLayout}
      accessibilityRole="tablist"
    >
      {segmentWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeIndicator,
            {
              width: segmentWidth,
              transform: [{ translateX }],
            },
          ]}
        />
      )}

      {items.map((item) => {
        const isSelected = item.key === activeKey;
        return (
          <TouchableOpacity
            key={item.key}
            style={styles.segmentBtn}
            onPress={() => {
              if (!isSelected) {
                Haptics.selectionAsync().catch(() => {});
                onChange(item.key);
              }
            }}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            activeOpacity={0.75}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={item.accessibilityLabel ?? item.label}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              style={[styles.segmentText, isSelected && styles.segmentTextActive]}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    height: TRACK_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: TRACK_PADDING,
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    left: TRACK_PADDING,
    borderRadius: 7.5,
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.24,
    shadowRadius: 2.5,
    elevation: 2,
  },
  segmentBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    zIndex: 1,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.68)',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  segmentTextActive: {
    color: '#09090b',
    fontWeight: '700',
  },
});
