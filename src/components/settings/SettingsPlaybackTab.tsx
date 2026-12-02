import React from 'react';
import { View, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { MediaSeekSeconds, RewindThresholdSeconds } from '../../types';
import { SettingsPlaybackTabProps } from './types';
import { SettingsSection } from './SettingsSection';
import { SettingsRow } from './SettingsRow';
import { SettingsGestureSections } from './SettingsGestureScreen';
import { showActionSheet } from './actionSheetHelper';

const MEDIA_SEEK_OPTIONS: readonly { value: MediaSeekSeconds; label: string }[] = [
  { value: 3, label: '3초' },
  { value: 5, label: '5초' },
  { value: 10, label: '10초' },
  { value: 15, label: '15초' },
  { value: 30, label: '30초' },
];

const REWIND_THRESHOLD_OPTIONS: readonly { value: RewindThresholdSeconds; label: string }[] = [
  { value: 0.3, label: '0.3초 (극단적 빠른 반응)' },
  { value: 0.5, label: '0.5초 (쉐도잉·딕테이션)' },
  { value: 0.8, label: '0.8초 (어학 표준 추천)' },
  { value: 1.5, label: '1.5초' },
  { value: 3.0, label: '3.0초' },
];

export const SettingsPlaybackTab: React.FC<SettingsPlaybackTabProps> = React.memo(({
  settings,
  onUpdateSettings,
}) => {
  const postWaitSec = settings.loopPostWaitSeconds ?? 0;
  const rewindThreshold = settings.rewindThresholdSeconds ?? 0.8;
  const seekSeconds = settings.mediaSeekSeconds ?? 3;

  const handleOpenPostWaitSheet = () => {
    showActionSheet({
      title: '반복 후 대기 시간',
      message: 'A-B·퀵루프 반복 1회 완료 후 잠시 일시정지하여 따라말하기를 돕습니다.',
      options: [
        { label: '대기 없음 (0초)', value: 0 },
        { label: '1초', value: 1 },
        { label: '2초', value: 2 },
        { label: '3초', value: 3 },
        { label: '5초', value: 5 },
      ],
      currentValue: postWaitSec,
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ loopPostWaitSeconds: val });
      },
    });
  };

  const handleOpenRewindSheet = () => {
    showActionSheet({
      title: '스마트 다시듣기 분기 시간',
      message: '[|◀] 버튼 탭 시 현재 구간 처음으로 되감는 기준 시간입니다.',
      options: REWIND_THRESHOLD_OPTIONS,
      currentValue: rewindThreshold,
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ rewindThresholdSeconds: val });
      },
    });
  };

  const handleOpenSeekSheet = () => {
    showActionSheet({
      title: '시간 단위 이동 간격',
      message: '이전·다음 버튼([-3s]/[+3s]) 탭 시 건너뛸 시간 단위입니다.',
      options: MEDIA_SEEK_OPTIONS,
      currentValue: seekSeconds,
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ mediaSeekSeconds: val });
      },
    });
  };

  return (
    <View style={styles.tabContent}>
      {/* 섹션 1: 구간 반복 및 다시듣기 */}
      <SettingsSection
        header="구간 반복 및 다시듣기"
        footer="한 구간이 끝난 뒤 잠시 멈춰 발음을 따라 말할 수 있도록 대기시간을 부여합니다."
      >
        <SettingsRow
          icon="timer"
          iconColor="#FF9500"
          title="반복 후 대기 시간"
          value={postWaitSec === 0 ? '대기 없음' : `${postWaitSec}초`}
          chevron
          onPress={handleOpenPostWaitSheet}
        />
        <SettingsRow
          icon="play-back"
          iconColor="#007AFF"
          title="스마트 다시듣기 분기"
          value={`${rewindThreshold}초`}
          chevron
          onPress={handleOpenRewindSheet}
        />
        <SettingsRow
          icon="play-forward"
          iconColor="#007AFF"
          title="시간 단위 이동 간격"
          value={`${seekSeconds}초`}
          chevron
          last
          onPress={handleOpenSeekSheet}
        />
      </SettingsSection>

      {/* 섹션 2: 백그라운드 오디오 재생 */}
      <SettingsSection
        header="백그라운드 재생"
        footer="화면이 꺼지거나 다른 앱을 사용하는 동안에도 웹 브라우저 및 플레이어 오디오를 끊김 없이 계속 재생합니다."
      >
        <SettingsRow
          icon="radio"
          iconColor="#34C759"
          title="백그라운드 오디오 재생"
          subtitle="화면 꺼짐 및 다른 앱 사용 중 소리 유지"
          toggle={{
            value: settings.backgroundAudio ?? true,
            onChange: (val) => onUpdateSettings({ backgroundAudio: val }),
          }}
          last
        />
      </SettingsSection>

      {/* 섹션 3+: 화면 제스처 및 무선 이어폰 (탭 진입 시 바로 펼쳐서 표시) */}
      <SettingsGestureSections
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />
    </View>
  );
});

SettingsPlaybackTab.displayName = 'SettingsPlaybackTab';

const styles = StyleSheet.create({
  tabContent: {
    paddingBottom: 24,
  },
});
