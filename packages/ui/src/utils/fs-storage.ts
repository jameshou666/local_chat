// ──────────────────────────────────────────────────────
// fs-storage.ts — File System Access API + localStorage fallback
// Provides a unified storage interface for the verve-gant UI.
// ──────────────────────────────────────────────────────

import type { Conversation, Message, Settings } from '../types';
import {
  load, save,
  loadSettings as lsLoadSettings, saveSettings as lsSaveSettings,
  loadConversations as lsLoadConvs, saveConversations as lsSaveConvs,
  loadMessages as lsLoadMessages, saveMessages as lsSaveMessages,
} from './storage';
import { normalizeSettings } from '../types';

// ── Types ────────────────────────────────────────────

export type StorageMode = 'fs' | 'local';

interface FsStorageState {
  mode: StorageMode;
  rootHandle: FileSystemDirectoryHandle | null;
}

// ── IndexedDB helpers for storing the FSA handle ─────

const DB_NAME = 'verve_fs_db';
const DB_VERSION = 1;
const STORE_NAME = 'handles';
const HANDLE_KEY = 'verve_fs_handle';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function retrieveHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function removeStoredHandle(): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

// ── FSA file read/write helpers ──────────────────────

async function readFSFile(root: FileSystemDirectoryHandle, filePath: string): Promise<string | null> {
  try {
    const parts = filePath.split('/');
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i]);
    }
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1]);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

async function writeFSFile(root: FileSystemDirectoryHandle, filePath: string, data: string): Promise<void> {
  const parts = filePath.split('/');
  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

// ── State singleton ──────────────────────────────────

let _state: FsStorageState = {
  mode: 'local',
  rootHandle: null,
};

// Event name for handle-invalid notifications
const HANDLE_INVALIDATED_EVENT = 'fs-handle-invalidated';

// ── Internal helpers ─────────────────────────────────

async function degradeToLocal(reason: string): Promise<void> {
  console.warn(`[fs-storage] Degrading to localStorage: ${reason}`);
  _state.mode = 'local';
  _state.rootHandle = null;
  await removeStoredHandle();
  window.dispatchEvent(new CustomEvent(HANDLE_INVALIDATED_EVENT, { detail: reason }));
}

// ── Debounced message saving ─────────────────────────

const _debounceMap = new Map<string, { timer: ReturnType<typeof setTimeout>; convId: string; msgs: Message[] }>();

function scheduleMessageSave(convId: string, msgs: Message[]): void {
  const existing = _debounceMap.get(convId);
  if (existing) clearTimeout(existing.timer);

  const timer = setTimeout(async () => {
    _debounceMap.delete(convId);
    if (_state.mode === 'fs' && _state.rootHandle) {
      try {
        await writeFSFile(_state.rootHandle, `conversations/${convId}.json`, JSON.stringify(msgs));
      } catch (e: any) {
        if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
          await degradeToLocal(`FSA write failed for ${convId}: ${e.message}`);
          // Fall through to save via localStorage
        } else {
          console.error(`[fs-storage] FSA write error for ${convId}:`, e);
          return;
        }
      }
    }
    // If mode switched to local during the catch, save via localStorage
    if (_state.mode === 'local') {
      lsSaveMessages(convId, msgs);
    }
  }, 300);

  _debounceMap.set(convId, { timer, convId, msgs });
}

async function flushMessageSaves(): Promise<void> {
  // Flush all pending debounced saves synchronously
  for (const [convId, entry] of _debounceMap) {
    clearTimeout(entry.timer);
    _debounceMap.delete(convId);
    if (_state.mode === 'fs' && _state.rootHandle) {
      try {
        await writeFSFile(_state.rootHandle, `conversations/${convId}.json`, JSON.stringify(entry.msgs));
      } catch (e: any) {
        if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
          await degradeToLocal(`FSA flush failed for ${convId}: ${e.message}`);
          lsSaveMessages(convId, entry.msgs);
        }
      }
    } else {
      lsSaveMessages(convId, entry.msgs);
    }
  }
}

