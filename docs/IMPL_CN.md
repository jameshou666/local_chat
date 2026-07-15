# Local Chat UI — 实现方案

> 本文档涵盖数据结构、核心代码、按对话隔离的流式架构、稳定依赖清单，以及 Bug 修复历程。交互行为见 `UX_CN.md`，部署见 `DEPLOY_CN.md`。

## 1. 数据模型

### 1.1 localStorage 存储结构

分 key 存储，避免单 key 超 5MB 限制，支持按需加载：

| Key | 类型 | 说明 |
|-----|------|------|
| `local_chat_settings` | `Settings` | 模型配置 + 偏好 |
| `local_chat_conversations` | `Conversation[]` | 对话列表（不含消息体） |
| `local_chat_messages_{id}` | `Message[]` | 单对话消息体 |
| `local_chat_active_conversation` | `string` | 活跃对话 ID |
| `local_chat_ttft_history` | `number[]` | 最近 10 次 TTFT（进度条用） |

### 1.2 TypeScript 类型

```typescript
// types/index.ts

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

// 按对话隔离的流式状态（核心，见第 3 章）
export interface ConversationStreamState {
  convId: string;
  isStreaming: boolean;
  abortController: AbortController | null;
  currentMessageId: string | null;
  error: string | null;
  hasReceivedFirstToken: boolean;
}
```

## 2. API 客户端

### 2.1 请求体构建

支持纯文本、图像、视频多模态，以及思考模式。按模型族（DeepSeek / Qwen3.5）差异化构造参数。

```typescript
// utils/api.ts

export function buildRequestBody(
  settings: Settings,
  messages: Message[],
  options: { enableThinking: boolean; enableSearch: boolean }
): object {
  // ---- 1. 构造 messages（多模态：text + image_url + video_url）----
  const apiMessages: any[] = messages.map(m => {
    if (m.attachments?.length) {
      // 无文字时补默认提示词（MS3）
      // 注：默认提示词会显示在输入框中供用户修改（见 UX MS3），而非硬编码发送
      const text = m.content.trim() || '请描述这张图片/视频的内容。';
      const contentParts: any[] = [{ type: 'text', text }];
      for (const a of m.attachments) {
        if (a.type === 'image') {
          // 图片：base64 data URL
          contentParts.push({
            type: 'image_url',
            image_url: { url: a.base64Data },  // data:image/jpeg;base64,...
          });
        } else if (a.type === 'video') {
          // 视频：Qwen 系扩展类型 video_url（非 OpenAI 标准，仅 Qwen/vLLM 支持）
          // 视频：Qwen3.5 用 video_url 类型（base64 data URL）
          contentParts.push({
            type: 'video_url',
            video_url: { url: a.base64Data },  // data:video/mp4;base64,...
          });
        }
      }
      return { role: m.role, content: contentParts };
    }
    return { role: m.role, content: m.content };
  });

  // ---- 2. 搜索模式：注入系统提示 ----
  if (options.enableSearch) {
    apiMessages.unshift({
      role: 'system',
      content: '在回答前，请先搜索并验证相关事实。如果无法获取搜索结果，请如实说明。'
    });
  }

  // ---- 3. 模型族判定（显式字段，替代脆弱的字符串匹配）----
  // modelFamily 在 Settings 配置时由用户选择，避免 includes('deepseek') 误匹配
  const family = settings.modelFamily ?? 'custom';
  const isDeepSeek = family === 'deepseek';
  const isQwen35 = family === 'qwen3.5';

  // ---- 4. 采样参数（顶层）----
  // 采样参数随思考开关切换：开思考 temp=1.0/top_p=0.95，关思考 temp=0.7/top_p=0.8（Qwen3.5 推荐）
  const sampling = options.enableThinking
    ? { temperature: 1.0, top_p: 0.95 }
    : { temperature: settings.temperature, top_p: settings.topP ?? 0.8 };

  const body: Record<string, any> = {
    model: settings.modelName,
    messages: apiMessages,
    stream: true,
    max_tokens: settings.maxTokens,       // Qwen3.5 思考模式可达 81920
    temperature: sampling.temperature,
    top_p: sampling.top_p,
    presence_penalty: settings.presencePenalty ?? 1.5,  // Qwen3.5 推荐 1.5
  };

  // ---- 5. extra_body（Qwen3.5 风格，vLLM/OpenAI 兼容层透传）----
  const extraBody: Record<string, any> = {
    top_k: settings.topK ?? 20,             // Qwen3.5 推荐 20
  };

  // ---- 6. 思考模式参数 ----
  if (options.enableThinking) {
    // 开启思考
    if (isDeepSeek) {
      body.enable_thinking = true;          // DeepSeek 顶层
    } else if (isQwen35) {
      extraBody.enable_thinking = true;     // Qwen3.5 放 extra_body
    } else {
      // 通用模型：系统提示引导推理
      apiMessages.unshift({
        role: 'system',
        content: '请进行深度思考，展示你的推理过程。在给出最终答案前，先逐步分析问题。'
      });
    }
  } else {
    // 关闭思考（no-thinking）
    if (isDeepSeek) {
      body.enable_thinking = false;
      body.thinking = false;
      body.chat_template_kwargs = { enable_thinking: false };
    } else if (isQwen35) {
      // Qwen3.5 不支持 /think /no_think 软切换，用 extra_body.enable_thinking=false
      extraBody.enable_thinking = false;
    } else {
      body.chat_template_kwargs = { enable_thinking: false };
    }
  }

  // ---- 7. 视频处理参数（vLLM 专属，仅当有视频附件时）----
  const hasVideo = messages.some(m => m.attachments?.some(a => a.type === 'video'));
  if (hasVideo) {
    extraBody.mm_processor_kwargs = {
      fps: settings.videoFps ?? 2,
      do_sample_frames: true,
    };
  }

  if (Object.keys(extraBody).length > 0) {
    body.extra_body = extraBody;
  }

  return body;
}
```

