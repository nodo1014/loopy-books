import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { LearnerLanguageOption } from '../../i18n/languages';
import type {
  AbLoop,
  PodcastChannel,
  PodcastEpisode,
  SavedAbLoop,
  TranscriptCue,
} from '../../types/podcast';
import type { LiveTranslateFallbackReason } from './hooks/useLiveOnDeviceTranslation';
import type { TranscriptBlockItem } from './playerUtils';
import { PlayerArtworkView } from './PlayerArtworkView';
import { PlayerShowNotesView } from './PlayerShowNotesView';
import { PlayerStageTabs } from './PlayerStageTabs';
import { PlayerTableOfContentsView } from './PlayerTableOfContentsView';
import { PlayerTrackmarksView } from './PlayerTrackmarksView';
import { PlayerTranscriptView } from './PlayerTranscriptView';
import { StudyFocusView } from './StudyFocusView';
import type { PlayerStageTab, ThemeColors, TranscriptSyncIssue } from './types';

export interface PlayerStageAreaProps {
  currentEpisode: PodcastEpisode;
  currentChannel?: PodcastChannel | null;
  durationSec: number;
  showLargeArtwork: boolean;
  setShowLargeArtwork: (val: boolean) => void;
  stageTab: PlayerStageTab;
  selectStageTab: (tab: PlayerStageTab) => void;
  cues: TranscriptCue[];
  cuesLoading: boolean;
  translatedParagraphs: string[];
  scriptBlocks?: TranscriptBlockItem[];
  scriptParagraphs: string[];
  translating: boolean;
  translateError: boolean;
  isScriptAlreadyInTargetLang?: boolean;
  scriptCopied: boolean;
  scriptSmallFont?: boolean;
  scriptLargeFont?: boolean;
  scriptHighlightEnabled?: boolean;
  printing: boolean;
  learnerLang: string;
  learnerLangOption: LearnerLanguageOption;
  sourceLangHint?: string | null;
  isPro: boolean;
  studyModeEnabled: boolean;
  studyModeActive?: boolean;
  focusShowOriginalSubtitle?: boolean;
  focusShowTranslationSubtitle?: boolean;
  isDownloading: boolean;
  isDownloaded: boolean;
  colors: ThemeColors;
  isDark?: boolean;
  isFollowingShow?: boolean;
  isTranscribing?: boolean;
  transcribeProgress?: number;
  transcribeStatusText?: string;
  transcribeError?: string | null;
  liveTranslateFallbackReason?: LiveTranslateFallbackReason;
  sttEligibility?: any;
  transcriptSyncIssue?: TranscriptSyncIssue;
  transcriptDriftSec?: number;
  onSwitchToLocalAudio?: () => void;
  onToggleFontSize: () => void;
  onToggleHighlight?: () => void;
  onPrint: () => void;
  onCopy: () => void;
  onLoadMoreTranslate: () => void;
  onSeekTranscript?: (sec: number) => void;
  onToggleStudyMode: () => void;
  onOpenVadSettings: () => void;
  onToggleDownload: () => void;
  onOpenChannelHome?: () => void;
  onToggleFollowShow?: () => void;
  onPlayNext?: () => void;
  onSeek?: (sec: number) => void;
  channelSkipIntroSec?: number | null;
  onSetSkipIntro?: (sec: number) => void;
  onRemoveSkipIntro?: () => void;
  channelSkipEndingSec?: number | null;
  onSetSkipEnding?: (sec: number) => void;
  onRemoveSkipEnding?: () => void;
  abLoop?: AbLoop | null;
  savedAbLoops?: SavedAbLoop[];
  onToggleAbLoopPoint?: () => void;
  onSaveCurrentAbLoop?: () => void;
  onActivateSavedAbLoop?: (loop: SavedAbLoop) => void;
  onDeleteSavedAbLoop?: (id: string) => void;
  onClearCurrentAbLoop?: () => void;
  onGenerateTranscript?: () => void;
  onCancelTranscribe?: () => void;
  onClearTranscript?: () => void;
  onRegenerateTranscript?: () => void;
  onOpenEbook?: () => void;
  onClose?: () => void;
}

