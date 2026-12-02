export interface WebWaveformEnvelope {
  amplitudes: Float32Array;
  rmsDb: Float32Array;
  peakDb: Float32Array;
  duration: number;
  framesPerSecond: number;
  peakDbMax: number;
}

interface StoredWaveformRecord {
  updatedAt: number;
  buffer: ArrayBuffer;
}

const IDB_WAVEFORM_NAME = 'podnyangi_web_waveform';
const IDB_WAVEFORM_VERSION = 1;
const IDB_WAVEFORM_STORE = 'waveforms_v1';
const WAVEFORM_MAGIC = 0x57564631; // 'WVF1'
const HEADER_BYTES = 24;
const MAX_IDB_WAVEFORMS = 30;

function openWaveformIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_WAVEFORM_NAME, IDB_WAVEFORM_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_WAVEFORM_STORE)) {
          db.createObjectStore(IDB_WAVEFORM_STORE);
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

function packWaveformEnvelope(data: WebWaveformEnvelope): ArrayBuffer {
  const totalFrames = Math.min(
    data.amplitudes.length,
    data.rmsDb.length,
    data.peakDb.length
  );
  const buffer = new ArrayBuffer(HEADER_BYTES + totalFrames * 12);
  const view = new DataView(buffer);
  view.setUint32(0, WAVEFORM_MAGIC, true);
  view.setInt32(4, data.framesPerSecond, true);
  view.setUint32(8, totalFrames, true);
  view.setFloat32(12, data.peakDbMax, true);
  view.setFloat64(16, data.duration, true);

  let offset = HEADER_BYTES;
  new Float32Array(buffer, offset, totalFrames).set(
    data.amplitudes.subarray(0, totalFrames)
  );
  offset += totalFrames * 4;
  new Float32Array(buffer, offset, totalFrames).set(
    data.rmsDb.subarray(0, totalFrames)
  );
  offset += totalFrames * 4;
  new Float32Array(buffer, offset, totalFrames).set(
    data.peakDb.subarray(0, totalFrames)
  );

  return buffer;
}

function unpackWaveformEnvelope(buffer: ArrayBuffer): WebWaveformEnvelope | null {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER_BYTES) {
    return null;
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== WAVEFORM_MAGIC) {
    return null;
  }
  const framesPerSecond = view.getInt32(4, true);
  const totalFrames = view.getUint32(8, true);
  const peakDbMax = view.getFloat32(12, true);
  const duration = view.getFloat64(16, true);

  if (
    framesPerSecond <= 0 ||
    totalFrames === 0 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    buffer.byteLength !== HEADER_BYTES + totalFrames * 12
  ) {
    return null;
  }

  let offset = HEADER_BYTES;
  const amplitudes = new Float32Array(buffer, offset, totalFrames).slice();
  offset += totalFrames * 4;
  const rmsDb = new Float32Array(buffer, offset, totalFrames).slice();
  offset += totalFrames * 4;
  const peakDb = new Float32Array(buffer, offset, totalFrames).slice();

  return {
    amplitudes,
    rmsDb,
    peakDb,
    duration,
    framesPerSecond,
    peakDbMax,
  };
}

export async function loadWebWaveformFromIdb(
  mediaKey: string
): Promise<WebWaveformEnvelope | null> {
  if (!mediaKey) return null;
  const db = await openWaveformIdb();
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: WebWaveformEnvelope | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(IDB_WAVEFORM_STORE, 'readonly');
      const store = tx.objectStore(IDB_WAVEFORM_STORE);
      const req = store.get(mediaKey);
      let decoded: WebWaveformEnvelope | null = null;

      req.onsuccess = () => {
        const rec = req.result as StoredWaveformRecord | undefined;
        if (rec?.buffer) {
          decoded = unpackWaveformEnvelope(rec.buffer);
        }
      };
      req.onerror = () => finish(null);
      tx.oncomplete = () => {
        db.close();
        finish(decoded);
      };
      tx.onerror = () => {
        db.close();
        finish(null);
      };
      tx.onabort = () => {
        db.close();
        finish(null);
      };
    } catch {
      db.close();
      finish(null);
    }
  });
}

async function pruneWaveformIdbIfNeeded(
  db: IDBDatabase,
  keepKey: string
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_WAVEFORM_STORE, 'readwrite');
      const store = tx.objectStore(IDB_WAVEFORM_STORE);
      const entries: { key: string; updatedAt: number }[] = [];
      const cursorReq = store.openCursor();

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string') {
            const val = cursor.value as Partial<StoredWaveformRecord> | undefined;
            entries.push({
              key: cursor.key,
              updatedAt: typeof val?.updatedAt === 'number' ? val.updatedAt : 0,
            });
          }
          cursor.continue();
          return;
        }

        if (entries.length > MAX_IDB_WAVEFORMS) {
          entries.sort((a, b) => a.updatedAt - b.updatedAt);
          let toDelete = entries.length - MAX_IDB_WAVEFORMS;
          for (const item of entries) {
            if (toDelete <= 0) break;
            if (item.key === keepKey) continue;
            store.delete(item.key);
            toDelete -= 1;
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveWebWaveformToIdb(
  mediaKey: string,
  data: WebWaveformEnvelope
): Promise<void> {
  if (!mediaKey || data.amplitudes.length === 0) return;
  const db = await openWaveformIdb();
  if (!db) return;

  try {
    const buffer = packWaveformEnvelope(data);
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      try {
        const tx = db.transaction(IDB_WAVEFORM_STORE, 'readwrite');
        const store = tx.objectStore(IDB_WAVEFORM_STORE);
        const record: StoredWaveformRecord = {
          updatedAt: Date.now(),
          buffer,
        };
        store.put(record, mediaKey);
        tx.oncomplete = finish;
        tx.onerror = finish;
        tx.onabort = finish;
      } catch {
        finish();
      }
    });
    await pruneWaveformIdbIfNeeded(db, mediaKey);
  } finally {
    db.close();
  }
}
