/**
 * IndexedDB fallback storage helpers for Web offline podcast audio binaries.
 * Used on LAN HTTP (non-secure contexts) or browsers without OPFS writable support.
 */

const IDB_NAME = 'podnyangi_web_audio';
const IDB_VERSION = 1;
const IDB_STORE_AUDIO = 'audio_files';

function openAudioIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_AUDIO)) {
          db.createObjectStore(IDB_STORE_AUDIO);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function withIdbStore<T, R = unknown>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<R> | void,
  extractResult: (reqResult: R) => T,
  fallback: T,
  rejectOnError = false
): Promise<T> {
  return openAudioIdb().then((db) => {
    if (!db) {
      return rejectOnError
        ? Promise.reject(new Error('IndexedDB를 사용할 수 없습니다.'))
        : fallback;
    }
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finishOk = (value: T) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      const finishErr = (err: unknown) => {
        if (!settled) {
          settled = true;
          if (rejectOnError) reject(err);
          else resolve(fallback);
        }
      };
      try {
        const tx = db.transaction(IDB_STORE_AUDIO, mode);
        const store = tx.objectStore(IDB_STORE_AUDIO);
        const req = run(store);
        let capturedResult: T = fallback;
        if (req) {
          req.onsuccess = () => {
            capturedResult = extractResult(req.result);
          };
          req.onerror = () => finishErr(req.error ?? new Error('IndexedDB 요청 실패'));
        }
        tx.oncomplete = () => {
          db.close();
          finishOk(capturedResult);
        };
        tx.onerror = () => {
          const err = tx.error ?? new Error('IndexedDB 오류');
          db.close();
          finishErr(err);
        };
        tx.onabort = () => {
          const err = tx.error ?? new Error('IndexedDB 작업이 중단되었습니다.');
          db.close();
          finishErr(err);
        };
      } catch (err) {
        db.close();
        finishErr(err);
      }
    });
  });
}

export function idbGetAllKeys(): Promise<string[]> {
  return withIdbStore<string[], IDBValidKey[]>(
    'readonly',
    (store) => store.getAllKeys(),
    (res) => (Array.isArray(res) ? res.filter((k): k is string => typeof k === 'string') : []),
    []
  );
}

export function idbGetBlob(key: string): Promise<Blob | null> {
  return withIdbStore<Blob | null, unknown>(
    'readonly',
    (store) => store.get(key),
    (value) => {
      if (value instanceof Blob && value.size > 0) return value;
      if (value && typeof value === 'object' && 'blob' in value) {
        const b = (value as { blob?: unknown }).blob;
        if (b instanceof Blob && b.size > 0) return b;
      }
      return null;
    },
    null
  );
}

export function idbPutBlob(key: string, blob: Blob): Promise<void> {
  return withIdbStore<void>(
    'readwrite',
    (store) => {
      store.put(blob, key);
    },
    () => undefined,
    undefined,
    true
  );
}

export function idbDeleteKey(key: string): Promise<void> {
  return withIdbStore<void>(
    'readwrite',
    (store) => {
      store.delete(key);
    },
    () => undefined,
    undefined
  );
}
