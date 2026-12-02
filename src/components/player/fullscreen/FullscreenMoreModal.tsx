import React from 'react';
import { View, Text, TouchableOpacity, TouchableWithoutFeedback } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ScreenOrientation from 'expo-screen-orientation';
import { styles } from '../../LoopyPlayerView.styles';
import { getLandscapeNotchSafeInsets } from '../../../core/fullscreenNotchMetrics';

export interface FullscreenMoreModalProps {
  insets: EdgeInsets;
  landscapeOrientation?: ScreenOrientation.Orientation | null;
  isTopBarVisible?: boolean;
  landscapeMoreVisible: boolean;
  setLandscapeMoreVisible: React.Dispatch<React.SetStateAction<boolean>>;
  isLeftHanded?: boolean;
  onChangeHandedness?: (handedness: 'left' | 'right') => void;
  decksSwapped?: boolean;
  setDecksSwapped?: React.Dispatch<React.SetStateAction<boolean>>;
  handlePrevTrackmark: () => void;
  handleNextTrackmark: () => void;
  onOpenTrackmarkList: () => void;
}

export const FullscreenMoreModal: React.FC<FullscreenMoreModalProps> = React.memo(({
  insets,
  landscapeOrientation,
  landscapeMoreVisible,
  setLandscapeMoreVisible,
  isLeftHanded = false,
  onChangeHandedness,
  decksSwapped = false,
  setDecksSwapped,
  handlePrevTrackmark: _handlePrevTrackmark,
  handleNextTrackmark: _handleNextTrackmark,
  onOpenTrackmarkList,
}) => {
  if (!landscapeMoreVisible) return null;

  const isLeft = isLeftHanded || decksSwapped;
  const { leftNotchInset, rightNotchInset } = getLandscapeNotchSafeInsets(
    insets,
    landscapeOrientation
  );

  return (
    <View style={styles.moreBackdropContainer} pointerEvents="box-none">
      <TouchableWithoutFeedback
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setLandscapeMoreVisible(false);
        }}
      >
        <View style={styles.moreBackdrop} />
      </TouchableWithoutFeedback>

      <View
        style={[
          styles.morePopupCard,
          isLeft
            ? { left: Math.max(leftNotchInset + 114, 120), right: undefined }
            : { right: Math.max(rightNotchInset + 114, 120), left: undefined },
          {
            bottom: Math.max(insets.bottom + 20, 28),
          },
        ]}
      >
        {/* Header */}
        <View style={styles.moreHeaderRow}>
          <Text style={styles.moreHeaderTitle}>추가 기능</Text>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setLandscapeMoreVisible(false);
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            activeOpacity={0.6}
          >
            <Ionicons name="close" size={22} color="rgba(255,255,255,0.8)" />
          </TouchableOpacity>
        </View>

        {/* Section 1: AB 루프 */}
        <View style={styles.moreSection}>
          <Text style={styles.moreSectionLabel}>AB 루프</Text>
          <TouchableOpacity
            style={[styles.moreActionBtn, { width: '100%' }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setLandscapeMoreVisible(false);
              onOpenTrackmarkList();
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="repeat-outline" size={16} color="#e4e4e7" />
            <Text style={styles.moreActionText}>AB 루프 목록 관리</Text>
          </TouchableOpacity>
        </View>

        {/* Section 2: 버튼 배치 (오른손 / 왼손) */}
        <View style={styles.moreSection}>
          <Text style={styles.moreSectionLabel}>버튼 덱 배치</Text>
          <View style={styles.moreBtnRow}>
            <TouchableOpacity
              style={[
                styles.moreActionBtn,
                !isLeft && styles.moreActionBtnActive,
              ]}
              onPress={() => {
                if (isLeft) {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onChangeHandedness?.('right');
                  setDecksSwapped?.(false);
                }
              }}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.moreActionText,
                  !isLeft && styles.moreActionTextActive,
                ]}
              >
                기본 (우측)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.moreActionBtn,
                isLeft && styles.moreActionBtnActive,
              ]}
              onPress={() => {
                if (!isLeft) {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onChangeHandedness?.('left');
                  setDecksSwapped?.(true);
                }
              }}
              activeOpacity={0.7}
            >
              <Ionicons
                name="swap-horizontal"
                size={15}
                color={isLeft ? '#ffffff' : '#a1a1aa'}
              />
              <Text
                style={[
                  styles.moreActionText,
                  isLeft && styles.moreActionTextActive,
                ]}
              >
                반전 (좌측)
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
});

FullscreenMoreModal.displayName = 'FullscreenMoreModal';
