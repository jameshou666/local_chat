// Re-export all core types for ui convenience
// (imports from '../types' continue to work).
// Note: with isolatedModules, type-only re-exports need explicit `type` keyword.
export {
  type ModelProfile,
  type Settings,
  type Message,
  type FileAttachment,
  type ToolCall,
  type ToolResult,
  type ToolCallDelta,
  type StreamEvent,
  type StreamOptions,
  type MockConfig,
  type SkillConfig,
  // values (non-type re-exports)
  generateProfileId,
  createDefaultProfile,
  DEFAULT_SETTINGS,
  getActiveProfile,
  normalizeProfile,
  normalizeSettings,
} from '@verve-gant/core';

// ── UI-only types (not in core) ───────────────────────
export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  modelUsed: string;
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