### 2.2 各场景请求体示例

**纯文本（思考关闭，Qwen3.5）**:
```json
{
  "model": "Qwen/Qwen3.5-0.8B",
  "messages": [{"role": "user", "content": "..."}],
  "stream": true,
  "max_tokens": 32768,
  "temperature": 0.7,
  "top_p": 0.8,
  "presence_penalty": 1.5,
  "extra_body": { "top_k": 20 }
}
```

**图像输入**:
```json
{
  "model": "Qwen/Qwen3.5-0.8B",
  "messages": [{
    "role": "user",
    "content": [
      {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."}},
      {"type": "text", "text": "Where is this?"}
    ]
  }],
  "stream": true,
  "max_tokens": 32768, "temperature": 0.7, "top_p": 0.8, "presence_penalty": 1.5,
  "extra_body": {"top_k": 20}
}
```

**视频输入**（`video_url` 类型 + `mm_processor_kwargs`）:
```json
{
  "model": "Qwen/Qwen3.5-0.8B",
  "messages": [{
    "role": "user",
    "content": [
      {"type": "video_url", "video_url": {"url": "data:video/mp4;base64,..."}},
      {"type": "text", "text": "Summarize the video content."}
    ]
  }],
  "stream": true,
  "max_tokens": 32768, "temperature": 0.7, "top_p": 0.8, "presence_penalty": 1.5,
  "extra_body": {"top_k": 20, "mm_processor_kwargs": {"fps": 2, "do_sample_frames": true}}
}
```

**思考模式开启（Qwen3.5）** — `enable_thinking` 在 `extra_body`:
```json
{
  "model": "Qwen/Qwen3.5-0.8B",
  "messages": [{"role": "user", "content": "Type \"I love Qwen3.5\" backwards"}],
  "stream": true,
  "max_tokens": 81920,
  "temperature": 1.0,
  "top_p": 0.95,
  "presence_penalty": 1.5,
  "extra_body": {"top_k": 20, "enable_thinking": true}
}
```

> **注意**：Qwen3.5 思考模式推荐 `temperature=1.0, top_p=0.95`，非思考模式推荐 `temperature=0.7, top_p=0.8`。需在 Settings 按思考开关动态切换采样参数。

### 2.3 DeepSeek vs Qwen3.5 参数位置差异

| 参数 | DeepSeek | Qwen3.5 |
|------|----------|---------|
| `enable_thinking` | 请求体顶层 | `extra_body` 内 |
| `top_k` | 不支持 | `extra_body` 内 |
| `mm_processor_kwargs`（视频帧率） | 不支持 | `extra_body` 内（vLLM） |
| 思考软切换 `/think`/`no_think` | 支持 | **不支持**（必须用 API 参数） |
| 多模态视频类型 | 不支持 | `video_url` |

