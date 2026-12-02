import { getLearnerLanguageOption } from '../i18n/languages';
import { PodcastEpisode } from '../types/podcast';
import { stripHtml } from './rssParser';
import { REQUEST_TIMEOUT_MS, WORKER_BASE_URL } from './curatedService';

export function buildFallbackSummary(episode: PodcastEpisode): string[] {
  const cleaned = stripHtml(episode.description || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return [
      episode.title,
      `${episode.channelTitle} 에피소드입니다.`,
    ];
  }

  const sentences = cleaned
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);

  if (sentences.length >= 3) {
    return sentences.slice(0, 3).map((s) => (s.length > 140 ? `${s.slice(0, 137)}...` : s));
  }

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if ((current + ' ' + word).trim().length > 110) {
      lines.push(current.trim());
      current = word;
      if (lines.length === 3) break;
    } else {
      current = `${current} ${word}`.trim();
    }
  }

  if (lines.length < 3 && current.trim()) {
    lines.push(current.trim());
  }

  return lines.slice(0, 3);
}

/**
 * Request an AI summary (3 concise bullets) for an episode from the Worker,
 * gracefully falling back to 3 concise lines extracted from the episode description.
 */
export async function fetchEpisodeSummary(
  episode: PodcastEpisode,
  targetLang = 'ko'
): Promise<string[]> {
  if (!WORKER_BASE_URL) {
    return buildFallbackSummary(episode);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const langOpt = getLearnerLanguageOption(targetLang);

  try {
    const response = await fetch(`${WORKER_BASE_URL}/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        episodeId: episode.id,
        title: episode.title,
        channelTitle: episode.channelTitle,
        description: episode.description,
        targetLang: langOpt.code,
        targetLangName: langOpt.promptName,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return buildFallbackSummary(episode);
    }

    const data = (await response.json()) as unknown;
    const rawLines = Array.isArray(data)
      ? data
      : data && typeof data === 'object'
        ? ((data as { bullets?: unknown[]; summary?: unknown[]; lines?: unknown[] }).bullets ??
            (data as { summary?: unknown[] }).summary ??
            (data as { lines?: unknown[] }).lines ??
            [])
        : [];

    const bullets = rawLines
      .map((line) => String(line).trim())
      .filter(Boolean)
      .slice(0, 3);

    return bullets.length > 0 ? bullets : buildFallbackSummary(episode);
  } catch {
    return buildFallbackSummary(episode);
  } finally {
    clearTimeout(timeoutId);
  }
}
