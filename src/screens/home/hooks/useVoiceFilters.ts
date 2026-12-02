import { useCallback, useMemo, useState } from 'react';
import { VoiceToneFilter } from '../../../types/podcast';
import {
  VoiceGenderFilter,
  VoiceHostFilter,
  VoiceTargetFilter,
} from '../types';

export function useVoiceFilters() {
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [genderFilter, setGenderFilter] = useState<VoiceGenderFilter>('전체');
  const [targetFilter, setTargetFilter] = useState<VoiceTargetFilter>('전체');
  const [hostFilter, setHostFilter] = useState<VoiceHostFilter>('전체');
  const [toneFilter, setToneFilter] = useState<VoiceToneFilter>('전체');
  const [theaterOnly, setTheaterOnly] = useState(false);
  const [legendOnly, setLegendOnly] = useState(false);
  const [endedOnly, setEndedOnly] = useState(false);
  const [voiceActorOnly, setVoiceActorOnly] = useState(false);
  const [transcriptOnly, setTranscriptOnly] = useState(false);

  const resetAllVoiceFilters = useCallback(() => {
    setGenderFilter('전체');
    setTargetFilter('전체');
    setHostFilter('전체');
    setToneFilter('전체');
    setTheaterOnly(false);
    setLegendOnly(false);
    setEndedOnly(false);
    setVoiceActorOnly(false);
    setTranscriptOnly(false);
  }, []);

  const activeFilterCount = useMemo(() => {
    return (
      (genderFilter !== '전체' ? 1 : 0) +
      (targetFilter !== '전체' ? 1 : 0) +
      (hostFilter !== '전체' ? 1 : 0) +
      (toneFilter !== '전체' ? 1 : 0) +
      (voiceActorOnly ? 1 : 0) +
      (theaterOnly ? 1 : 0) +
      (legendOnly ? 1 : 0) +
      (endedOnly ? 1 : 0) +
      (transcriptOnly ? 1 : 0)
    );
  }, [
    endedOnly,
    genderFilter,
    hostFilter,
    legendOnly,
    targetFilter,
    theaterOnly,
    toneFilter,
    transcriptOnly,
    voiceActorOnly,
  ]);

  return useMemo(
    () => ({
      filterModalOpen,
      setFilterModalOpen,
      genderFilter,
      setGenderFilter,
      targetFilter,
      setTargetFilter,
      hostFilter,
      setHostFilter,
      toneFilter,
      setToneFilter,
      theaterOnly,
      setTheaterOnly,
      legendOnly,
      setLegendOnly,
      endedOnly,
      setEndedOnly,
      voiceActorOnly,
      setVoiceActorOnly,
      transcriptOnly,
      setTranscriptOnly,
      resetAllVoiceFilters,
      activeFilterCount,
    }),
    [
      filterModalOpen,
      genderFilter,
      targetFilter,
      hostFilter,
      toneFilter,
      theaterOnly,
      legendOnly,
      endedOnly,
      voiceActorOnly,
      transcriptOnly,
      resetAllVoiceFilters,
      activeFilterCount,
    ]
  );
}

export type VoiceFiltersHook = ReturnType<typeof useVoiceFilters>;
