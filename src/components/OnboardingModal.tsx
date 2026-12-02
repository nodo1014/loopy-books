import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  Dimensions,
  Animated,
  PanResponder,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { VideoData } from '../types';
import { SAMPLE_VIDEOS } from '../data/videos';

interface OnboardingModalProps {
  visible: boolean;
  onClose: () => void;
  onStartExperience: (video: VideoData) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  visible,
  onClose,
  onStartExperience,
}) => {
  const [missionIdx, setMissionIdx] = useState<number>(0);
  const sampleVideo = SAMPLE_VIDEOS[0];

  // 미션 1 상태: 자막 탭 & 롱프레스
  const [hasTappedSubtitle, setHasTappedSubtitle] = useState<boolean>(false);
  const [hasLongPressedSubtitle, setHasLongPressedSubtitle] = useState<boolean>(false);

  // 미션 2 상태: 화면 꾹 누르기 (2.0x 배속) & 좌우 스와이프
  const [isPressingSpeed, setIsPressingSpeed] = useState<boolean>(false);
  const [hasTriggeredSpeed, setHasTriggeredSpeed] = useState<boolean>(false);
  const [hasSwipedGesture, setHasSwipedGesture] = useState<boolean>(false);

  // 미션 3 상태: 반복 버튼 (1x/3x/5x/∞) & A-B 구간반복
  const [repeatMode, setRepeatMode] = useState<'1x' | '3x' | '5x' | '∞'>('1x');
  const [hasChangedRepeat, setHasChangedRepeat] = useState<boolean>(false);
  const [isAbActive, setIsAbActive] = useState<boolean>(false);

  // 👆 손가락 통통 튀는 애니메이션
  const [fingerAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fingerAnim, {
          toValue: -8,
          duration: 450,
          useNativeDriver: true,
        }),
        Animated.timing(fingerAnim, {
          toValue: 0,
          duration: 450,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [fingerAnim]);

  // 미션 2 좌우 스와이프 PanResponder
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dx) > 15,
        onPanResponderRelease: (_, gestureState) => {
          if (Math.abs(gestureState.dx) > 40) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setHasSwipedGesture(true);
          }
        },
      }),
    []
  );

  // 미션 1 핸들러
  const handleSubtitleTap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setHasTappedSubtitle(true);
  };

  const handleSubtitleLongPress = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setHasLongPressedSubtitle(true);
  };

  // 미션 2 핸들러
  const handleSpeedPressIn = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsPressingSpeed(true);
    setHasTriggeredSpeed(true);
  };

  const handleSpeedPressOut = () => {
    setIsPressingSpeed(false);
  };

  // 미션 3 핸들러
  const handleCycleRepeat = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setHasChangedRepeat(true);
    setRepeatMode((prev) => {
      if (prev === '1x') return '3x';
      if (prev === '3x') return '5x';
      if (prev === '5x') return '∞';
      return '1x';
    });
  };

  const handleToggleAb = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsAbActive((prev) => !prev);
  };

  const handleNextMission = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMissionIdx((prev) => Math.min(prev + 1, 2));
  };

  const handlePrevMission = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMissionIdx((prev) => Math.max(prev - 1, 0));
  };

  const handleStartRealVideo = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onStartExperience(sampleVideo);
  };

  // 미션 달성 여부 판정
  const isMission1Done = hasTappedSubtitle && hasLongPressedSubtitle;
  const isMission2Done = hasTriggeredSpeed && hasSwipedGesture;
  const isMission3Done = hasChangedRepeat && isAbActive;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* 헤더 */}
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Ionicons name="game-controller" size={20} color="#ef4444" style={{ marginRight: 6 }} />
              <Text style={styles.headerTitle}>직접 해보는 1분 튜토리얼</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color="#a1a1aa" />
            </TouchableOpacity>
          </View>

          {/* 미션 탭 인디케이터 (1, 2, 3단계) */}
          <View style={styles.missionStepperRow}>
            {[
              { idx: 0, label: '1. 자막 터치', done: isMission1Done },
              { idx: 1, label: '2. 비밀 제스처', done: isMission2Done },
              { idx: 2, label: '3. 반복 모드', done: isMission3Done },
            ].map((step) => {
              const isActive = missionIdx === step.idx;
              return (
                <TouchableOpacity
                  key={`step-${step.idx}`}
                  style={[
                    styles.missionTab,
                    isActive && styles.missionTabActive,
                    step.done && styles.missionTabDone,
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setMissionIdx(step.idx);
                  }}
                  activeOpacity={0.8}
                >
                  {step.done ? (
                    <Ionicons name="checkmark-circle" size={14} color="#10b981" style={{ marginRight: 4 }} />
                  ) : (
                    <View style={[styles.stepDot, isActive && styles.stepDotActive]} />
                  )}
                  <Text
                    style={[
                      styles.missionTabText,
                      isActive && styles.missionTabTextActive,
                      step.done && styles.missionTabTextDone,
                    ]}
                  >
                    {step.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* ========================================================
              미션 1: 자막 터치 & 길게 꾹 누르기 (북마크)
          ======================================================== */}
          {missionIdx === 0 && (
            <View style={styles.missionBody}>
              <View style={styles.actionGuideBox}>
                <Ionicons name="hand-left" size={18} color="#38bdf8" style={{ marginRight: 6 }} />
                <Text style={styles.actionGuideText}>
                  {!hasTappedSubtitle
                    ? '아래 자막 카드를 가볍게 [한 번 터치] 해보세요!'
                    : !hasLongPressedSubtitle
                    ? '잘하셨어요! 👏 이번엔 1초간 [길게 꾹] 눌러보세요!'
                    : '자막 터치 & 문장 저장 마스터 완료! 🎉'}
                </Text>
              </View>

              {/* 자막 인터랙티브 시뮬레이터 카드 */}
              <Pressable
                onPress={handleSubtitleTap}
                onLongPress={handleSubtitleLongPress}
                delayLongPress={600}
                style={[
                  styles.interactiveSubtitleCard,
                  hasTappedSubtitle && styles.subtitleCardTapped,
                  hasLongPressedSubtitle && styles.subtitleCardSaved,
                ]}
              >
                {/* 👆 통통 튀는 안내 손가락 */}
                {(!hasTappedSubtitle || !hasLongPressedSubtitle) && (
                  <Animated.View
                    style={[
                      styles.fingerHintWrap,
                      { transform: [{ translateY: fingerAnim }] },
                    ]}
                  >
                    <Ionicons name="finger-print" size={26} color="#ef4444" />
                    <Text style={styles.fingerHintText}>
                      {!hasTappedSubtitle ? '여기를 탭!' : '여기를 꾹!'}
                    </Text>
                  </Animated.View>
                )}

                <View style={styles.subtitleHeaderRow}>
                  <Text style={styles.subTimeBadge}>00:15</Text>
                  {hasLongPressedSubtitle && (
                    <View style={styles.savedBadge}>
                      <Ionicons name="star" size={12} color="#f59e0b" style={{ marginRight: 3 }} />
                      <Text style={styles.savedBadgeText}>보관함 저장됨!</Text>
                    </View>
                  )}
                </View>

                <Text
                  style={[
                    styles.subtitleEnText,
                    hasTappedSubtitle && styles.subtitleEnTextActive,
                  ]}
                >
                  Do you consider yourself an extrovert?
                </Text>
                <Text style={styles.subtitleKoText}>
                  당신은 자신을 외향적이라고 생각하나요?
                </Text>

                {/* 상태 뱃지 안내 */}
                <View style={styles.subResultRow}>
                  <View style={[styles.statusChip, hasTappedSubtitle && styles.statusChipDone]}>
                    <Ionicons
                      name={hasTappedSubtitle ? 'checkmark' : 'ellipse-outline'}
                      size={13}
                      color={hasTappedSubtitle ? '#10b981' : '#71717a'}
                    />
                    <Text style={[styles.statusChipText, hasTappedSubtitle && styles.statusChipTextDone]}>
                      0초 점프 이동
                    </Text>
                  </View>

                  <View style={[styles.statusChip, hasLongPressedSubtitle && styles.statusChipDone]}>
                    <Ionicons
                      name={hasLongPressedSubtitle ? 'checkmark' : 'ellipse-outline'}
                      size={13}
                      color={hasLongPressedSubtitle ? '#10b981' : '#71717a'}
                    />
                    <Text style={[styles.statusChipText, hasLongPressedSubtitle && styles.statusChipTextDone]}>
                      문장 북마크
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
          )}

          {/* ========================================================
              미션 2: 화면 꾹 누르기 (2.0x 배속) & 좌우 스와이프
          ======================================================== */}
          {missionIdx === 1 && (
            <View style={styles.missionBody}>
              <View style={styles.actionGuideBox}>
                <Ionicons name="flash" size={18} color="#ef4444" style={{ marginRight: 6 }} />
                <Text style={styles.actionGuideText}>
                  {!hasTriggeredSpeed
                    ? '화면 위쪽을 손가락으로 [길게 꾹] 누르고 있어보세요!'
                    : !hasSwipedGesture
                    ? '좋아요! 🚀 이번엔 화면을 [좌우로 슥 쓸어보세요]!'
                    : '비밀 제스처 마스터 완료! 🎉'}
                </Text>
              </View>

              {/* 미니 제스처 시뮬레이터 화면 */}
              <View style={styles.gestureScreenPad} {...panResponder.panHandlers}>
                {/* 상단 2.0x 터치 패드 */}
                <Pressable
                  onPressIn={handleSpeedPressIn}
                  onPressOut={handleSpeedPressOut}
                  style={[
                    styles.speedAreaPad,
                    isPressingSpeed && styles.speedAreaPadActive,
                  ]}
                >
                  <View style={styles.gestureIconRow}>
                    <Ionicons
                      name="speedometer"
                      size={22}
                      color={isPressingSpeed ? '#ef4444' : '#a1a1aa'}
                    />
                    <Text
                      style={[
                        styles.speedPadText,
                        isPressingSpeed && styles.speedPadTextActive,
                      ]}
                    >
                      {isPressingSpeed ? '⚡ 2.0x 고속 스킵 중!' : '화면 위쪽 길게 꾹 (2.0x)'}
                    </Text>
                  </View>
                </Pressable>

                {/* 중앙 스와이프 안내 패드 */}
                <View style={styles.swipeAreaPad}>
                  <Ionicons name="swap-horizontal" size={28} color={hasSwipedGesture ? '#10b981' : '#71717a'} />
                  <Text style={[styles.swipePadText, hasSwipedGesture && styles.swipePadTextDone]}>
                    {hasSwipedGesture ? '👏 문장 앞뒤 점프 완료!' : '👈 좌우로 손가락 쓸기 👉'}
                  </Text>
                </View>

                {/* 하단 0.8x 안내 패드 */}
                <View style={styles.slowAreaPad}>
                  <Text style={styles.slowPadText}>화면 아래쪽 길게 꾹 = 0.8x 정밀 분석</Text>
                </View>
              </View>
            </View>
          )}

          {/* ========================================================
              미션 3: 반복 모드 (1x/3x/5x/∞) & A-B 구간반복
          ======================================================== */}
          {missionIdx === 2 && (
            <View style={styles.missionBody}>
              <View style={styles.actionGuideBox}>
                <Ionicons name="repeat" size={18} color="#a855f7" style={{ marginRight: 6 }} />
                <Text style={styles.actionGuideText}>
                  {!hasChangedRepeat
                    ? '[1x] 반복 버튼을 탭해서 횟수를 늘려보세요!'
                    : !isAbActive
                    ? '멋져요! 이번엔 [A-B 루프] 버튼도 눌러보세요!'
                    : '반복 & 구간반복 마스터 완료! 🚀'}
                </Text>
              </View>

              {/* 반복 컨트롤러 시뮬레이터 카드 */}
              <View style={styles.loopSimulatorCard}>
                <Text style={styles.loopSimTitle}>
                  {isAbActive
                    ? '🔴 A-B 특정 구간 무한 루프 활성화됨!'
                    : repeatMode === '1x'
                    ? '현재 문장을 1번만 듣고 넘어갑니다.'
                    : `🔁 현재 문장을 ${repeatMode}번 연속 반복 후 다음 이동!`}
                </Text>

                <View style={styles.loopButtonRow}>
                  {/* 반복 버튼 */}
                  <TouchableOpacity
                    style={[styles.simControlBtn, hasChangedRepeat && styles.simControlBtnActive]}
                    onPress={handleCycleRepeat}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="repeat" size={18} color="#ffffff" style={{ marginRight: 4 }} />
                    <Text style={styles.simControlBtnText}>{repeatMode}</Text>
                  </TouchableOpacity>

                  {/* A-B 버튼 */}
                  <TouchableOpacity
                    style={[styles.simControlBtn, isAbActive && styles.simControlBtnAbActive]}
                    onPress={handleToggleAb}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="infinite" size={18} color="#ffffff" style={{ marginRight: 4 }} />
                    <Text style={styles.simControlBtnText}>A-B 루프</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.loopDescText}>
                  안 들리는 발음은 반복 버튼으로 귀가 뚫릴 때까지 훈련하세요!
                </Text>
              </View>
            </View>
          )}

          {/* 하단 네비게이션 & 실전 플레이어 실행 버튼 */}
          <View style={styles.footerWrap}>
            <View style={styles.navRow}>
              {missionIdx > 0 ? (
                <TouchableOpacity style={styles.subNavBtn} onPress={handlePrevMission}>
                  <Ionicons name="chevron-back" size={16} color="#ffffff" />
                  <Text style={styles.subNavBtnText}>이전 단계</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ width: 80 }} />
              )}

              {missionIdx < 2 && (
                <TouchableOpacity style={styles.subNextBtn} onPress={handleNextMission}>
                  <Text style={styles.subNextBtnText}>다음 단계</Text>
                  <Ionicons name="chevron-forward" size={16} color="#ffffff" />
                </TouchableOpacity>
              )}
            </View>

            {/* 메인 액션 버튼: 실제 샘플 영상으로 즉시 체험 */}
            <TouchableOpacity
              style={styles.experienceMainBtn}
              onPress={handleStartRealVideo}
              activeOpacity={0.85}
            >
              <Ionicons name="play" size={18} color="#ffffff" style={{ marginRight: 6 }} />
              <Text style={styles.experienceMainBtnText}>샘플 영상으로 바로 시작하기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const { width } = Dimensions.get('window');
const modalWidth = Math.min(width - 28, 410);

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalContainer: {
    width: modalWidth,
    backgroundColor: '#16161c',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#2b2b38',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#242430',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  missionStepperRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
    marginBottom: 12,
  },
  missionTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#202029',
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  missionTabActive: {
    borderColor: '#ef4444',
    backgroundColor: '#292026',
  },
  missionTabDone: {
    borderColor: 'rgba(16, 185, 129, 0.4)',
    backgroundColor: '#1b2622',
  },
  stepDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4e4e5d',
    marginRight: 4,
  },
  stepDotActive: {
    backgroundColor: '#ef4444',
  },
  missionTabText: {
    color: '#71717a',
    fontSize: 11.5,
    fontWeight: '700',
  },
  missionTabTextActive: {
    color: '#ffffff',
  },
  missionTabTextDone: {
    color: '#34d399',
  },
  missionBody: {
    minHeight: 200,
    justifyContent: 'center',
  },
  actionGuideBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1f1f2a',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#38bdf8',
  },
  actionGuideText: {
    flex: 1,
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  interactiveSubtitleCard: {
    backgroundColor: '#21212b',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#323242',
    position: 'relative',
  },
  subtitleCardTapped: {
    borderColor: '#38bdf8',
    backgroundColor: '#1a2736',
  },
  subtitleCardSaved: {
    borderColor: '#f59e0b',
    backgroundColor: '#2b261d',
  },
  fingerHintWrap: {
    position: 'absolute',
    top: -12,
    right: 14,
    alignItems: 'center',
    zIndex: 10,
  },
  fingerHintText: {
    color: '#ef4444',
    fontSize: 10.5,
    fontWeight: '800',
    marginTop: 1,
    backgroundColor: '#16161c',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  subtitleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  subTimeBadge: {
    color: '#71717a',
    fontSize: 11,
    fontWeight: '700',
  },
  savedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  savedBadgeText: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '800',
  },
  subtitleEnText: {
    color: '#e4e4e7',
    fontSize: 16.5,
    fontWeight: '700',
    lineHeight: 22,
    marginBottom: 4,
  },
  subtitleEnTextActive: {
    color: '#ffffff',
  },
  subtitleKoText: {
    color: '#a1a1aa',
    fontSize: 13.5,
    lineHeight: 18,
    marginBottom: 12,
  },
  subResultRow: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 8,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#181820',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusChipDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  statusChipText: {
    color: '#71717a',
    fontSize: 11,
    fontWeight: '700',
  },
  statusChipTextDone: {
    color: '#10b981',
  },
  gestureScreenPad: {
    height: 180,
    backgroundColor: '#121218',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#2d2d3c',
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  speedAreaPad: {
    paddingVertical: 12,
    backgroundColor: '#1b1b24',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#262634',
  },
  speedAreaPadActive: {
    backgroundColor: '#3b1820',
  },
  gestureIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speedPadText: {
    color: '#a1a1aa',
    fontSize: 13,
    fontWeight: '700',
  },
  speedPadTextActive: {
    color: '#ef4444',
  },
  swipeAreaPad: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  swipePadText: {
    color: '#71717a',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
  },
  swipePadTextDone: {
    color: '#10b981',
    fontWeight: '800',
  },
  slowAreaPad: {
    paddingVertical: 8,
    backgroundColor: '#16161f',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#22222e',
  },
  slowPadText: {
    color: '#52525b',
    fontSize: 11,
    fontWeight: '600',
  },
  loopSimulatorCard: {
    backgroundColor: '#1f1f2a',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#323244',
    alignItems: 'center',
  },
  loopSimTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 16,
  },
  loopButtonRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  simControlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2b2b3a',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3f3f54',
  },
  simControlBtnActive: {
    backgroundColor: '#a855f7',
    borderColor: '#c084fc',
  },
  simControlBtnAbActive: {
    backgroundColor: '#ef4444',
    borderColor: '#f87171',
  },
  simControlBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  loopDescText: {
    color: '#a1a1aa',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
  },
  footerWrap: {
    marginTop: 14,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  subNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#23232e',
    borderRadius: 6,
    gap: 2,
  },
  subNavBtnText: {
    color: '#a1a1aa',
    fontSize: 12,
    fontWeight: '700',
  },
  subNextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#272736',
    borderRadius: 6,
    gap: 2,
  },
  subNextBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  experienceMainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ef4444',
    borderRadius: 12,
    paddingVertical: 13,
  },
  experienceMainBtnText: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '800',
  },
});