// ── Public API ───────────────────────────────────────

/**
 * Check whether the File System Access API is available in the current browser.
 */
export function isFsApiAvailable(): boolean {
  return 'showDirectoryPicker' in window;
}

/**
 * Initialize the storage layer. Called once at app startup.
 * If a stored FSA handle exists and is valid, switches to FSA mode.
 */
export async function initStorage(): Promise<void> {
  if (!isFsApiAvailable()) {
    _state.mode = 'local';
    return;
  }

  const storedHandle = await retrieveHandle();
  if (storedHandle) {
    try {
      const h = storedHandle as any;
      const perm = await h.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        _state.mode = 'fs';
        _state.rootHandle = storedHandle;
        return;
      }
      // Permission not granted — try requesting
      const reqPerm = await h.requestPermission({ mode: 'readwrite' });
      if (reqPerm === 'granted') {
        _state.mode = 'fs';
        _state.rootHandle = storedHandle;
        return;
      }
      // User denied — clear handle and use local
      await removeStoredHandle();
      _state.mode = 'local';
    } catch {
      await removeStoredHandle();
      _state.mode = 'local';
    }
  }
}

/**
 * Open a directory picker and authorize FSA storage.
 * Returns true if the user selected and authorized a directory.
 */
export async function chooseDataDir(): Promise<boolean> {
  if (!isFsApiAvailable()) return false;

  try {
    const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    const opts: any = { mode: 'readwrite' };
    const perm = await handle.queryPermission(opts);
    if (perm !== 'granted') {
      const reqPerm = await handle.requestPermission(opts);
      if (reqPerm !== 'granted') {
        return false;
      }
    }

    _state.rootHandle = handle;
    _state.mode = 'fs';
    await storeHandle(handle);

    // Migrate existing data from localStorage to FSA
    await migrateLocalToFs();
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the current storage mode.
 */
export function getStorageMode(): StorageMode {
  return _state.mode;
}

/**
 * Get the directory name from the handle (for display).
 */
export async function getDataDirName(): Promise<string | null> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    try {
      return _state.rootHandle.name;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Disconnect the data directory: clear stored handle, switch to localStorage.
 */
export async function disconnectDataDir(): Promise<void> {
  try {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
    };
  } catch { /* ignore */ }
  await degradeToLocal('用户手动断开目录');
}

// ── Migrate existing localStorage data to FSA ────────

async function migrateLocalToFs(): Promise<void> {
  if (!_state.rootHandle) return;

  try {
    // Migrate settings
    const settings = lsLoadSettings();
    if (settings) {
      await writeFSFile(_state.rootHandle, 'settings.json', JSON.stringify(settings));
    }

    // Migrate conversations list
    const convs = lsLoadConvs();
    if (convs.length > 0) {
      await writeFSFile(_state.rootHandle, 'conversations.json', JSON.stringify(convs));

      // Migrate messages for each conversation
      for (const conv of convs) {
        const msgs = lsLoadMessages(conv.id);
        if (msgs.length > 0) {
          await writeFSFile(_state.rootHandle, `conversations/${conv.id}.json`, JSON.stringify(msgs));
        }
      }
    }

    // Migrate TTFT
    const ttft = loadTTFT();
    if (ttft && Object.keys(ttft).length > 0) {
      await writeFSFile(_state.rootHandle, 'ttft.json', JSON.stringify(ttft));
    }
  } catch (e) {
    console.error('[fs-storage] Migration error:', e);
  }
}

// ── Settings ─────────────────────────────────────────

export async function loadSettings(): Promise<Settings | null> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    const text = await readFSFile(_state.rootHandle, 'settings.json');
    if (text) {
      try {
        const parsed = JSON.parse(text);
        return normalizeSettings(parsed);
      } catch { /* fall through */ }
    }
  }
  // Fallback to localStorage
  return lsLoadSettings();
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    try {
      await writeFSFile(_state.rootHandle, 'settings.json', JSON.stringify(settings));
      return;
    } catch (e: any) {
      if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
        await degradeToLocal(`FSA saveSettings failed: ${e.message}`);
      } else {
        throw e;
      }
    }
  }
  lsSaveSettings(settings);
}

