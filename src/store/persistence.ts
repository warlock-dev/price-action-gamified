import { Candle } from '../types/trading';

const DB_NAME = 'pa_replay_db';
const DB_VERSION = 1;
const STORE_CANDLES = 'datasets';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CANDLES)) {
        db.createObjectStore(STORE_CANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCandlesToIdb(datasetId: string, candles: Candle[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CANDLES, 'readwrite');
      tx.objectStore(STORE_CANDLES).put(candles, datasetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully degrade if IndexedDB is disabled in private mode
  }
}

export async function loadCandlesFromIdb(datasetId: string): Promise<Candle[] | null> {
  try {
    const db = await openDb();
    const result = await new Promise<Candle[] | null>((resolve, reject) => {
      const tx = db.transaction(STORE_CANDLES, 'readonly');
      const req = tx.objectStore(STORE_CANDLES).get(datasetId);
      req.onsuccess = () => resolve((req.result as Candle[] | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteCandlesFromIdb(datasetId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CANDLES, 'readwrite');
      tx.objectStore(STORE_CANDLES).delete(datasetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
