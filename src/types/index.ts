export interface ModelProfile {
  id: string;
  name: string;          // display name, e.g. "本地 DeepSeek-R1"
  modelName: string;     // API model name, e.g. "deepseek-r1"
  baseUrl: string;       // e.g. "http://localhost:8000/v1"
  apiKey: string;        // optional
  maxTokens: number;
  temperature: number;
}

export interface Settings {
  // Active model profile — the one currently used for chat requests.
  // Derived fields below (modelName, baseUrl, ...) mirror the active profile for
  // backward compatibility with code that reads settings.modelName directly.
  modelProfiles: ModelProfile[];
  activeProfileId: string | null;

  // Mirror of active profile (kept in sync by SettingsContext). These are the
  // canonical fields read by api.ts / ChatContext.
  modelName: string;
  baseUrl: string;
  apiKey: string;
  maxTokens: number;
  temperature: number;

  enableThinkingByDefault: boolean;
  enableSearchByDefault: boolean;
  language: 'zh' | 'en';
  theme: 'dark-sci-fi';
}

export function generateProfileId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'p-' + Math.random().toString(36).slice(2, 10);
}

export function createDefaultProfile(): ModelProfile {
  return {
    id: generateProfileId(),
    name: '默认配置',
    modelName: '',
    baseUrl: 'http://localhost:8000/v1',
    apiKey: '',
    maxTokens: 4096,
    temperature: 0.7,
  };
}

export const DEFAULT_SETTINGS: Settings = {
  modelProfiles: [createDefaultProfile()],
  activeProfileId: null, // will be set to first profile's id on init
  modelName: '',
  baseUrl: 'http://localhost:8000/v1',
  apiKey: '',
  maxTokens: 4096,
  temperature: 0.7,
  enableThinkingByDefault: false,
  enableSearchByDefault: false,
  language: 'zh',
  theme: 'dark-sci-fi',
};

// Helper: get the active profile from settings (falls back to first)
export function getActiveProfile(settings: Settings): ModelProfile | null {
  const profiles = settings.modelProfiles;
  if (profiles.length === 0) return null;
  const active = profiles.find(p => p.id === settings.activeProfileId);
  return active || profiles[0];
}


export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  modelUsed: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinkingContent?: string;
  attachments?: FileAttachment[];
  createdAt: number;
  isStreaming?: boolean;
  isError?: boolean;
}

export interface FileAttachment {
  id: string;
  type: 'image' | 'video';
  mimeType: string;
  name: string;
  size: number;
  base64Data: string;
  thumbnailUrl?: string;
}

export interface ChatStreamState {
  isStreaming: boolean;
  abortController: AbortController | null;
  currentMessageId: string | null;
  error: string | null;
}

export interface SearchToggleState {
  enabled: boolean;
}