> **video_url 非标准性说明**（评审 2.4/3.1）：`video_url` 是 **Qwen 系模型 + vLLM 的扩展类型，非 OpenAI Vision API 标准**。OpenAI 官方 Vision 仅支持 `image_url`。若用户配置非 Qwen 模型（如 LLaVA、GPT-4o），视频上传会失效。因此 `ModelProfile` 增加 `supportsVideo` 字段，不支持时禁用视频上传或提示"当前模型不支持视频"。

### 2.4 Settings/ModelProfile 字段

采样参数归入 `ModelProfile`（见 DESIGN 6.1），Settings 镜像同步：

```typescript
// ModelProfile 含全部采样字段（见 DESIGN 6.1）
export interface ModelProfile {
  id: string; name: string; modelName: string; baseUrl: string; apiKey: string;
  maxTokens: number; temperature: number;
  topP: number; topK: number; presencePenalty: number; videoFps: number;
  modelFamily: 'deepseek' | 'qwen3.5' | 'openai' | 'custom';
  supportsVision: boolean; supportsVideo: boolean;
}
// Settings 镜像 activeProfile 的上述字段（SettingsContext 同步）
```

> **关键修正**：`topP/topK/presencePenalty/videoFps/modelFamily/supportsVision/supportsVideo` 全部纳入 `ModelProfile`（每套配置独立），而非散落在 Settings。`buildRequestBody` 从 settings 读镜像字段。解决评审 1.1 的字段不一致裂痕。

### 2.5 并发流式的 HTTP 连接数限制（评审 2.4 风险）

浏览器对同 origin 并发连接数有限制，影响 ST1 并发流式：

| 协议 | 并发连接 | 影响 |
|------|----------|------|
| HTTP/1.1 | 6 个 | 3+ 对话同时流式可能阻塞后续请求 |
| HTTP/2 | 多路复用 | 无此限制 |

**应对**：
- 模型服务启用 HTTP/2（vLLM `--ssl-certfile` 或 Nginx 反代升级 h2）
- 或限制并发流式数（如最多 3 个，第 4 个排队）
- 本地模型通常内网带宽充足，HTTP/1.1 下 3 并发问题不大，但需在 DebugDrawer 显示连接状态

### 2.6 SSE 流解析

```typescript
export async function* parseSSEStream(
  response: Response
): AsyncGenerator<{ type: 'token' | 'thinking' | 'done' | 'error'; content: string }> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop()!;

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();
      if (data === '[DONE]') {
        yield { type: 'done', content: '' };
        return;
      }
      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) continue;
        if (delta.reasoning_content) {
          yield { type: 'thinking', content: delta.reasoning_content };
        }
        if (delta.content) {
          yield { type: 'token', content: delta.content };
        }
      } catch (e) {
        // 不静默跳过：记录解析失败的原始行到 DebugDrawer（评审 3.3）
        // 情况：代理注入非 JSON 日志、SSE 格式异常
        yield { type: 'error', content: `SSE 解析失败: ${data.slice(0, 100)} | ${(e as Error).message}` };
      }
    }
  }
}
```

> **修正评审 3.3**：解析失败不再静默 `/* skip */`，改为 yield `type:'error'` 事件，ChatContext 接收后记录到 RequestLog 的 chunks 中，DebugDrawer 可见。便于排查代理/格式问题。

### 2.7 思考循环防护（Qwen3.5-0.8B 风险）

Qwen3.5-0.8B 在思考模式下易陷入"思考循环"无法终止。防护措施：

1. **强制流式**：`stream: true` 必须开启，便于实时检测异常
2. **无 token 超时**：流式中若 N 秒（默认 60s）无新 token，自动中止并提示"生成可能陷入循环，已自动停止"
3. **思考内容长度上限**：若 `thinkingContent` 超过阈值（如 50000 字符）仍在增长且无 `content` 输出，提示用户可手动停止
4. **手动停止始终可用**：StopButton 在思考循环中可随时中断

实现要点（见 ChatContext sendMessage 循环内，**用可重置的 setTimeout，而非 Date.now 差值**）：

