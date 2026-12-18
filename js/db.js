// Stockage local : localStorage (réglages) + IndexedDB (historique des sessions)
const SETTINGS_KEY = 'pomodoro_settings_v1';
const NOTES_KEY = 'pomodoro_notes_v1';
const DB_NAME = 'PomodoroDB';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

export const DEFAULT_SETTINGS = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLong: 4,
  autoStartBreak: false,
  wakeLock: true,
  soundEnabled: true,
  theme: 'auto' // 'auto' | 'light' | 'dark'
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadNotes() {
  return localStorage.getItem(NOTES_KEY) || '';
}

export function saveNotes(text) {
  localStorage.setItem(NOTES_KEY, text);
}

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
        store.createIndex('date', 'date', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function addSession(session) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).add({
      date: session.date || new Date().toISOString(),
      duration: session.duration, // en minutes
      tag: session.tag || 'Travail',
      completed: true
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllSessions() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function exportAllData() {
  const sessions = await getAllSessions();
  return {
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    notes: loadNotes(),
    sessions
  };
}

export async function importAllData(payload) {
  if (payload.settings) saveSettings({ ...DEFAULT_SETTINGS, ...payload.settings });
  if (typeof payload.notes === 'string') saveNotes(payload.notes);
  if (Array.isArray(payload.sessions)) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const s of payload.sessions) {
        const clean = { date: s.date, duration: s.duration, tag: s.tag || 'Travail', completed: true };
        store.add(clean);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
