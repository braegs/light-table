import type { Clip, CustomSound, Fps, OnionSettings, PlayMode } from '../types';

const DB_NAME = 'light-table';
const STORE = 'project';
const KEY = 'autosave';

export type SavedProject = {
  version: 1;
  name: string;
  fps: Fps;
  playMode: PlayMode;
  onion: OnionSettings;
  currentIndex: number;
  frames: { id: string; png: Blob; guide: Blob | null }[];
  clips: Clip[];
  customSounds: CustomSound[];
  savedAt: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open storage'));
  });
}

export async function loadAutosave(): Promise<SavedProject | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => {
        const value = request.result as SavedProject | undefined;
        if (!value || value.version !== 1 || !Array.isArray(value.frames) || value.frames.length === 0) {
          resolve(null);
          return;
        }
        resolve(value);
      };
      request.onerror = () => reject(request.error || new Error('Could not read the saved cartoon'));
    });
  } finally {
    db.close();
  }
}

export async function writeAutosave(project: SavedProject): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(project, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save'));
    });
  } finally {
    db.close();
  }
}

export async function clearAutosave(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not clear the save'));
    });
  } finally {
    db.close();
  }
}