```typescript
const TIMEOUT_MS = 60_000;
let watchdog: ReturnType<typeof setTimeout> | null = null;
let thinkingLen = 0;
let hasOutputContent = false;  // ✅ 评审 1.5：追踪是否已输出正式内容

const armWatchdog = () => {
  if (watchdog) clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    // 60s 无新 token → 自动中止
    abortController.abort();
    updateMessageIn(convId, assistantMsg.id, {
      isError: true,
      content: '生成可能陷入思考循环，已自动停止（60s 无新内容）',
      isStreaming: false,
    });
    setStreamState(convId, { isStreaming: false, abortController: null });
  }, TIMEOUT_MS);
};

armWatchdog();  // 起始计时
for await (const event of parseSSEStream(response)) {
  armWatchdog();  // 每收到 token 重置（避免 reader.read() 阻塞导致的误报）
  
  if (event.type === 'thinking') {
    thinkingLen += event.content.length;
    // ✅ 评审 1.5：思考超 50000 字且还没输出 content → 提示用户可手动停止
    if (thinkingLen > 50000 && !hasOutputContent) {
      setStreamState(convId, { warning: '思考过长，可手动停止' });
    }
  } else if (event.type === 'token') {
    hasOutputContent = true;  // 标记已开始输出正式内容
  }
  // ... 处理 token/thinking
}
if (watchdog) clearTimeout(watchdog);
```

> **关键修正**：用"每收到 token 重置 setTimeout"而非"循环外查 Date.now 差值"。后者会在 `reader.read()` 因网络慢阻塞时误报超时。可重置的 watchdog 只在真正无新 token 时触发。

**自动停止策略**：
- 60s 超时 → **自动停止**（不仅提示，避免用户离开屏幕持续耗 token）
- 思考超长 → 仅提示 + 保留手动停止（思考长不一定异常，如复杂证明）

## 3. 按对话隔离的流式架构（核心）

这是支撑 ST1（并行多对话流式）的关键设计。

### 3.1 问题背景

原设计用单一全局 `streamState`（一个 isStreaming / abortController），只能跟踪一个流。切换/新建对话时必须先停止当前流，否则旧流会污染新对话。这导致用户无法在对话A 流式中开新对话B。

### 3.2 解决方案：Map 隔离

```typescript
// contexts/ChatContext.tsx 核心结构

// 按对话隔离的流式状态 Map
const [streamStates, setStreamStates] = useState<Map<string, ConversationStreamState>>(new Map());

// ref 保持最新，避免闭包陈旧
const streamStatesRef = useRef(streamStates);
streamStatesRef.current = streamStates;

// 获取某对话的流式状态
function getStreamState(convId: string): ConversationStreamState | undefined {
  return streamStatesRef.current.get(convId);
}

// 更新某对话状态
function setStreamState(convId: string, partial: Partial<ConversationStreamState>) {
  setStreamStates(prev => {
    const next = new Map(prev);
    const cur = next.get(convId) || { convId, isStreaming: false, abortController: null, currentMessageId: null, error: null, hasReceivedFirstToken: false };
    next.set(convId, { ...cur, ...partial });
    return next;
  });
}

// sendMessage：每个对话独立流式
async function sendMessage(content, attachments = []) {
  let convId = activeConversationId;
  if (!convId) convId = createConversation();
  if (!convId) return;

  // 该对话已在流式 → 拒绝（ER4 防抖）
  if (getStreamState(convId)?.isStreaming) return;

  const userMsg = { id: generateId(), role: 'user', content, attachments, createdAt: Date.now() };
  addMessageTo(convId, userMsg);
  const assistantMsg = { id: generateId(), role: 'assistant', content: '', createdAt: Date.now(), isStreaming: true };
  addMessageTo(convId, assistantMsg);

  const abortController = new AbortController();
  setStreamState(convId, { isStreaming: true, abortController, currentMessageId: assistantMsg.id, hasReceivedFirstToken: false });

  const body = buildRequestBody(settings, [...messagesRef.current, userMsg], { enableThinking, enableSearch });

  try {
    const response = await fetch(`${settings.baseUrl}/chat/completions`, { /* ... */ signal: abortController.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);

    let mainContent = '', thinkingContent = '';
    for await (const event of parseSSEStream(response)) {
      // ✅ 评审 3.3：处理 SSE 解析错误事件
      if (event.type === 'error') {
        // 记录到 DebugDrawer 的 chunks 中，不中断流
        logChunk(convId, { type: 'parse_error', raw: event.content, timestamp: Date.now() });
        continue;
      }
      
      if (!getStreamState(convId)?.hasReceivedFirstToken) {
        setStreamState(convId, { hasReceivedFirstToken: true });  // 首 token 到达，进度条跳 95%
        pushTtft(Date.now() - startTime);
      }
      if (event.type === 'token') { mainContent += event.content; updateMessageIn(convId, assistantMsg.id, { content: mainContent }); }
      else if (event.type === 'thinking') { thinkingContent += event.content; updateMessageIn(convId, assistantMsg.id, { thinkingContent }); }
      else if (event.type === 'done') break;
    }
    // <lemma> 标签后处理（非 DeepSeek）
    if (!thinkingContent && mainContent) { /* 提取 */ }
    updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
    setStreamState(convId, { isStreaming: false, abortController: null, currentMessageId: null });
  } catch (e) {
    if ((e as Error).name === 'AbortError') updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
    else updateMessageIn(convId, assistantMsg.id, { isError: true, content: `错误: ${(e as Error).message}` });
    setStreamState(convId, { isStreaming: false, abortController: null, error: (e as Error).message });
  }
}

// 停止指定对话（ST1：不影响其他并发对话）
function stopGeneration(convId: string) {
  getStreamState(convId)?.abortController?.abort();
}
```

