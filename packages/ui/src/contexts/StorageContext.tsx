import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import {
  initStorage,
  chooseDataDir as fsChooseDataDir,
  disconnectDataDir as fsDisconnectDataDir,
  getStorageMode,
  getDataDirName,
  isFsApiAvailable,
  type StorageMode,
  HANDLE_INVALIDATED_EVENT,
} from '../utils/fs-storage';

interface StorageContextValue {
  storageMode: StorageMode;
  dataDirName: string | null;
  isFsaAvailable: boolean;
  chooseDataDir: () => Promise<boolean>;
  disconnectDataDir: () => Promise<void>;
  /** Called once on app mount to restore a previously-authorized handle */
  initialized: boolean;
}

const StorageContext = createContext<StorageContextValue | null>(null);

export function StorageProvider({ children }: { children: ReactNode }) {
  const [storageMode, setStorageMode] = useState<StorageMode>('local');
  const [dataDirName, setDataDirName] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const isFsaAvailable = isFsApiAvailable();

  // Init on mount — try to restore stored handle
  useEffect(() => {
    (async () => {
      await initStorage();
      const mode = getStorageMode();
      setStorageMode(mode);
      if (mode === 'fs') {
        const name = await getDataDirName();
        setDataDirName(name);
      }
      setInitialized(true);
    })();
  }, []);

  // Listen for handle-invalidated events (FSA → localStorage fallback)
  useEffect(() => {
    const handler = () => {
      setStorageMode('local');
      setDataDirName(null);
    };
    window.addEventListener(HANDLE_INVALIDATED_EVENT, handler);
    return () => window.removeEventListener(HANDLE_INVALIDATED_EVENT, handler);
  }, []);

  const chooseDataDir = useCallback(async () => {
    const success = await fsChooseDataDir();
    if (success) {
      const mode = getStorageMode();
      setStorageMode(mode);
      if (mode === 'fs') {
        const name = await getDataDirName();
        setDataDirName(name);
      }
    }
    return success;
  }, []);

  const disconnectDataDir = useCallback(async () => {
    await fsDisconnectDataDir();
    setStorageMode('local');
    setDataDirName(null);
  }, []);

  return (
    <StorageContext.Provider value={{
      storageMode,
      dataDirName,
      isFsaAvailable,
      chooseDataDir,
      disconnectDataDir,
      initialized,
    }}>
      {children}
    </StorageContext.Provider>
  );
}

export function useStorageContext() {
  const ctx = useContext(StorageContext);
  if (!ctx) throw new Error('useStorageContext must be used within StorageProvider');
  return ctx;
}
