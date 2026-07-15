import { Settings, DEFAULT_SETTINGS } from '../types';
import { load } from '../utils/storage';

export interface ModelProfile {
  id: string;
  name: string;
  modelName: string;
  baseUrl: string;
  apiKey?: string;
  maxTokens: number;
  temperature: number;
  supportsVision: boolean;
  supportsThinking: boolean;
  thinkingParam?: string;
  icon?: string;
}

export function getActiveModel(): ModelProfile {
  const settings = load<Settings>('local_chat_settings', DEFAULT_SETTINGS);
  return {
    id: 'default',
    name: settings.modelName,
    modelName: settings.modelName,
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    maxTokens: settings.maxTokens,
    temperature: settings.temperature,
    supportsVision: true,
    supportsThinking: settings.modelName.toLowerCase().includes('deepseek'),
  };
}