### 3.2.1 并发更新的关键澄清（解决评审 1.2 隐患）

`updateMessageIn(convId, ...)` **不检查 `convId === activeId`**——它无条件按 convId 更新对应对话的消息 state。这是并发的前提：

- 对话A 流式中，用户切到 B → `activeConversationId = B`
- A 的流继续 `updateMessageIn(A_convId, ...)` → 即使 A 不是 active 对话，A 的 messages state 仍被更新（写入 localStorage + 更新 A 的 messages state）
- 用户切回 A → 看到 A 的最新内容（流式可能已完成或仍在进行）

**实现要点**：`ConversationContext` 的 `updateMessageIn` / `addMessageTo` 必须按 `convId` 定位，而非 `activeId`。当前代码用 `activeIdRef.current` 判断"是否更新 React state"——这在并发下有 bug：A 流式时切到 B，A 的 `updateMessageIn` 因 `convId(A) !== activeIdRef.current(B)` 而不更新 state，切回 A 看不到流式内容。

**正确实现**：每个对话的 messages 也应独立存储（`Map<convId, Message[]>`）或 `updateMessageIn` 始终更新对应 convId 的 state（即使非 active）。推荐：`currentMessages` 改为按 convId 从 Map 读取，切换对话时换 Map 项。详见 3.2.2。

### 3.2.2 messages 按 convId 隔离（修正并发根因）

```typescript
// ConversationContext: messages 也按对话隔离
const [messagesMap, setMessagesMap] = useState<Map<string, Message[]>>(new Map());
const messagesMapRef = useRef(messagesMap);
messagesMapRef.current = messagesMap;

// 当前显示的对话消息（从 Map 读 active）
const currentMessages = messagesMap.get(activeConversationId ?? '') ?? [];

function addMessageTo(convId: string, message: Message) {
  // 无条件更新该对话的 messages（无论是否 active）
  setMessagesMap(prev => {
    const next = new Map(prev);
    const arr = next.get(convId) ?? [];
    next.set(convId, [...arr, message]);
    return next;
  });
  // 持久化
  saveMessages(convId, [...(messagesMapRef.current.get(convId) ?? []), message]);
  // 更新对话元数据...
}

function updateMessageIn(convId: string, messageId: string, partial: Partial<Message>) {
  // 无条件更新该对话
  setMessagesMap(prev => {
    const next = new Map(prev);
    const arr = next.get(convId) ?? [];
    next.set(convId, arr.map(m => m.id === messageId ? { ...m, ...partial } : m));
    return next;
  });
  // 持久化（流式结束/错误时）
  if (partial.isStreaming === false || partial.isError) {
    saveMessages(convId, /* ... */);
  }
}
```

> 这样对话A 后台流式时，`updateMessageIn(A_convId, ...)` 无条件更新 A 的 messages Map，切回 A 时 `currentMessages` 从 Map 读 A 的最新内容。**彻底解决并发切换看不到流式的问题**。

### 3.2.3 Map 清理（解决评审 3.4 内存泄漏）

