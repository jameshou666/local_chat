import { Conversation, Message, Settings, DEFAULT_SETTINGS, generateProfileId, normalizeProfile, normalizeSettings } from '../types';

export function load<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.error(`localStorage load error for key "${key}":`, e);
    return defaultValue;
  }
}

export function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      console.error('localStorage quota exceeded');
      window.dispatchEvent(new CustomEvent('storage-quota-exceeded'));
    }
  }
}

export function remove(key: string): void {
  localStorage.removeItem(key);
}

// Settings — with migration from older single-config format
export function loadSettings(): Settings {
  const raw = load<any>('local_chat_settings', null);
  if (!raw) return DEFAULT_SETTINGS;

  // Migration: older settings had no modelProfiles — wrap the single config
  if (!raw.modelProfiles || !Array.isArray(raw.modelProfiles) || raw.modelProfiles.length === 0) {
    const profile = normalizeProfile({
      id: raw.id || generateProfileId(),
      name: raw.name || '默认配置',
      modelName: raw.modelName || DEFAULT_SETTINGS.modelName,
      baseUrl: raw.baseUrl || DEFAULT_SETTINGS.baseUrl,
      apiKey: raw.apiKey || '',
      maxTokens: raw.maxTokens ?? DEFAULT_SETTINGS.maxTokens,
      temperature: raw.temperature ?? DEFAULT_SETTINGS.temperature,
    });
    const s = {
      ...DEFAULT_SETTINGS,
      ...raw,
      modelProfiles: [profile],
      activeProfileId: profile.id,
      modelName: profile.modelName,
      baseUrl: profile.baseUrl,
      apiKey: profile.apiKey,
      maxTokens: profile.maxTokens,
      temperature: profile.temperature,
    };
    return normalizeSettings(s);
  }

  // Normalize profiles (handles missing protocol/topP/skills from old data)
  const normalizedProfiles = raw.modelProfiles.map((p: any) => normalizeProfile(p));
  const profiles = normalizedProfiles;
  const activeId = profiles.find((p: any) => p.id === raw.activeProfileId)
    ? raw.activeProfileId
    : profiles[0]?.id || null;
  const active = profiles.find((p: any) => p.id === activeId) || profiles[0];
  return normalizeSettings({
    ...DEFAULT_SETTINGS,
    ...raw,
    modelProfiles: profiles,
    activeProfileId: activeId,
    modelName: active?.modelName ?? '',
    baseUrl: active?.baseUrl ?? DEFAULT_SETTINGS.baseUrl,
    apiKey: active?.apiKey ?? '',
    maxTokens: active?.maxTokens ?? DEFAULT_SETTINGS.maxTokens,
    temperature: active?.temperature ?? DEFAULT_SETTINGS.temperature,
  });
}

export function saveSettings(settings: Settings): void {
  save('local_chat_settings', settings);
}

// Conversations list (lightweight, no message bodies)
export function loadConversations(): Conversation[] {
  return load<Conversation[]>('local_chat_conversations', []);
}

export function saveConversations(conversations: Conversation[]): void {
  save('local_chat_conversations', conversations);
}

export function deleteConversation(convId: string): void {
  remove(`local_chat_messages_${convId}`);
  const list = loadConversations();
  saveConversations(list.filter(c => c.id !== convId));
}

// Messages for a specific conversation
export function loadMessages(convId: string): Message[] {
  return load<Message[]>(`local_chat_messages_${convId}`, []);
}

export function saveMessages(convId: string, messages: Message[]): void {
  save(`local_chat_messages_${convId}`, messages);
}

// Active conversation
export function loadActiveConversationId(): string | null {
  return load<string | null>('local_chat_active_conversation', null);
}

export function saveActiveConversationId(id: string | null): void {
  if (id) {
    save('local_chat_active_conversation', id);
  } else {
    remove('local_chat_active_conversation');
  }
}

// Generate unique ID
export function generateId(): string {
  return crypto.randomUUID();
}

// Storage usage estimation
export function estimateStorageUsage(): { usedMB: number; totalMB: number } {
  let totalBytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    totalBytes += key.length + (localStorage.getItem(key)?.length ?? 0);
  }
  const usedMB = (totalBytes * 2) / (1024 * 1024);
  return { usedMB, totalMB: 5 };
}
