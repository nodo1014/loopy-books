import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  TargetLanguage,
  SubtitleFontFamily,
  SubtitleBackgroundStyle,
  TimelineSpanOption,
} from '../../types';
import {
  PLAYER_SUBTITLE_FONT_OPTIONS,
  PlayerSubtitleSizeTier,
  SUBTITLE_FONT_FAMILY_OPTIONS,
  getPlayerSubtitleBaseSizes,
  getSubtitleFontFamilyLabel,
  normalizePlayerSubtitleFontSize,
} from '../../core/subtitleStyle';
import { SettingsSubtitlesTabProps } from './types';
import { SettingsSection } from './SettingsSection';
import { SettingsRow } from './SettingsRow';
import { showActionSheet } from './actionSheetHelper';
import {
  AudioLanguageOrderModal,
  formatAudioLanguageOrderSummary,
} from './AudioLanguageOrderModal';

export const SettingsSubtitlesTab: React.FC<SettingsSubtitlesTabProps> = React.memo(({
  settings,
  onUpdateSettings,
}) => {
  const [isAudioLangModalVisible, setIsAudioLangModalVisible] = useState(false);

  const handleSelectTargetLanguage = () => {
    showActionSheet<TargetLanguage>({
      title: '기본 번역 언어',
      message: '해외 영상 시청 시 실시간 자막을 번역할 목표 언어를 설정합니다.',
      options: [
        { label: '한국어', value: 'ko' },
        { label: '영어 (English)', value: 'en' },
        { label: '일본어 (日本語)', value: 'ja' },
        { label: '기기 시스템 언어', value: 'system' },
      ],
      currentValue: settings.targetLanguage || 'ko',
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ targetLanguage: val });
      },
    });
  };

  const handleSelectFontSize = () => {
    showActionSheet<PlayerSubtitleSizeTier>({
      title: '자막 글자 크기',
      options: [...PLAYER_SUBTITLE_FONT_OPTIONS],
      currentValue: normalizePlayerSubtitleFontSize(settings.subtitleFontSize),
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ subtitleFontSize: val });
      },
    });
  };

  const handleSelectFontFamily = () => {
    showActionSheet<SubtitleFontFamily>({
      title: '자막 글꼴 스타일',
      options: SUBTITLE_FONT_FAMILY_OPTIONS.map(({ label, value }) => ({ label, value })),
      currentValue: settings.subtitleFontFamily || 'pretendard',
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ subtitleFontFamily: val });
      },
    });
  };

  const handleSelectSubtitleStyle = () => {
    showActionSheet<SubtitleBackgroundStyle>({
      title: '자막 배경 스타일',
      message: '영화 자막은 영상 가림 없이 테두리만 깔끔하게 입히며, 텍스트 박스는 글자 길이만큼만 반투명 박스를 적용합니다.',
      options: [
        { label: '영화 자막 (검정 테두리, 기본)', value: 'outline' },
        { label: '텍스트 박스 (유튜브 자막)', value: 'box' },
      ],
      currentValue: settings.subtitleBackgroundStyle || 'outline',
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ subtitleBackgroundStyle: val });
      },
    });
  };

  const handleSelectTimelineSpan = () => {
    showActionSheet<TimelineSpanOption>({
      title: '자막 타임라인 표시 범위',
      message: '스크러버에 한눈에 노출할 시간 범위를 설정합니다.',
      options: [
        { label: '자동 (Auto)', value: 'auto' },
        { label: '20초 (표준)', value: 20 },
        { label: '30초', value: 30 },
        { label: '60초', value: 60 },
      ],
      currentValue: (settings.timelineSpan as TimelineSpanOption) || 'auto',
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ timelineSpan: val });
      },
    });
  };

  const targetLangLabel =
    settings.targetLanguage === 'en'
      ? '영어'
      : settings.targetLanguage === 'ja'
      ? '일본어'
      : settings.targetLanguage === 'system'
      ? '시스템 언어'
      : '한국어';

  const fontLabel = getSubtitleFontFamilyLabel(settings.subtitleFontFamily || 'pretendard');

  const styleLabel =
    settings.subtitleBackgroundStyle === 'box'
      ? '텍스트 박스'
      : '영화 자막';

  const sizeLabel = getPlayerSubtitleBaseSizes(settings.subtitleFontSize).label;

  const timelineLabel =
    (settings.timelineSpan || 'auto') === 'auto'
      ? '자동'
      : `${settings.timelineSpan}초`;

  return (
    <View style={styles.tabContent}>
      {/* 섹션 0: 자막 자동 수집/파싱 (강의 영상 기본 OFF) */}
      <SettingsSection
        header="자막 사용 및 자동 파싱"
        footer="한국 출판사 강의 영상처럼 화면 자체에 자막·판서가 포함된 경우 꺼 두면 깔끔하게 시청할 수 있습니다."
      >
        <SettingsRow
          icon="chatbubble-ellipses"
          iconColor="#5856D6"
          title="유튜브 자막 자동 수집·파싱"
          subtitle="영상 재생 시 자동으로 자막을 가져와 문장 분리"
          toggle={{
            value: settings.autoParseSubtitles ?? false,
            onChange: (val) => onUpdateSettings({ autoParseSubtitles: val }),
          }}
          last
        />
      </SettingsSection>

      {/* 섹션 1: 언어 및 번역 */}
      <SettingsSection header="언어 및 번역">
        <SettingsRow
          icon="language"
          iconColor="#007AFF"
          title="기본 번역 언어"
          value={targetLangLabel}
          chevron
          onPress={handleSelectTargetLanguage}
        />
        <SettingsRow
          icon="volume-high"
          iconColor="#34C759"
          title="오디오 언어 우선순위"
          value={formatAudioLanguageOrderSummary(settings.audioLanguageOrder)}
          chevron
          onPress={() => setIsAudioLangModalVisible(true)}
        />
        <SettingsRow
          icon="text"
          iconColor="#5856D6"
          title="원문 제목 유지"
          toggle={{
            value: settings.browserForceOriginalTitles ?? true,
            onChange: (val) => onUpdateSettings({ browserForceOriginalTitles: val }),
          }}
          last
        />
      </SettingsSection>

      {/* 섹션 2: 자막 타이포그래피 */}
      <SettingsSection
        header="자막 스타일"
        footer="글자 크기는 보통(100%)·크게 2단계로 조절할 수 있으며, 배경 스타일과 글꼴은 전용 플레이어 자막에 적용됩니다."
      >
        <SettingsRow
          icon="text"
          iconColor="#FF9500"
          title="글자 크기"
          value={sizeLabel}
          chevron
          onPress={handleSelectFontSize}
        />
        <SettingsRow
          icon="document-text"
          iconColor="#FF9500"
          title="글꼴 스타일"
          value={fontLabel}
          chevron
          onPress={handleSelectFontFamily}
        />
        <SettingsRow
          icon="film"
          iconColor="#FF9500"
          title="배경 스타일"
          value={styleLabel}
          chevron
          last
          onPress={handleSelectSubtitleStyle}
        />
      </SettingsSection>

      {/* 섹션 3: 타임라인 */}
      <SettingsSection
        header="타임라인"
        footer="스크러버에 한눈에 표시되는 구간 시간 범위를 설정합니다."
      >
        <SettingsRow
          icon="analytics"
          iconColor="#30B0C7"
          title="타임라인 표시 범위"
          value={timelineLabel}
          chevron
          last
          onPress={handleSelectTimelineSpan}
        />
      </SettingsSection>

      {/* iPhone 스타일 오디오 언어 순서 모달 */}
      {isAudioLangModalVisible && (
        <AudioLanguageOrderModal
          visible={isAudioLangModalVisible}
          onClose={() => setIsAudioLangModalVisible(false)}
          currentOrder={settings.audioLanguageOrder}
          onSaveOrder={(newOrder) => {
            const primaryLang = newOrder[0] || 'original';
            onUpdateSettings({
              audioLanguageOrder: newOrder,
              preferredAudioLanguage: primaryLang === 'original' ? 'original' : (primaryLang as any),
              forceOriginalAudio: primaryLang === 'original',
            });
          }}
        />
      )}
    </View>
  );
});

SettingsSubtitlesTab.displayName = 'SettingsSubtitlesTab';

const styles = StyleSheet.create({
  tabContent: {
    paddingBottom: 24,
  },
});