// ── Conversation list ────────────────────────────────

export async function loadConvList(): Promise<Conversation[] | null> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    const text = await readFSFile(_state.rootHandle, 'conversations.json');
    if (text) {
      try {
        return JSON.parse(text) as Conversation[];
      } catch { /* fall through */ }
    }
  }
  return lsLoadConvs();
}

export async function saveConvList(convs: Conversation[]): Promise<void> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    try {
      await writeFSFile(_state.rootHandle, 'conversations.json', JSON.stringify(convs));
      return;
    } catch (e: any) {
      if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
        await degradeToLocal(`FSA saveConvList failed: ${e.message}`);
      } else {
        throw e;
      }
    }
  }
  lsSaveConvs(convs);
}

// ── Messages ─────────────────────────────────────────

export async function loadMessages(convId: string): Promise<Message[] | null> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    const text = await readFSFile(_state.rootHandle, `conversations/${convId}.json`);
    if (text) {
      try {
        return JSON.parse(text) as Message[];
      } catch { /* fall through */ }
    }
  }
  return lsLoadMessages(convId);
}

export async function saveMessages(convId: string, msgs: Message[], flush = false): Promise<void> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    if (flush) {
      // Immediate write (for done/abort)
      try {
        await writeFSFile(_state.rootHandle, `conversations/${convId}.json`, JSON.stringify(msgs));
      } catch (e: any) {
        if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
          await degradeToLocal(`FSA saveMessages flush failed for ${convId}: ${e.message}`);
          lsSaveMessages(convId, msgs);
        }
      }
    } else {
      // Debounced write (for streaming updates)
      scheduleMessageSave(convId, msgs);
    }
    return;
  }
  lsSaveMessages(convId, msgs);
}

/**
 * Flush all pending debounced message saves. Call on stream done/abort.
 */
export async function flushPendingMessageSaves(): Promise<void> {
  await flushMessageSaves();
}

// ── TTFT (Time to First Token) cache ─────────────────

export async function loadTTFT(): Promise<Record<string, number> | null> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    const text = await readFSFile(_state.rootHandle, 'ttft.json');
    if (text) {
      try {
        return JSON.parse(text) as Record<string, number>;
      } catch { /* fall through */ }
    }
  }
  try {
    return load<Record<string, number>>('verve_ttft', {});
  } catch {
    return null;
  }
}

export async function saveTTFT(data: Record<string, number>): Promise<void> {
  if (_state.mode === 'fs' && _state.rootHandle) {
    try {
      await writeFSFile(_state.rootHandle, 'ttft.json', JSON.stringify(data));
      return;
    } catch (e: any) {
      if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
        await degradeToLocal(`FSA saveTTFT failed: ${e.message}`);
      } else {
        throw e;
      }
    }
  }
  save('verve_ttft', data);
}

// ── Storage usage estimation ─────────────────────────

export async function estimateFSUsage(): Promise<{ usedMB: number; totalMB: number }> {
  if (_state.mode === 'local') {
    return { usedMB: 0, totalMB: 0 };
  }
  // For FSA we can't easily estimate; return a placeholder
  return { usedMB: 0, totalMB: 0 };
}

// ── Event constant ───────────────────────────────────

export { HANDLE_INVALIDATED_EVENT };

// ── Reset (for testing / re-init) ────────────────────

export async function resetStorage(): Promise<void> {
  await removeStoredHandle();
  _state = { mode: 'local', rootHandle: null };
}
