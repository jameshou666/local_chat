// types/index.ts - 数据模型定义

export interface ModelProfile {
  id: string;
  name: string;          // 显示名
  modelName: string;     // API 模型名
  baseUrl: string;
  apiKey: string;
  maxTokens: number;
  temperature: number;
  topP: number;          // 采样参数
  topK: number;          // 采样参数
  presencePenalty: number; // 采样参数
  videoFps: number;      // 视频采样帧率
  modelFamily: 'deepseek' | 'qwen3.5' | 'openai' | 'custom'; // 显式模型族
  supportsVision: boolean;
  supportsVideo: boolean; // 是否支持 video_url（仅 Qwen 系）
}

export interface Settings {
  modelProfiles: ModelProfile[];
  activeProfileId: string | null;
  // 镜像字段（与 ModelProfile 一致），供 api.ts 直接读
  modelName: string;
  baseUrl: string;
  apiKey: string;
  maxTokens: number;
  temperature: number;
  topP: number;
  topK: number;
  presencePenalty: number;
  videoFps: number;
  modelFamily: 'deepseek' | 'qwen3.5' | 'openai' | 'custom';
  supportsVision: boolean;
  supportsVideo: boolean;
  enableThinkingByDefault: boolean;
  enableSearchByDefault: boolean;
  language: 'zh' | 'en';
  theme: 'dark-sci-fi';
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  modelUsed: string;
  pinned: boolean;        // 置顶
  pinnedAt?: number;      // 置顶时间（排序用）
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

// 按对话隔离的流式状态（核心，支撑并发多对话流式）
export interface ConversationStreamState {
  convId: string;
  isStreaming: boolean;
  abortController: AbortController | null;
  currentMessageId: string | null;
  error: string | null;
  hasReceivedFirstToken: boolean;
  warning?: string;  // 思考过长等警告
}

// 调试抽屉用的请求日志
export interface RequestLog {
  id: string;
  timestamp: number;
  url: string;
  headers: Record<string, string>; // API Key 脱敏：Bearer sk-***abcd
  body: object; // messages 中的 base64 图片显示摘要
  chunks: Array<{
    timestamp: number;
    type: 'token' | 'thinking' | 'parse_error';
    content: string;
  }>;
  stats: {
    ttft: number; // ms
    totalTokens: number;
    totalDuration: number; // ms
    tokensPerSecond: number;
  };
}

// 默认值
export const DEFAULT_MODEL_PROFILE: ModelProfile = {
  id: '',
  name: '默认配置',
  modelName: 'Qwen/Qwen3.5-0.8B',
  baseUrl: 'http://localhost:8000/v1',
  apiKey: '',
  maxTokens: 4096,
  temperature: 0.7,
  topP: 0.8,
  topK: 20,
  presencePenalty: 1.5,
  videoFps: 2,
  modelFamily: 'qwen3.5',
  supportsVision: true,
  supportsVideo: false,
};

export const DEFAULT_SETTINGS: Settings = {
  modelProfiles: [],
  activeProfileId: null,
  modelName: '',
  baseUrl: '',
  apiKey: '',
  maxTokens: 4096,
  temperature: 0.7,
  topP: 0.8,
  topK: 20,
  presencePenalty: 1.5,
  videoFps: 2,
  modelFamily: 'custom',
  supportsVision: true,
  supportsVideo: false,
  enableThinkingByDefault: false,
  enableSearchByDefault: false,
  language: 'zh',
  theme: 'dark-sci-fi',
};