流式状态 Map 和 messagesMap 完成后需清理，避免长期使用无限增长：

```typescript
// 流完成后：延迟清理 streamStates（保留短期供 UI 查询状态，5s 后移除）
function setStreamState(convId: string, partial: Partial<ConversationStreamState>) {
  setStreamStates(prev => {
    const next = new Map(prev);
    if (partial.isStreaming === false) {
      // 流结束，标记完成，5s 后清理条目
      const completed = { ...next.get(convId)!, ...partial };
      next.set(convId, completed);
      setTimeout(() => {
        setStreamStates(p => { const n = new Map(p); n.delete(convId); return n; });
      }, 5000);
    } else {
      next.set(convId, { ...next.get(convId)!, ...partial });
    }
    return next;
  });
}

// messagesMap：切换对话时不清理（保留以便切回），但闲置对话超过 N 个时清理最旧的
// 或在删除对话时同步清理 messagesMap.delete(convId)
```

### 3.3 自动滚动按对话隔离（SC1/ST2）

```typescript
// hooks/useAutoScroll.ts — 每对话独立记忆 isAtBottom

export function useAutoScroll(convId: string, dependency: any) {
  const ref = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);          // 当前对话是否贴底
  const scrollPositions = useRef<Map<string, number>>(new Map()); // 各对话滚动位置

  // 监听 scroll 判断 isAtBottom
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const threshold = 50;
      isAtBottomRef.current = (el.scrollHeight - el.scrollTop - el.clientHeight) < threshold;
      scrollPositions.current.set(convId, el.scrollTop);
    };
    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // 仅在贴底时自动滚到底
  useEffect(() => {
    const el = ref.current;
    if (el && isAtBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [dependency]);

  // 切换对话恢复滚动位置
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = scrollPositions.current.get(convId) ?? el.scrollHeight;
  }, [convId]);

  return { ref, isAtBottom: isAtBottomRef };
}
```

### 3.3.1 "N 条新消息"计算（解决评审 3.5）

切走时记录该对话消息数，切回时对比差值：

```typescript
// 记录切走时各对话的消息数
const lastSeenMessageCount = useRef<Map<string, number>>(new Map());

// 切换对话时：若新对话有未读（当前消息数 > 上次看到数），计算 N
function getUnreadCount(convId: string, currentCount: number): number {
  const last = lastSeenMessageCount.current.get(convId) ?? currentCount;
  return Math.max(0, currentCount - last);
}

// 离开对话时记录当前数
function markSeen(convId: string, count: number) {
  lastSeenMessageCount.current.set(convId, count);
}

// 切回对话时：恢复滚动位置 + 若有未读且不贴底 → 显示"↓ N 条新消息"
// 用户点"回到底部"或滚到底 → markSeen(convId, currentCount) 清零未读
```

> SC2 的"N 条新消息"由 `getUnreadCount` 计算，切回非贴底时显示，回到底部后清零。

## 4. 进度条伪进度算法（LP1）

```typescript
// components/Chat/LoadingProgress.tsx 核心

function useFakeProgress(hasReceivedFirstToken: boolean, convId: string) {
  const [progress, setProgress] = useState(0);
  const avgTtft = getAvgTtft(); // 从 localStorage 读最近 10 次平均

  useEffect(() => {
    let p = 0;
    const interval = setInterval(() => {
      if (hasReceivedFirstToken) { setProgress(95); clearInterval(interval); return; }
      if (p < 20) p += 4;        // 前 0.5s 快速到 20%
      else if (p < 90) p += 0.8; // 匀速到 90%
      else p = 90;               // 卡在 90%
      setProgress(p);
    }, 100);
    return () => clearInterval(interval);
  }, [hasReceivedFirstToken]);

  return progress;
}
// 文案: progress<95 ? "正在消化上下文 (X/Y tokens)..." : "正在生成回复..."
```

## 5. Markdown 渲染（react-markdown，React 18 稳定）

React 18 下 react-markdown 9.x 稳定，无需 marked 方案：

```tsx
// components/Chat/MessageItem.tsx
<ReactMarkdown
  remarkPlugins={[remarkGfm]}
  rehypePlugins={[rehypeHighlight, rehypeKatex]}
  components={{
    code: CodeBlock,  // 自定义代码块（高亮+复制+语言标签）
    pre: ({ children }: any) => {
      const codeChild = children?.[0];
      if (codeChild?.props?.className === 'language-mermaid') {
        return <MermaidBlock code={String(codeChild.props.children)} />;
      }
      return <pre className="bg-[#0d1117] p-4 rounded-lg overflow-x-auto border border-sci-border">{children}</pre>;
    },
  }}
/>
```

