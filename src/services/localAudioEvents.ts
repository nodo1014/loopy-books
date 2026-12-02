type LocalAudioReadyListener = (episodeId: string, localUri: string) => void;

const listeners = new Set<LocalAudioReadyListener>();

/**
 * Subscribe to notifications when an episode's local audio file
 * (offline download or VAD/STT cache) becomes available on disk.
 */
export function subscribeLocalAudioReady(listener: LocalAudioReadyListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyLocalAudioReady(episodeId: string, localUri: string): void {
  if (!episodeId || !localUri) return;
  listeners.forEach((cb) => {
    try {
      cb(episodeId, localUri);
    } catch {
      // Non-fatal listener guard
    }
  });
}
