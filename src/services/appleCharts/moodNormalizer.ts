import { countryToLanguage } from '../../i18n/languages';
import { detectKnownDaiByUrl } from '../daiDetection';
import { ChartCategory, PodcastChannel } from '../../types/podcast';
import { ItunesLookupResult } from './types';

export function mapGenreToMood(genres?: string[], primaryGenre?: string): ChartCategory | string {
  const primaryLower = (primaryGenre ?? '').toLowerCase();
  const allGenres = [...(genres ?? []), ...(primaryGenre ? [primaryGenre] : [])]
    .join(' ')
    .toLowerCase();

  // Keep true crime separate (shown in '기타 인기' instead of leaking into TV & Film / late-night)
  if (allGenres.includes('true crime') || allGenres.includes('범죄')) {
    return primaryGenre || 'True Crime';
  }

  // Comedy / humor banter goes to its own dedicated 'comedy-talk' category
  if (
    allGenres.includes('comedy') ||
    allGenres.includes('코미디') ||
    allGenres.includes('humor') ||
    allGenres.includes('유머')
  ) {
    return 'comedy-talk';
  }

  // News-first primary genres belong in news-daily (unless explicitly tech/business)
  if (
    primaryLower.includes('news') ||
    primaryLower.includes('politics') ||
    primaryLower.includes('government') ||
    primaryLower.includes('뉴스')
  ) {
    return 'news-daily';
  }

  // Language learning shows (e.g. All Ears English) belong in humanities/education even if tagged with secondary Business
  if (primaryLower.includes('language learning')) {
    return 'humanities';
  }

  // Business / investing / technology / science
  if (
    primaryLower.includes('business') ||
    primaryLower.includes('investing') ||
    primaryLower.includes('technology') ||
    primaryLower.includes('science') ||
    primaryLower.includes('비즈니스') ||
    primaryLower.includes('기술') ||
    allGenres.includes('business') ||
    allGenres.includes('investing') ||
    allGenres.includes('technology') ||
    allGenres.includes('science') ||
    allGenres.includes('비즈니스') ||
    allGenres.includes('기술')
  ) {
    return 'business-tech';
  }

  // Late-night calm / reading / music / film / self-reflection / healing
  if (
    allGenres.includes('books') ||
    allGenres.includes('music') ||
    allGenres.includes('tv & film') ||
    allGenres.includes('film') ||
    allGenres.includes('mental health') ||
    allGenres.includes('self-improvement') ||
    allGenres.includes('religion') ||
    allGenres.includes('spirituality') ||
    allGenres.includes('meditation') ||
    allGenres.includes('arts') ||
    allGenres.includes('도서') ||
    allGenres.includes('책') ||
    allGenres.includes('음악') ||
    allGenres.includes('영화') ||
    allGenres.includes('명상') ||
    allGenres.includes('힐링')
  ) {
    return 'late-night';
  }

  if (
    allGenres.includes('news') ||
    allGenres.includes('politics') ||
    allGenres.includes('government') ||
    allGenres.includes('뉴스')
  ) {
    return 'news-daily';
  }

  if (
    allGenres.includes('society') ||
    allGenres.includes('culture') ||
    allGenres.includes('history') ||
    allGenres.includes('education') ||
    allGenres.includes('personal journals') ||
    allGenres.includes('language learning') ||
    allGenres.includes('사회') ||
    allGenres.includes('인문') ||
    allGenres.includes('교육')
  ) {
    return 'humanities';
  }

  return primaryGenre || 'humanities';
}

export function inferGenreMood(genreId?: string): string | undefined {
  switch (genreId) {
    case '1498':
      return '언어 학습';
    case '1520':
      return '키즈·동화';
    case '1517':
      return '수면·마음';
    case '1484':
    case '1483':
      return '드라마';
    case '1516':
      return '심야·베드타임';
    default:
      return undefined;
  }
}

export function mapItunesResultToChannel(
  item: ItunesLookupResult,
  country: string,
  fallbackGenres?: string[],
  genreId?: string
): PodcastChannel | null {
  const feedUrl = item.feedUrl?.trim();
  if (!feedUrl) {
    return null;
  }

  const id = String(item.collectionId ?? item.trackId ?? feedUrl);
  const title = (item.collectionName ?? item.trackName ?? 'Untitled Podcast').trim();
  const author = (item.artistName ?? 'Unknown').trim();
  const artworkUrl = (item.artworkUrl600 ?? item.artworkUrl100 ?? '').trim();
  const inferred = inferGenreMood(genreId);
  const mood =
    inferred ?? mapGenreToMood(item.genres ?? fallbackGenres, item.primaryGenreName);

  return {
    id,
    title,
    author,
    language: countryToLanguage(country),
    country,
    mood,
    isKids: genreId === '1520' ? true : undefined,
    hasDai: detectKnownDaiByUrl(feedUrl),
    feedUrl,
    artworkUrl,
  };
}