**流式性能（PF2）**: 流式中用纯 span 渲染，结束后切 ReactMarkdown：
```tsx
{isUser ? <span className="whitespace-pre-wrap">{content}</span>
  : message.isStreaming ? <span className="whitespace-pre-wrap">{content}</span>
  : <ReactMarkdown .../>}
```

### 5.1 ThinkingBlock 超长自动折叠（TS1 第 6 步）

```tsx
// components/Chat/ThinkingBlock.tsx
const AUTO_COLLAPSE_THRESHOLD = 2000;  // 字符数

export function ThinkingBlock({ content, isStreaming }: Props) {
  const [userCollapsed, setUserCollapsed] = useState(false);  // 用户手动折叠
  // 自动折叠：思考超长且仍在增长（未输出 content）
  const autoCollapsed = isStreaming && content.length > AUTO_COLLAPSE_THRESHOLD;
  const collapsed = userCollapsed || autoCollapsed;

  return (
    <div className="...">
      <button onClick={() => setUserCollapsed(!userCollapsed)}>
        {collapsed ? '▶' : '▼'} 🧠 {isStreaming ? '正在思考...' : '思考过程'}
      </button>
      {collapsed ? (
        // 摘要：前 100 字 + 提示
        <div className="text-sci-text2 text-xs">
          {content.slice(0, 100)}... <a onClick={() => setUserCollapsed(false)}>展开查看完整思考</a>
        </div>
      ) : (
        <MarkdownRenderer content={content} />  // 完整思考，Markdown 渲染
      )}
    </div>
  );
}
```

> **解决评审 4.2**：长思考时自动折叠为摘要，避免占满屏幕遮挡正式回复；短思考正常展开逐字输出。用户手动操作优先级最高（userCollapsed）。

## 6. 稳定依赖清单

```json
{
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-markdown": "^9.0.0",
    "remark-gfm": "^4.0.0",
    "rehype-highlight": "^7.0.0",
    "rehype-katex": "^7.0.0",
    "katex": "^0.16.0",
    "mermaid": "^11.0.0",
    "highlight.js": "^11.10.0",
    "lucide-react": "^0.400.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.5.0",
    "vite": "^5.4.0",
    "tailwindcss": "^3.4.0",
    "postcss": "^8.4.0",
    "autoprefixer": "^10.4.0"
  }
}
```

> 注：从 React 19/Vite 8/Tailwind 4/TS 6 降级到此稳定组合。`@tailwindcss/postcss` 不再需要，改回 `tailwindcss` + `autoprefixer` 经典 PostCSS 配置。

## 7. 配置文件

### tailwind.config.js（v3 经典配置）
```javascript
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'sci-bg': '#0a0a14', 'sci-bg2': '#12121e', 'sci-bg3': '#1a1a2e',
        'sci-accent': '#00d4ff', 'sci-accent2': '#7c3aed',
        'sci-text': '#e8e8f0', 'sci-text2': '#8888aa', 'sci-border': '#2a2a3e',
      },
      animation: { 'pulse-glow': '...', 'slide-in-right': '...', 'slide-in-left': '...' },
    },
  },
  plugins: [],
};
```

### postcss.config.js
```javascript
export default {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
```

### vite.config.ts
```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173, host: '0.0.0.0', open: true,
    proxy: { '/v1': { target: 'http://localhost:8000', changeOrigin: true } },
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1000 },
});
```

---

## 8. Bug 修复历程

以下是开发过程中遇到并解决的关键 Bug，记录根因与修复，供日后维护参考。

### 8.1 BUG A/H: 首次发送消息不显示

**现象**: 输入"你好"发送，头像出现但文字不显示，AI 回复也不显示。

**根因**: `sendMessage` 中 `createConversation()` 通过 `setActiveId(id)` 异步更新 state，但紧接着的 `addMessageTo(convId, msg)` 里检查 `convId === activeId`（闭包旧值 null），React state 不更新，UI 看不到消息。localStorage 写入了但 state 没变。

