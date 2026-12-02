import { Platform } from 'react-native';
import { updateSubscriptionFeedUrl } from '../../db/storage';
import { REQUEST_TIMEOUT_MS } from './xmlUtils';

export async function fetchTextWithTimeout(url: string): Promise<string> {
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  const targetUrl = isWeb ? `/api/proxy/rss?url=${encodeURIComponent(url)}` : url;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(targetUrl, {
        signal: controller.signal,
        ...(isWeb
          ? {}
          : {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PodcastApp/1.0',
                Accept:
                  'application/rss+xml, application/rdf+xml;q=0.9, application/xml;q=0.8, text/xml;q=0.7, text/html;q=0.6, */*;q=0.1',
              },
            }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }

      const finalUrl = isWeb
        ? response.headers.get('x-final-url') || ''
        : response.url || '';
      if (finalUrl && finalUrl !== url && finalUrl.startsWith('http')) {
        try {
          updateSubscriptionFeedUrl(url, finalUrl);
        } catch {
          // Non-fatal
        }
      }

      return await response.text();
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  throw lastError;
}
