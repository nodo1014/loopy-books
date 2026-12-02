/**
 * Re-export facade for summary, translation, curated channel services, and language utilities.
 * Maintains 100% backward compatibility with all existing imports across the application.
 */

// Curated channels & worker config
export {
  WORKER_BASE_URL,
  REQUEST_TIMEOUT_MS,
  matchesRegionOrLanguage,
  getFallbackCuratedChannels,
  fetchCuratedChannels,
  syncTagsFromRemote,
} from './curatedService';

export {
  DEFAULT_CURATION_PLUGIN_URL,
  checkAndUpdateCurationPlugin,
  maybeAutoUpdateCurationPlugin,
  getCurationPluginStatus,
  getCurationPluginUrl,
  setCurationPluginUrl,
  isCurationAutoUpdateEnabled,
  setCurationAutoUpdateEnabled,
  resetCurationPlugin,
  type CurationPluginStatus,
  type CurationUpdateResult,
} from './curationPluginService';

// Fallback curated channels static catalog
export { FALLBACK_CURATED_CHANNELS } from '../data/fallbackChannels';

// Gemini episode 3-line summary logic
export {
  fetchEpisodeSummary,
  buildFallbackSummary,
} from './summaryService';

// Multi-language translation engine
export {
  getOnDeviceTranslationStatus,
  prepareOnDeviceTranslationPack,
  translateParagraphsOnDevice,
  translateChunkWithGoogle,
  translateTranscriptParagraphs,
  translateTitles,
  translateTitlesToKorean,
  type OnDeviceTranslationStatus,
} from './translationService';

// Language detection utilities
export {
  ANY_LETTER_REGEX,
  NON_LATIN_REGEX,
  needsTranslation,
  needsKoreanTranslation,
} from '../utils/language';