**修复**: ConversationContext 引入 `activeIdRef = useRef(activeId)`，新增 `setActiveId` 同时更新 ref（同步）和 state（异步）。`addMessageTo`/`updateMessageIn` 改用 `activeIdRef.current` 判断。ref 用 `useEffect` 同步而非 render body，避免覆盖同步设置的值。

### 8.2 BUG C: 多轮对话上下文闭包

**根因**: sendMessage 的 useCallback 闭包捕获过时的 `currentMessages`。

**修复**: ChatProvider 用 `messagesRef = useRef(currentMessages)` 同步最新值，sendMessage 用 `[...messagesRef.current, userMsg]` 构建请求。

### 8.3 BUG D/E: 思考内容不识别 + 无 Markdown 渲染

**根因**: parseSSEStream 只处理 DeepSeek 的 `reasoning_content`，不识别通用模型的 `<lemma>` 标签；ThinkingBlock 用纯文本无 Markdown。

**修复**: 流结束后后处理检测 `<lemma>` 标签提取为 thinkingContent；ThinkingBlock 改用 react-markdown 渲染；默认展开逐字输出（旧逻辑流结束自动折叠，改为点击才折叠）。

### 8.4 BUG F: 错误无重试按钮

**修复**: MessageItem 中 isError 时显示"重试"按钮，ChatContext 新增 `retryLastMessage()`（找最后一条 user 消息重新发送）。

### 8.5 BUG G: 切换对话未停止流

**根因**: 流式中切换对话，旧流 updateMessageIn 污染新对话。

**修复**: ConversationList 切换前先 `stopGeneration()`（过渡方案，最终由 ST1 并发架构取代，切换不再停流）。

### 8.6 BUG I: 用户消息看不清

**根因**: 气泡 `bg-sci-accent/10`（10% 透明青色）在深色背景几乎不可见。

**修复**: 改为 DeepSeek 风格深色气泡 `bg-sci-bg3` + 无边框 + `rounded-2xl`。

### 8.7 BUG J: AI 等待无提示

**修复**: AI 消息无 content 无 thinking 且流式中 → 显示"等待回复..."提示。

### 8.8 BUG S31: AI 回复流结束后内容消失（最关键，导致选型回归）

**现象**: 流式逐字可见，但流结束（isStreaming→false）切到 react-markdown 渲染时，整条 AI 回复**完全消失**。

**排查**:
1. 移除 rehype-highlight/rehype-katex → 仍消失
2. 移除自定义 components → 仍消失
3. 改纯 span → 可见 → 确认是 react-markdown 渲染问题

**根因**: **React 19 改变了 `children` prop 的传递方式**，react-markdown 内部依赖旧的 children 转发行为，在 React 19 下渲染输出为空。这是 React 19 与 react-markdown 的已知兼容性问题（见 [react-markdown issues](https://github.com/remarkjs/react-markdown/issues)）。

**修复历程**:
- 当时临时改用 `marked + DOMPurify + highlight.js`（生成 HTML 字符串 + dangerouslySetInnerHTML），绕开 react-markdown
- 但 marked 方案丢失了组件化、类型安全、自定义组件等优势
- **最终方案**: 回归 React 18 + react-markdown 9.x。React 18 的 children 行为与 react-markdown 兼容，问题自然消失，且保留 react-markdown 的所有优势

**教训**: 这是本次选型从 React 19 回归 React 18 的直接原因。前沿版本（React 19）虽稳定发布，但生态跟进滞后，children 变更这类破坏性改动影响大量库。新项目应优先选择生态完全兼容的稳定版本。

### 8.9 BUG S42 架构: 单一流式状态限制并发

**根因**: 全局单一 `streamState`，切换/新建对话必须先停流，无法并行。

**修复**: 重构为 `Map<convId, ConversationStreamState>`，每对话独立 abortController/fetch/滚动/进度。`stopGeneration(convId)` 只停指定对话。切换对话只换显示不停流。

### 8.10 BUG S43: 流式中强制拉回底部无法上滚

**根因**: `useAutoScroll(streamState.isStreaming ? Date.now() : messages.length)`，流式中每 token 触发 `scrollTop = scrollHeight`，用户无法上滚。

**修复**: 重构为监听 scroll 判断 `isAtBottom`，仅贴底时自动跟随；上滚时停止跟随 + 显示"回到底部"按钮；按对话记忆滚动位置。
