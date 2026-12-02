import { useMemo } from 'react';
import { matchesRegionOrLanguage } from '../../../data/fallbackChannels';
import { getCuratedArchiveChannels, normalizeFeedKey } from '../../../db/storage';
import { PodcastChannel } from '../../../types/podcast';

interface UseFeedCurationParams {
  region: string;
  curated: PodcastChannel[];
  charts: PodcastChannel[];
  deadFeedUrls: Set<string>;
  enrichChannelWithTags: (ch: PodcastChannel) => PodcastChannel;
}

export function useFeedCuration({
  region,
  curated,
  charts,
  deadFeedUrls,
  enrichChannelWithTags,
}: UseFeedCurationParams) {
  const archiveChannels = useMemo(() => {
    return getCuratedArchiveChannels(region).map(enrichChannelWithTags);
  }, [region, enrichChannelWithTags]);

  const honeyVoiceChannels = useMemo(() => {
    const list: PodcastChannel[] = [];
    const seen = new Set<string>();
    const candidates = [...archiveChannels, ...curated, ...charts];
    for (const c of candidates) {
      const k = normalizeFeedKey(c.feedUrl || '') || c.id;
      if (!k || seen.has(k)) continue;
      const feedKey = normalizeFeedKey(c.feedUrl || '');
      if (deadFeedUrls.has(k) || (feedKey && deadFeedUrls.has(feedKey))) continue;
      const enriched = enrichChannelWithTags(c);
      if (enriched.isHoneyVoice && matchesRegionOrLanguage(enriched, region)) {
        seen.add(k);
        list.push(enriched);
      }
    }
    return list;
  }, [archiveChannels, curated, charts, deadFeedUrls, enrichChannelWithTags, region]);

  const archivalChannels = useMemo(() => {
    const list: PodcastChannel[] = [];
    const seen = new Set<string>();
    const candidates = [...archiveChannels, ...curated, ...charts];
    for (const c of candidates) {
      const k = normalizeFeedKey(c.feedUrl || '') || c.id;
      if (!k || seen.has(k)) continue;
      const feedKey = normalizeFeedKey(c.feedUrl || '');
      if (deadFeedUrls.has(k) || (feedKey && deadFeedUrls.has(feedKey))) continue;
      const enriched = enrichChannelWithTags(c);
      if (enriched.isArchival && matchesRegionOrLanguage(enriched, region)) {
        seen.add(k);
        list.push(enriched);
      }
    }
    return list;
  }, [archiveChannels, curated, charts, deadFeedUrls, enrichChannelWithTags, region]);

  // 홈 화면 섹션 노출용 셔플 리스트 (결정론적 의사 난수 기반 순수 셔플)
  const randomHoneyChannels = useMemo(() => {
    if (honeyVoiceChannels.length <= 1) return honeyVoiceChannels;
    const shuffled = [...honeyVoiceChannels];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j =
        ((shuffled[i].id?.length || 0) * 31 +
          (shuffled[i].title?.charCodeAt(0) || 0) +
          i * 17) %
        (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }, [honeyVoiceChannels]);

  const randomArchivalChannels = useMemo(() => {
    if (archivalChannels.length <= 1) return archivalChannels;
    const shuffled = [...archivalChannels];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j =
        ((shuffled[i].id?.length || 0) * 31 +
          (shuffled[i].title?.charCodeAt(0) || 0) +
          i * 17) %
        (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }, [archivalChannels]);

  const endedLegendChannels = honeyVoiceChannels;

  const calmHealingChannels = useMemo(() => {
    const list: PodcastChannel[] = [];
    const seen = new Set<string>();
    const candidates = [...archiveChannels, ...curated, ...charts];
    for (const c of candidates) {
      const k = normalizeFeedKey(c.feedUrl || '') || c.id;
      if (!k || seen.has(k)) continue;
      const enriched = enrichChannelWithTags(c);
      if (
        matchesRegionOrLanguage(enriched, region) &&
        (enriched.toneCategory === 'calm' ||
          enriched.isBooks ||
          enriched.mood === 'sleep' ||
          enriched.voiceTone?.includes('치유') ||
          enriched.voiceTone?.includes('차분'))
      ) {
        seen.add(k);
        list.push(enriched);
      }
    }
    return list;
  }, [archiveChannels, curated, charts, enrichChannelWithTags, region]);

  const spotlightChannel = useMemo(() => {
    const withDescAndSpecial = honeyVoiceChannels.find(
      (c) =>
        Boolean(c.voiceDescription) &&
        c.isHoneyVoice &&
        Boolean(c.artworkUrl)
    );
    if (withDescAndSpecial) return withDescAndSpecial;

    const withDesc = archiveChannels.find(
      (c) => Boolean(c.voiceDescription) && Boolean(c.artworkUrl)
    );
    if (withDesc) return withDesc;

    return honeyVoiceChannels[0] || archiveChannels[0] || null;
  }, [honeyVoiceChannels, archiveChannels]);

  return {
    archiveChannels,
    honeyVoiceChannels,
    archivalChannels,
    randomHoneyChannels,
    randomArchivalChannels,
    endedLegendChannels,
    calmHealingChannels,
    spotlightChannel,
  };
}
