// ──────────────────────────────────────────────────────
// Verve Gant — core shared types
// Isomorphic: can be imported by ui, cli, standalone, llm-gateway.
// No DOM/React dependencies.
// ──────────────────────────────────────────────────────

// ── Profile: how to connect to one endpoint ──────────
export interface ModelProfile {
  id: string;
  name: string;                                  // display name
  protocol: 'openai' | 'anthropic';              // protocol determines request format & endpoint path
  baseUrl: string;                               // e.g. http://localhost:8000/v1
  modelName: string;                             // API model name, e.g. deepseek-r1
  apiKey: string;                                // OpenAI → Authorization: Bearer; Anthropic → x-api-key
  maxTokens: number;                             // default 4096
  temperature: number;                           // default 0.7
  topP: number;                                  // default 1.0
  // When true, the parameter is omitted from the request body (server uses its default).
  useMaxTokens: boolean;                         // default true (omit unless user drags)
  useTemperature: boolean;                       // default true
  useTopP: boolean;                              // default true
  skills?: SkillConfig[];                        // MCP Skills (Phase 1 埋点, Phase 2 执行); 缺省视为 []
}

// ── Settings: global prefs + multi-profile ─────────
export interface Settings {
  modelProfiles: ModelProfile[];
  activeProfileId: string | null;

  // Mirror of active profile (kept in sync by SettingsContext for UI convenience).
  // Core's streamChat etc. consume a single ModelProfile, not Settings.
  protocol: 'openai' | 'anthropic';
  baseUrl: string;
  modelName: string;
  apiKey: string;
  maxTokens: number;
  temperature: number;
  topP: number;

  enableThinkingByDefault: boolean;
  enableSearchByDefault: boolean;
  language: 'zh' | 'en';
  theme: 'dark-sci-fi';
}

// ── Message (in a conversation) ────────────────────
export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  thinkingContent?: string;
  attachments?: FileAttachment[];
  toolCalls?: ToolCall[];           // model's tool-call requests (Phase 1 frontend executes host tools)
  toolResults?: ToolResult[];       // tool execution results (from the run-then-continue loop)
  tool_call_id?: string;            // for role: 'tool' messages, links to the tool call being responded to
  usedThinking?: boolean;           // whether thinking was actually enabled for this message
  usedSearch?: boolean;             // whether search was actually enabled for this message
  createdAt: number;
  isStreaming?: boolean;
  isError?: boolean;
}

// ── File attachments ─────────────────────────────
export interface FileAttachment {
  id: string;
  type: 'image' | 'video';
  mimeType: string;
  name: string;
  size: number;
  base64Data: string;
  thumbnailUrl?: string;
}

// ── Tool calls ──────────────────────────────────
export interface ToolCall {
  id: string;
  name: string;
  rawArguments: string;                 // accumulated JSON-string fragments as received
  parsedArguments?: Record<string, unknown>;   // parsed object when JSON.parse succeeds; UI falls back to rawArguments
}

export interface ToolResult {
  toolCallId: string;                   // corresponds to ToolCall.id
  name: string;
  content: string;                      // execution result (text or JSON string)
  isError?: boolean;
}

export interface ToolCallDelta {
  index: number;                        // OpenAI delta.tool_calls[].index / Anthropic content_block index
  id?: string;                          // tool_use id
  name?: string;                        // function name (first chunk)
  argumentsDelta?: string;              // JSON-string fragment (accumulate client-side)
}

