import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';

export interface LandscapeNotchSafeInsets {
  isNotchOnLeft: boolean;
  leftNotchInset: number;
  rightNotchInset: number;
}

/**
 * iOS React Native Modal supportedOrientations constant:
 * prevents iOS from forcing Portrait orientation when opening modals in landscape.
 */
export const ALL_MODAL_ORIENTATIONS: (
  | 'portrait'
  | 'portrait-upside-down'
  | 'landscape'
  | 'landscape-left'
  | 'landscape-right'
)[] = [
  'portrait',
  'portrait-upside-down',
  'landscape',
  'landscape-left',
  'landscape-right',
];

/**
 * On iOS, `safeAreaInsets` around the Dynamic Island (54~62pt, island ends ~48~51pt)
 * or Notch (40~53pt, notch ends ~30~34pt) includes ~10-15pt of extra status-bar breathing room.
 * Trimming that margin brings landscape fullscreen video right next to the physical notch
 * without clipping or wasting horizontal screen space.
 */
export function getTightNotchInset(rawInset: number): number {
  if (Platform.OS !== 'ios' || !Number.isFinite(rawInset) || rawInset <= 0) {
    return rawInset;
  }
  if (rawInset >= 54) {
    return Math.max(0, rawInset - 10);
  }
  if (rawInset >= 40) {
    return Math.max(0, rawInset - 12);
  }
  return rawInset;
}

/**
 * Determine which side of the landscape screen holds the physical notch / Dynamic Island.
 * - LANDSCAPE_RIGHT (device tilted left, home/bottom on right): notch is on the LEFT.
 * - LANDSCAPE_LEFT (device tilted right, home/bottom on left): notch is on the RIGHT.
 */
export function resolveLandscapeNotchSide(
  orientation: ScreenOrientation.Orientation | null | undefined,
  insets: EdgeInsets
): 'left' | 'right' {
  if (orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT) {
    return 'left';
  }
  if (orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT) {
    return 'right';
  }
  return insets.left >= insets.right ? 'left' : 'right';
}

/**
 * Compute asymmetric safe insets for landscape fullscreen:
 * only the physical notch side reserves notch clearance; the opposite side extends to the edge.
 */
export function getLandscapeNotchSafeInsets(
  insets: EdgeInsets,
  orientation?: ScreenOrientation.Orientation | null
): LandscapeNotchSafeInsets {
  const isNotchOnLeft = resolveLandscapeNotchSide(orientation, insets) === 'left';

  if (isNotchOnLeft) {
    return {
      isNotchOnLeft: true,
      leftNotchInset: getTightNotchInset(insets.left),
      rightNotchInset: Platform.OS === 'ios' ? 0 : insets.right,
    };
  }

  return {
    isNotchOnLeft: false,
    leftNotchInset: Platform.OS === 'ios' ? 0 : insets.left,
    rightNotchInset: getTightNotchInset(insets.right),
  };
}

/**
 * Track current ScreenOrientation while landscape fullscreen is active so notch side
 * stays accurate even on iOS where UIKit reports symmetric left/right safe area insets.
 */
export function useLandscapeOrientationSide(enabled: boolean): ScreenOrientation.Orientation | null {
  const [orientation, setOrientation] = useState<ScreenOrientation.Orientation | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let isMounted = true;

    ScreenOrientation.getOrientationAsync()
      .then((current) => {
        if (!isMounted) return;
        if (
          current === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
          current === ScreenOrientation.Orientation.LANDSCAPE_RIGHT
        ) {
          setOrientation(current);
        }
      })
      .catch(() => {});

    const sub = ScreenOrientation.addOrientationChangeListener((evt) => {
      const next = evt.orientationInfo.orientation;
      if (
        next === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
        next === ScreenOrientation.Orientation.LANDSCAPE_RIGHT
      ) {
        setOrientation(next);
      }
    });

    return () => {
      isMounted = false;
      sub.remove();
    };
  }, [enabled]);

  return orientation;
}