export const PlayerStageArea = React.memo(function PlayerStageArea({
  currentEpisode,
  currentChannel,
  durationSec,
  showLargeArtwork,
  setShowLargeArtwork,
  stageTab,
  selectStageTab,
  cues,
  cuesLoading,
  translatedParagraphs,
  scriptBlocks,
  scriptParagraphs,
  translating,
  translateError,
  isScriptAlreadyInTargetLang,
  scriptCopied,
  scriptSmallFont,
  scriptLargeFont,
  scriptHighlightEnabled,
  printing,
  learnerLang,
  learnerLangOption,
  sourceLangHint,
  isPro,
  studyModeEnabled,
  studyModeActive = false,
  focusShowOriginalSubtitle = true,
  focusShowTranslationSubtitle = true,
  isDownloading,
  isDownloaded,
  colors,
  isDark,
  isFollowingShow = false,
  isTranscribing,
  transcribeProgress,
  transcribeStatusText,
  transcribeError,
  liveTranslateFallbackReason,
  sttEligibility,
  transcriptSyncIssue,
  transcriptDriftSec,
  onSwitchToLocalAudio,
  onToggleFontSize,
  onToggleHighlight,
  onPrint,
  onCopy,
  onLoadMoreTranslate,
  onSeekTranscript,
  onToggleStudyMode,
  onOpenVadSettings,
  onToggleDownload,
  onOpenChannelHome,
  onToggleFollowShow,
  onPlayNext,
  onSeek,
  channelSkipIntroSec,
  onSetSkipIntro,
  onRemoveSkipIntro,
  channelSkipEndingSec,
  onSetSkipEnding,
  onRemoveSkipEnding,
  abLoop,
  savedAbLoops,
  onToggleAbLoopPoint,
  onSaveCurrentAbLoop,
  onActivateSavedAbLoop,
  onDeleteSavedAbLoop,
  onClearCurrentAbLoop,
  onGenerateTranscript,
  onCancelTranscribe,
  onClearTranscript,
  onRegenerateTranscript,
  onOpenEbook,
  onClose,
}: PlayerStageAreaProps) {
  // 집중모드: 탐색 UI 없이 현재 chunk 하나만 보여주는 포커스 캔버스.
  // 일반 모드의 탭/스크립트는 그대로 유지된다.
  if (studyModeActive) {
    return (
      <StudyFocusView
        episodeId={currentEpisode.id}
        cues={cues}
        cuesLoading={cuesLoading}
        isTranscribing={isTranscribing}
        learnerLang={learnerLang}
        sourceLangHint={sourceLangHint}
        skipTranslation={isScriptAlreadyInTargetLang}
        showOriginalSubtitle={focusShowOriginalSubtitle}
        showTranslationSubtitle={focusShowTranslationSubtitle}
        isPro={isPro}
        isDark={isDark}
        colors={colors}
        onOpenEbook={onOpenEbook}
      />
    );
  }

  if (showLargeArtwork) {
    return (
      <PlayerArtworkView
        episode={currentEpisode}
        durationSec={durationSec}
        colors={colors}
        onDismissLargeArt={() => setShowLargeArtwork(false)}
      />
    );
  }

  return (
    <View style={styles.compactContainer}>
      {stageTab === 'trackmarks' ? (
        <PlayerTrackmarksView
          durationSec={durationSec}
          channelSkipIntroSec={channelSkipIntroSec}
          channelSkipEndingSec={channelSkipEndingSec}
          colors={colors}
          isDark={isDark ?? false}
          onSeek={onSeek ?? (() => {})}
          onSetSkipIntro={onSetSkipIntro ?? (() => {})}
          onRemoveSkipIntro={onRemoveSkipIntro ?? (() => {})}
          onSetSkipEnding={onSetSkipEnding ?? (() => {})}
          onRemoveSkipEnding={onRemoveSkipEnding ?? (() => {})}
          studyModeActive={studyModeActive}
          abLoop={abLoop}
          savedAbLoops={savedAbLoops}
          onToggleAbLoopPoint={onToggleAbLoopPoint}
          onSaveCurrentAbLoop={onSaveCurrentAbLoop}
          onActivateSavedAbLoop={onActivateSavedAbLoop}
          onDeleteSavedAbLoop={onDeleteSavedAbLoop}
          onClearCurrentAbLoop={onClearCurrentAbLoop}
        />
      ) : stageTab === 'shownotes' ? (
        <PlayerShowNotesView
          episode={currentEpisode}
          channel={currentChannel}
          colors={colors}
          isDark={isDark ?? false}
          onOpenChannelHome={onOpenChannelHome}
        />
      ) : stageTab === 'toc' ? (
        <PlayerTableOfContentsView
          episode={currentEpisode}
          channel={currentChannel}
          colors={colors}
          isDark={isDark ?? false}
          onOpenChannelHome={onOpenChannelHome}
        />
      ) : (
        <PlayerTranscriptView
          stageTab={stageTab}
          cues={cues}
          cuesLoading={cuesLoading}
          translatedParagraphs={translatedParagraphs}
          scriptBlocks={scriptBlocks}
          scriptParagraphs={scriptParagraphs}
          translating={translating}
          translateError={translateError}
          isScriptAlreadyInTargetLang={isScriptAlreadyInTargetLang}
          scriptCopied={scriptCopied}
          scriptSmallFont={scriptSmallFont}
          scriptLargeFont={scriptLargeFont}
          scriptHighlightEnabled={scriptHighlightEnabled}
          printing={printing}
          learnerLang={learnerLang}
          learnerLangOption={learnerLangOption}
          colors={colors}
          isDark={isDark}
          isTranscribing={isTranscribing}
          transcribeProgress={transcribeProgress}
          transcribeStatusText={transcribeStatusText}
          transcribeError={transcribeError}
          liveTranslateFallbackReason={liveTranslateFallbackReason}
          sttEligibility={sttEligibility}
          transcriptSyncIssue={transcriptSyncIssue}
          transcriptDriftSec={transcriptDriftSec}
          onSwitchToLocalAudio={onSwitchToLocalAudio}
          onToggleFontSize={onToggleFontSize}
          onToggleHighlight={onToggleHighlight}
          onPrint={onPrint}
          onCopy={onCopy}
          onLoadMoreTranslate={onLoadMoreTranslate}
          onSeekTime={onSeekTranscript ?? onSeek}
          onGenerateTranscript={onGenerateTranscript}
          onCancelTranscribe={onCancelTranscribe}
          onClearTranscript={onClearTranscript}
          onRegenerateTranscript={onRegenerateTranscript}
          onClose={onClose}
        />
      )}

      <PlayerStageTabs
        stageTab={stageTab}
        colors={colors}
        onSelectTab={selectStageTab}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  compactContainer: {
    flex: 1,
    paddingTop: 0,
    paddingBottom: 0,
  },
});