// ── Stream events (unified event stream from protocol layer to UI/CLI) ──
export type StreamEvent =
  | { type: 'token'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_call'; toolCall: ToolCallDelta }
  | { type: 'done' }
  | { type: 'error'; content: string };

// ── Mock config ────────────────────────────────
export interface MockConfig {
  port: number;                          // default 8787
  ttftMs: [number, number] | number;     // TTFT range or fixed
  tokenMs: [number, number] | number;    // per-token interval
  toolProb: number;                      // tool-call probability, default 0.3
  thinkProb: number;                     // thinking probability (when no explicit flag), default 0.2
  maxTokens: number;                     // max reply tokens, default 512
  seed: number | null;                   // seed for reproducible output
}

// ── Skill (MCP) config ─────────────────────────
export interface SkillConfig {
  name: string;                          // display name, e.g. "filesystem"
  transport: 'stdio' | 'sse';            // transport: stdio child-process / sse remote
  command?: string;                      // stdio: launch command, e.g. "npx"
  args?: string[];                       // stdio: command args
  url?: string;                          // sse: remote endpoint
  env?: Record<string, string>;          // environment variables
  enabled: boolean;
}

// ── Stream options passed to streamChat ────────
export interface StreamOptions {
  enableThinking: boolean;
  enableSearch: boolean;
  signal: AbortSignal;
}

// ── Schema helpers / defaults / compat ─────────

const DEFAULT_BASE_URL = 'http://localhost:8000/v1';

/**
 * 规范化 baseUrl 并拼上 endpoint 路径。
 * 处理:1) 去末尾斜杠;2) 若 baseUrl 不含 /v1 段,自动补 /v1(Anthropic/OpenAI 兼容端点
 * 标准布局是 /v1/<endpoint>,用户常漏填 /v1 → 404)。
 * 例:
 *   http://x:8080 + messages     → http://x:8080/v1/messages
 *   http://x:8080/v1 + messages  → http://x:8080/v1/messages
 *   http://x/v1/ + messages      → http://x/v1/messages
 * @param baseUrl 用户填的 baseUrl
 * @param endpoint 'messages' | 'chat/completions' | 'models' 等
 */
export function buildApiUrl(baseUrl: string, endpoint: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  // 已含 /v1 段(结尾或中间)则不补;否则补 /v1
  const hasV1 = /\/v1(\/|$)/.test(trimmed) || trimmed.endsWith('/v1');
  const base = hasV1 ? trimmed : `${trimmed}/v1`;
  return `${base}/${endpoint}`;
}

export function generateProfileId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'p-' + Math.random().toString(36).slice(2, 10);
}

export function createDefaultProfile(): ModelProfile {
  return {
    id: generateProfileId(),
    name: '默认配置',
    protocol: 'openai',
    modelName: '',
    baseUrl: DEFAULT_BASE_URL,
    apiKey: '',
    maxTokens: 4096,
    temperature: 0.7,
    topP: 1.0,
    useMaxTokens: true,
    useTemperature: true,
    useTopP: true,
  };
}

export const DEFAULT_SETTINGS: Settings = {
  modelProfiles: [createDefaultProfile()],
  activeProfileId: null,
  protocol: 'openai',
  baseUrl: DEFAULT_BASE_URL,
  modelName: '',
  apiKey: '',
  maxTokens: 4096,
  temperature: 0.7,
  topP: 1.0,
  enableThinkingByDefault: false,
  enableSearchByDefault: false,
  language: 'zh',
  theme: 'dark-sci-fi',
};

/** Resolve the active profile from settings (falls back to first). */
export function getActiveProfile(settings: Settings): ModelProfile | null {
  const profiles = settings.modelProfiles;
  if (profiles.length === 0) return null;
  const active = profiles.find(p => p.id === settings.activeProfileId);
  return active || profiles[0];
}

/**
 * Ensure mandatory fields on a loaded ModelProfile.
 * Called when loading from any storage medium (localStorage / JSON file).
 */
export function normalizeProfile(p: Partial<ModelProfile>): ModelProfile {
  return {
    ...createDefaultProfile(),
    ...p,
    // Explicit defaults for fields that didn't exist in earlier schema versions
    protocol: p.protocol || 'openai',
    topP: p.topP ?? 1.0,
    useMaxTokens: p.useMaxTokens ?? true,
    useTemperature: p.useTemperature ?? true,
    useTopP: p.useTopP ?? true,
    skills: p.skills ?? [],
  };
}

/**
 * Ensure mandatory fields on a loaded Settings (post-migration).
 */
export function normalizeSettings(s: Partial<Settings>): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    protocol: s.protocol || 'openai',
    topP: s.topP ?? 1.0,
    enableSearchByDefault: s.enableSearchByDefault ?? false,
  };
}
