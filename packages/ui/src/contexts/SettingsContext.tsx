import { createContext, useContext, useState, useCallback } from 'react';
import { Settings, DEFAULT_SETTINGS, ModelProfile, generateProfileId, getActiveProfile } from '../types';
import { loadSettings, saveSettings } from '../utils/storage';

interface SettingsContextValue {
  settings: Settings;
  updateSettings: (partial: Partial<Settings>) => void;
  resetSettings: () => void;

  // Multi-profile management
  profiles: ModelProfile[];
  activeProfile: ModelProfile | null;
  addProfile: (profile?: Partial<ModelProfile>) => string;   // returns new id
  updateProfile: (id: string, partial: Partial<ModelProfile>) => void;
  deleteProfile: (id: string) => void;
  switchProfile: (id: string) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  // Helper: sync the top-level mirror fields (modelName, baseUrl, ...) with the active profile
  const syncMirror = (s: Settings): Settings => {
    const active = getActiveProfile(s);
    if (!active) return s;
    return {
      ...s,
      protocol: active.protocol,
      modelName: active.modelName,
      baseUrl: active.baseUrl,
      apiKey: active.apiKey,
      maxTokens: active.maxTokens,
      temperature: active.temperature,
      topP: active.topP,
    };
  };

  const updateSettings = useCallback((partial: Partial<Settings>) => {
    setSettings(prev => {
      const updated = syncMirror({ ...prev, ...partial });
      saveSettings(updated);
      return updated;
    });
  }, []);

  // Add a new profile (optionally seeded with values). Returns the new id.
  const addProfile = useCallback((seed?: Partial<ModelProfile>): string => {
    const id = generateProfileId();
    setSettings(prev => {
      const profile: ModelProfile = {
        id,
        name: seed?.name || `配置 ${prev.modelProfiles.length + 1}`,
        protocol: seed?.protocol || 'openai',
        modelName: seed?.modelName || '',
        baseUrl: seed?.baseUrl || 'http://localhost:8000/v1',
        apiKey: seed?.apiKey || '',
        maxTokens: seed?.maxTokens ?? 4096,
        temperature: seed?.temperature ?? 0.7,
        topP: seed?.topP ?? 1.0,
        useMaxTokens: seed?.useMaxTokens ?? true,
        useTemperature: seed?.useTemperature ?? true,
        useTopP: seed?.useTopP ?? true,
      };
      const updated = syncMirror({
        ...prev,
        modelProfiles: [...prev.modelProfiles, profile],
        activeProfileId: id, // switch to the new profile
      });
      saveSettings(updated);
      return updated;
    });
    return id;
  }, []);

  const updateProfile = useCallback((id: string, partial: Partial<ModelProfile>) => {
    setSettings(prev => {
      const profiles = prev.modelProfiles.map(p => p.id === id ? { ...p, ...partial } : p);
      const updated = syncMirror({ ...prev, modelProfiles: profiles });
      saveSettings(updated);
      return updated;
    });
  }, []);

  const deleteProfile = useCallback((id: string) => {
    setSettings(prev => {
      if (prev.modelProfiles.length <= 1) return prev; // keep at least one
      const profiles = prev.modelProfiles.filter(p => p.id !== id);
      let activeId = prev.activeProfileId;
      if (activeId === id) {
        activeId = profiles[0].id;
      }
      const updated = syncMirror({ ...prev, modelProfiles: profiles, activeProfileId: activeId });
      saveSettings(updated);
      return updated;
    });
  }, []);

  const switchProfile = useCallback((id: string) => {
    setSettings(prev => {
      const updated = syncMirror({ ...prev, activeProfileId: id });
      saveSettings(updated);
      return updated;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
  }, []);

  const profiles = settings.modelProfiles;
  const activeProfile = getActiveProfile(settings);

  return (
    <SettingsContext.Provider value={{
      settings,
      updateSettings,
      resetSettings,
      profiles,
      activeProfile,
      addProfile,
      updateProfile,
      deleteProfile,
      switchProfile,
    }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettingsContext() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettingsContext must be used within SettingsProvider');
  return ctx;
}
