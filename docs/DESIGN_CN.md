# Verve Gant — 详细设计

> 承接 `ARCHITECTURE_CN.md`。本文聚焦**关键数据结构**、**技术框架选型理由**、**组件接口契约**。实现细节与算法见 `IMPLEMENTATION_CN.md`。

## 1. 关键数据结构

> 数据结构定义在 `@verve-gant/core`,被 `ui`/`cli`/`standalone`/`llm-gateway` 共享。

### 1.1 `ModelProfile` — 怎么连一个端点

```ts
interface ModelProfile {
  id: string;
  name: string;                                  // 显示名
  protocol: 'openai' | 'anthropic';              // 协议选择,决定请求格式与端点路径
  baseUrl: string;                               // 如 http://localhost:8000/v1、http://localhost:8787/v1
  modelName: string;                             // API 模型名,如 deepseek-r1
  apiKey: string;                               // 可选;OpenAI 用 Authorization: Bearer,Anthropic 用 x-api-key。UI 设置表单按 protocol 切换 label/placeholder(见 INTERACTION CF1)
  maxTokens: number;                             // 默认 4096
  temperature: number;                          // 默认 0.7
  topP: number;                                  // 默认 1.0
  // When true, the parameter is OMITTED from the request body (server uses its default).
  useMaxTokens: boolean;                         // 默认 true(跟随服务默认)
  useTemperature: boolean;                       // 默认 true
  useTopP: boolean;                              // 默认 true
  skills?: SkillConfig[];                        // MCP Skills 配置(Phase 1 埋点,Phase 2 执行,见 §1.6);默认/缺省视为 []
}
```

> **加载时缺省回退(集中说明)**:`skills` 为可选字段。加载旧数据/外部 profile 时若字段缺失或为 `null`,**统一回退为 `[]`**(不报错、不阻塞)。此回退在 `core` 的 profile schema 层做一次(`types.ts` 的 `normalizeProfile`/`normalizeSettings`),`ui`/`cli`/`llm-gateway` 都走同一校验入口,无需各自处理。其它可选字段同理:`maxTokens`→4096、`temperature`→0.7、`topP`→1.0、`protocol`→`'openai'`(见 §5.4)。

**设计取舍**:
- 用单字段 `protocol` 表达"走哪种协议",取代"按模型名猜族"。`protocol` 直接对应请求格式与 URL 路径(`/chat/completions` vs `/messages`),明确、不易错。
- 采样参数只留最通用的 `temperature`/`topP`/`maxTokens`。每个参数配 `useXxx` 布尔:**勾选"跟随默认"时该参数从请求体中省略**(让服务端用自己的默认值),取消勾选才出现滑块。DeepSeek `enable_thinking` 之类模型特有参数不进 schema,而作为请求构造时的"思考开关"副作用注入(见 §3.2)。这样 profile schema 保持稳定,不被各模型特异参数污染。
- 未保留 `modelFamily`/`topK`/`presencePenalty`/`videoFps` 等历史字段——按新项目对待,需要多模态或更细采样时再加(见 §8 待定项)。

### 1.2 `Settings` — 全局偏好 + 多 profile

```ts
interface Settings {
  modelProfiles: ModelProfile[];
  activeProfileId: string | null;
  // 镜像(activeProfile 同步),供协议层直接读,避免层层取 active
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
```

镜像字段由 `SettingsContext`(ui 侧)在切换/更新时同步维护,**调用方(各 Context)负责镜像字段与 `activeProfileId` 的一致性**;`core` 的协议层只消费单个 `ModelProfile`(见 §3.1),不依赖镜像字段是否同步。

`enableThinkingByDefault` / `enableSearchByDefault` 是**全局偏好**(当前激活状态,持久化到 `Settings`),**切换对话不改变开关状态**;每条消息在生成时独立记录是否实际启用了思考/搜索(见 §1.3 `usedThinking`/`usedSearch`),用于回看与导出。

> **存储位置与可配置性(见 §5 / INTERACTION §10-CF5 / DEPLOYMENT §8.1)**:`Settings` 优先持久化到用户授权的**本地目录**(File System Access API,见 §5),文件名 `settings.json`;不支持 FSA 的浏览器回退到 `localStorage`(key `local_verve_settings`)。主路径下用户在设置里选目录,数据以 JSON 文件落盘,资源管理器可见、可编辑;回退态下数据在浏览器内,不离开设备。目录路径由用户授权(可换),`localStorage` 的 key 前缀 `local_verve_*` 固定。

### 1.3 `Conversation` / `Message`

```ts
interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  modelUsed: string;
  pinned: boolean;
  pinnedAt: number;            // 排序用
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinkingContent?: string;          // 思考过程
  attachments?: FileAttachment[];    // 多模态附件
  toolCalls?: ToolCall[];             // 模型吐出的工具调用(Phase 1 前端执行内置 host 工具并续写,见 §3.1/§3.2)
  toolResults?: ToolResult[];        // 工具执行结果(本轮执行循环回传,可选)
  usedThinking?: boolean;            // 本条生成时是否实际启用了思考
  usedSearch?: boolean;              // 本条生成时是否实际启用了搜索
  createdAt: number;
  isStreaming?: boolean;
  isError?: boolean;
}

interface ToolCall {
  id: string;
  name: string;
  rawArguments: string;                 // 原始 JSON 字符串片段累积
  parsedArguments?: Record<string, unknown>;   // JSON.parse 成功时的对象;失败则 undefined,UI 回退显示 rawArguments
}

interface FileAttachment {
  id: string;
  type: 'image' | 'video';
  mimeType: string;
  name: string;
  size: number;
  base64Data: string;
  thumbnailUrl?: string;
}

interface ToolResult {
  toolCallId: string;          // 对应 ToolCall.id
  name: string;                // 工具名
  content: string;            // 工具执行结果(文本/JSON 字符串)
  isError?: boolean;           // 执行是否报错
}
```

`toolCalls` / `toolResults` 让前端能呈现模型的工具调用并跑通执行循环:Phase 1 在前端执行内置 host 工具(无沙箱)、回传 `ToolResult`、续写,直到模型无 `tool_calls`;服务端沙箱/记忆/会话态的完整 Agent runtime 归 Phase 2(见 ARCHITECTURE §7)。

### 1.4 `StreamEvent` — 协议层对 UI 的统一输出

```ts
type StreamEvent =
  | { type: 'token'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_call'; toolCall: ToolCallDelta }
  | { type: 'done' }
  | { type: 'error'; content: string };

interface ToolCallDelta {
  index: number;          // OpenAI 用 delta.tool_calls[].index,Anthropic 用 content_block index
  id?: string;            // tool_use id
  name?: string;          // function name(首片带)
  argumentsDelta?: string; // JSON 字符串片段(累积)
}
```

**设计意图**:`StreamEvent` 是 `ui`/`cli`/`standalone` 所有调用方与协议层之间的唯一契约。调用方只消费它,与 OpenAI/Anthropic 帧格式完全解耦。`tool_call` 以**增量**形式 emit(每来一片 arguments 都发),由调用方累积并最终解析——这既适配流式 UI(参数边长边显示),也避免协议层阻塞等完整 JSON。

### 1.5 `MockConfig` — Mock 服务配置

```ts
interface MockConfig {
  port: number;                // 默认 8787
  ttftMs: [number, number] | number;   // 首 token 延迟区间或固定值
  tokenMs: [number, number] | number;  // 每 token 间隔
  toolProb: number;            // 触发工具调用概率,默认 0.3
  thinkProb: number;           // 触发思考概率(无显式标志时),默认 0.2
  maxTokens: number;           // 单次回复上限,默认 512
  seed: number | null;         // 种子,固定则可复现
}
```

`seed` 用 mulberry32 PRNG,**影响 Mock 所有随机决策**(模板选择与组合、占位符词、Markdown 元素类型、工具是否触发与次数与参数值、思考是否触发、延迟抖动、正文长度截断点)。固定种子后,**同一请求体下输出完全可复现**(实现细节见 IMPLEMENTATION §3.2)。

配置来源优先级:**环境变量 > `mock-config.json` 文件 > 硬编码默认**,映射到 `MockConfig`,见 IMPLEMENTATION §3.3。前端面板可 `POST /v1/mock-config` 写文件(重启生效),`GET /v1/mock-config` 查生效值。

### 1.6 `SkillConfig` — MCP Skills 配置(Phase 1 埋点,Phase 2 执行)

```ts
interface SkillConfig {
  name: string;                    // 显示名,如 "filesystem"
  transport: 'stdio' | 'sse';      // 传输方式:stdio 子进程 / sse 远程
  command?: string;                // stdio:启动命令,如 "npx"
  args?: string[];                 // stdio:命令参数
  url?: string;                    // sse:端点地址
  env?: Record<string, string>;    // 环境变量
  enabled: boolean;                // 是否启用
}
```

Phase 1:`ModelProfile.skills` 仅存储与 UI 编辑(见 ARCHITECTURE §6.2),**不执行**;加载时 `skills` 缺省视为 `[]`(旧数据兼容)。Phase 2:Agent runtime 作 MCP Client 连接已启用 Skill,拉 `tools/list` 合并 schema、路由 `tool_calls`(见 ARCHITECTURE §7.5 / IMPLEMENTATION §7.1)。

## 2. 技术框架选型

### 2.1 选型原则
1. 稳定优先于前沿,避免 0.x / 刚发布的 major。
2. 生态兼容,核心依赖互相能配合(尤其 React 生态)。
3. 内核同构:能被 Node 与浏览器复用。
4. 服务端零运行时依赖优先。

### 2.2 选型表

| 类别 | 选择 | 版本 | 理由 |
|---|---|---|---|
| 单仓 | pnpm workspace | pnpm ≥8 | 多包共享内核,改一处即时生效;pnpm 严格依赖、省空间 |
| 前端框架 | React | 18.3 | 稳定成熟;**避开 React 19**(其 children prop 传递方式变更导致 react-markdown 渲染内容消失,历史教训) |
| 语言 | TypeScript | 5.5 | 稳定 LTS,类型安全;内核跨包共享类型 |
| 构建 | Vite | 5.4 | 稳定,不追 8.x;Vite 原生快 |
| 样式 | Tailwind CSS | 3.4 | v3 配置成熟;不追 v4(CSS-based 配置生态未成熟) |
| Markdown | react-markdown | 9 | React 18 下稳定;组件化渲染,支持自定义 code/pre,无需 dangerouslySetInnerHTML |
| 代码高亮 | highlight.js(via rehype-highlight) | 11 | 通过 rehype 插件集成 |
| 图表 | mermaid | 11 | 流程图/序列图 |
| 数学 | katex + rehype-katex | 0.16 / 7 | LaTeX 渲染 |
| 图标 | lucide-react | 0.400+ | 统一风格 |
| 协议层运行时 | isomorphic Web API | — | fetch/Response/TextDecoder/ReadableStream/AbortController,Node18+ 与浏览器都有 |
| Mock/Agent 服务 | Node 内置模块 | — | 零运行时依赖,纯 http/crypto/stream |
| 进程编排 | concurrently | devDep | `pnpm dev` 一条命令同起 ui + mock |
| 前端持久化(主) | File System Access API | Chrome/Edge ≥86 | 授权本地目录落 JSON,资源管理器可见可编辑;零依赖(浏览器原生) |
| 前端持久化(回退) | localStorage(JSON) | — | 不支持 FSA 的浏览器(Firefox/Safari)回退;handle 存 IndexedDB;CLI 用 JSON 文件 |
| MCP Skills(Phase 2) | `@modelcontextprotocol/sdk` | 最新稳定 | Phase 2 Agent 工具调用标准化,避免自研工具注册协议。**Phase 1 不引入**(llm-gateway 零依赖);Phase 2 也可手写 JSON-RPC over stdio/sse 替代以保持零依赖 |

### 2.3 关键决策说明

**为何 React 18 而非 19**:React 19 改变 `children` prop 传递方式,导致 `react-markdown` 渲染的内容流式可见、流结束后空白。回归 React 18 后该问题消失。待 react-markdown 完全适配 React 19 后再考虑升级。

**为何协议层坚持 isomorphic**:`fetch`/`ReadableStream` 等在 Node18+ 已是全局可用。协议层只用这些,意味着 `@verve-gant/core` 既能在浏览器被 `ui` import,也能在 Node 被 `cli`/`standalone`/Agent runtime import,无需任何适配层。这是 Phase 3 复用的支点。

**为何 Mock 服务零运行时依赖**:用纯 `http`/`crypto`/`stream` 实现,不引 express。好处:`llm-gateway` 可被 `standalone` 直接打包(Node 二进制)或作 sidecar,不背依赖树;CORS/SSE 手写成本低但可控。代价:路由分发自己写,但端点少(chat/completions、messages、models、mock-config、OPTIONS),可接受。

**为何 Agent runtime 与 Mock 同包**:二者共用 SSE 写入与 OpenAI/Anthropic 帧封装。放 `llm-gateway` 同包内从 Mock 演进到 Agent,共享脚手架,避免提前抽象。

**为何前端持久化优先 File System Access API**:用户要"本地能看到对话历史"。FSA 让前端把对话以 JSON 文件写到用户授权的目录,资源管理器可直接看到、编辑器可打开、复制目录即备份、网盘同步目录即多设备同步——这是 `localStorage` 给不了的可见性。代价:仅 Chrome/Edge 支持(Firefox/Safari 无 FSA),故保留 `localStorage` 回退 + 导出/导入按钮保证全浏览器可用。FSA 是浏览器原生 API,零依赖,不破坏内核同构纪律(存储层在 `ui`,不进 `core`)。

## 3. 组件接口契约

### 3.1 `@verve-gant/core` 协议层

```ts
// OpenAI provider
buildRequestBody(profile: ModelProfile, messages: Message[], opts: { enableThinking: boolean; enableSearch: boolean }): object;
parseSSEStream(response: Response): AsyncGenerator<StreamEvent>;
testOpenAIConnection(profile: ModelProfile): Promise<{ success: boolean; message: string }>;

// Anthropic provider
buildAnthropicBody(profile: ModelProfile, messages: Message[], opts: { enableThinking: boolean; enableSearch: boolean }): object;
parseAnthropicSSE(response: Response): AsyncGenerator<StreamEvent>;
testAnthropicConnection(profile: ModelProfile): Promise<{ success: boolean; message: string }>;

// 统一入口(按 profile.protocol 分派)
interface StreamOptions { enableThinking: boolean; enableSearch: boolean; signal: AbortSignal; }
streamChat(profile: ModelProfile, messages: Message[], opts: StreamOptions): AsyncGenerator<StreamEvent>;
```

`streamChat` 是可选的统一分派层,按 `profile.protocol` 选 provider 并发请求、返回统一事件流。`ui` 与 `cli` 都可用它,避免各写一遍 fetch + provider 选择。

> **为什么收 `ModelProfile` 而非整个 `Settings`**:`core` 是同构内核,不依赖 React Context、也不该要求调用方维护镜像字段。UI 的 `SettingsContext` 在切换/更新 profile 时负责把激活 profile 与镜像字段保持一致,然后把**单个 `ModelProfile`** 传给 `streamChat`;CLI/Standalone 只从 JSON 文件读 `ModelProfile[]` + `activeProfileId`,直接取激活 profile 调用,无需构造镜像字段。镜像字段只服务于 UI 的快速读取,不进 `streamChat` 契约。

> **`messages` 数组中 `role:'system'` 的处理(契约)**:`messages: Message[]` 同时承载 OpenAI 与 Anthropic 语义。在 **Anthropic 协议**下,`buildAnthropicBody` 会从 `messages` 数组中抽出所有 `role === 'system'` 的消息、合并后放入顶层 `system` 字段,**这些 system 消息不会出现在 Anthropic 的 `messages` 数组中**(见 IMPLEMENTATION §2.2)。调用方(如 UI 的 `ChatContext`)无需自行分离 system——把整段对话历史(含 system)原样传入即可,分离由协议层负责。OpenAI 协议下 system 留在 `messages` 数组原位。

### 3.2 请求构造的思考/搜索开关
- `enableSearch`:OpenAI 在 messages 前插一条 system("请先搜索验证");Anthropic 拼进 `system` 字段。
- `enableThinking`:DeepSeek 走 `enable_thinking`;Anthropic 走 `thinking` block 参数;其它模型走 system 提示。这些是请求构造副作用,不进 profile schema。

### 3.3 Skills 工具注入(Phase 2)
- Phase 2 Agent runtime 在请求构造时,从 `ModelProfile.skills` 连接所有已启用 Skills,拉 `tools/list` 合并后注入请求 `tools` 字段(见 ARCHITECTURE §7.5 / IMPLEMENTATION §7.1)。
- 工具名用命名空间格式 `skill__{skill_name}__{tool_name}` 便于路由;UI 展示解码为友好格式(`skill__filesystem__read_file` → `filesystem.read_file`)。
- **Phase 1 边界**:Phase 1 前端工具循环只执行内置 host 工具;模型吐出的 `skill__` 前缀 tool_call **不在前端执行**,卡片显示"Phase 2 服务端执行"(见 INTERACTION TC2)。

### 3.4 `@verve-gant/llm-gateway` Mock 接口

```ts
// server/index.mjs 入口
import { createMockServer } from './server.mjs';
createMockServer(loadConfig()).listen(config.port);

// server.mjs 导出(可被 cli/standalone 复用)
export function createMockServer(config: MockConfig): http.Server;
```

端点契约见 §4(架构已述,此处补接口形状)。

### 3.5 `@verve-gant/ui` 的 Context 契约
- `SettingsContext`:多 profile 增删改 + active 切换 + 镜像同步 + 持久化(经 `fs-storage` 适配层:FSA 目录主 / localStorage 回退,见 §5)。
- `StorageContext`(新增,可选薄封装):持有 FSA handle 生命周期、降级判定、迁移(§5.4)、暴露 `chooseDataDir()`/`getStorageMode()` 给设置 UI(见 INTERACTION CF5)。
- `ConversationContext`:对话/消息 CRUD,按对话隔离的流式状态。
- `ChatContext`:`sendMessage(content, attachments?)` / `stopGeneration()` / `retryLastMessage()`;内部取激活 profile 调 `core.streamChat`,消费 `StreamEvent` 写入消息,并跑**前端工具循环**(`tool_call`→执行 host 工具→回传 `ToolResult`→续写,见 INTERACTION TC2)。

## 4. Mock 服务端点契约

| 方法+路径 | 请求 | 响应 |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI ChatCompletion body(`stream` 可选) | `stream:true`→SSE(`data: {choices:[{delta...}]}` + `data: [DONE]`);否则整包 `{choices:[{message:{...}}]}` |
| `POST /v1/messages` | Anthropic Messages body | SSE 事件序列:`message_start`/`content_block_start`/`content_block_delta`/`content_block_stop`/`message_delta`/`message_stop` |
| `GET /v1/models` | — | OpenAI 风格 `{data:[{id,...}]}`;模型列表来自 `mock-config.json` 的 `models` 或默认 5 个 |
| `GET /v1/mock-config` | — | 当前生效配置 + 哪些字段被环境变量覆盖 |
| `POST /v1/mock-config` | Mock 配置 JSON(`ttft`/`tokenMs`/`toolProb`/`thinkProb`/`maxTokens`/`seed`/`port`/`models`) | 写入 `mock-config.json`,下次启动生效 |
| `OPTIONS *` | — | CORS 预检 |

- 鉴权:忽略任意 `Authorization`/`x-api-key`。
- CORS:`Access-Control-Allow-Origin: *` + 常用方法/头。
- 格式按路径自动判定。

### 4.1 工具调用帧格式(契约)
- **OpenAI 流式**:`delta.tool_calls[{index, id, function:{name, arguments}}]`,`arguments` 为 JSON 字符串片段;收尾 chunk 仅 `finish_reason="tool_calls"`。
- **Anthropic 流式**:`content_block_start`(type `tool_use`,`id`,`name`)→ `content_block_delta`(`input_json_delta`,JSON 片段)→ `content_block_stop`;`message_delta.stop_reason="tool_use"`。

### 4.2 思考帧格式(契约)
- **OpenAI**:`delta.reasoning_content`(流式);非流式 `message.reasoning_content`。
- **Anthropic**:`thinking` content block → `thinking_delta` → `content_block_stop`,随后才是 text block。

## 5. 持久化层(文件优先 + localStorage 回退)

- `core` 定义 schema/默认值/校验,不假设介质。
- `ui` 实现**存储适配层**(`fs-storage.ts`,见 IMPLEMENTATION §4.5):统一接口(`loadSettings`/`saveSettings`/`loadConvList`/`saveConvList`/`loadMessages(id)`/`saveMessages(id)`/`loadTTFT`/`saveTTFT`),内部按能力分主/回退两条路径。

### 5.1 主路径:File System Access API(本地目录,资源管理器可见)
- 用户在设置里点「选择数据目录」→ `window.showDirectoryPicker({ mode: 'readwrite' })` 授权一个目录。
- handle 存 IndexedDB(`verve_fs_handle`),下次启动用 `navigator.storage.getDirectory`/`indexedDB` 恢复权限,免每次重选(页面刷新自动重连;彻底关浏览器后需用户再点一次确认,这是浏览器安全策略)。
- **目录布局**(JSON,人可读可编辑):
  ```
  <授权目录>/                 如 D:\VerveGant-data\
  ├── settings.json           # Settings(多 profile/激活 id/镜像/全局开关)
  ├── conversations.json      # Conversation[](列表,轻量)
  ├── ttft.json               # TTFT 历史移动平均
  └── conversations/
      ├── <convId>.json       # 单对话消息体(Message[],含 toolResults)
      └── ...
  ```
- 每对话消息体分文件,避免单文件过大;`conversations.json` 只存列表元数据。流式过程中内存累积,流结束(`done`/abort)后批量落盘(非每 token 写文件,避免 IO 风暴)。
- **优点**:本地可见、可备份(复制目录即可)、可手动编辑 JSON;多设备同步可用网盘同步该目录。

### 5.2 回退路径:localStorage(不支持 FSA 的浏览器)
- Firefox/Safari 无 FSA → 回退 `localStorage`:key 同前(`local_verve_settings`/`local_verve_conversations`/`local_verve_messages_{id}`/`local_verve_ttft`),分 key 避免单 key 触顶。
- 此路径下数据在浏览器内,资源管理器**看不到**;提供「导出全部数据」(下载一个 zip/json)与「导入」按钮作为可见性补偿(见 INTERACTION CF4 / RC5)。
- **存储预警阈值(4MB,仅回退路径)**:单个 key 字节数达 **4MB(约 80% 浏览器容量)**即触发预警——前端抛 `storage-quota-warning`,toast 提示"存储接近上限,建议删除旧对话或改用本地目录存储",引导用户清理或迁移到文件存储(见 INTERACTION RC4)。浏览器实际上限因厂商/模式而异(通常 5–10MB),触顶时捕获 `QuotaExceededError`,toast 提示"存储已满"。文档统一用 **4MB 预警 / 触顶报错**表述(仅回退路径),不再写"5MB 上限"。

### 5.3 降级判定
- 启动时检测 `'showDirectoryPicker' in window`;且有已存 handle → 主路径。
- 检测支持但无 handle 且用户未授权 → 默认进回退路径(localStorage),设置里提示"启用本地目录存储可见对话历史",点 CF5 授权后迁移。
- 主路径中途 handle 失效(用户删了目录/盘)→ 捕获 `NotFoundError`,toast 提示"目录不可用,已临时回退内存+localStorage",不丢已加载的对话。

### 5.4 旧数据兼容与迁移
- 加载时若 profile 缺 `protocol` 回退 `'openai'`(现有配置均为 OpenAI 兼容);缺 `topP` 默认 1.0。
- 从 localStorage 迁移到目录:首次授权目录时,若目录为空且 localStorage 有数据 → 一次性把 localStorage 内容写进目录,完成后 localStorage 保留作备份(不自动清,用户手动清)。
- `cli`(Phase 3)实现 JSON 文件层,复用同一 schema 与目录布局,可直读 ui 写的目录。

## 6. 暗色科技感主题(前端)

| 用途 | 色值 |
|---|---|
| 主背景 | `#0a0a14` |
| 二级背景 | `#12121e` |
| 三级背景 | `#1a1a2e` |
| 主强调(青) | `#00d4ff` |
| 二级强调(紫) | `#7c3aed` |
| 主文字 | `#e8e8f0` |
| 二级文字 | `#8888aa` |
| 边框 | `#2a2a3e` |
| 错误 | `#ef4444` |
| 成功 | `#22c55e` |

视觉:网格背景、霓虹辉光、毛玻璃、消息滑入动画。

## 7. 目标目录结构(Monorepo)

```
verve-gant/
├── docs/
│   ├── ARCHITECTURE_CN.md
│   ├── DESIGN_CN.md
│   ├── IMPLEMENTATION_CN.md
│   ├── INTERACTION_CN.md
│   └── DEPLOYMENT_CN.md
├── packages/
│   ├── core/                  @verve-gant/core
│   │   ├── src/
│   │   │   ├── types.ts           # ModelProfile/Settings/Message/StreamEvent... + profile schema/默认值/校验/兼容(createDefaultProfile/getActiveProfile/normalizeProfile/normalizeSettings) + buildApiUrl
│   │   │   ├── skills.ts          # SkillConfig 类型与默认值(Phase 1 埋点)
│   │   │   ├── openai.ts          # buildRequestBody/parseSSEStream
│   │   │   ├── anthropic.ts       # buildAnthropicBody/parseAnthropicSSE
│   │   │   ├── streamChat.ts      # 按 protocol 分派
│   │   │   └── index.ts
│   │   └── package.json
│   ├── ui/                     @verve-gant/ui
│   │   ├── src/
│   │   │   ├── contexts/  Settings/Conversation/Chat Context
│   │   │   ├── components/ Sidebar/Chat/...
│   │   │   ├── utils/fs-storage.ts  # 存储适配层(FSA 目录主 / localStorage 回退)
│   │   │   ├── utils/storage.ts    # localStorage 层(回退,浏览器专属)
│   │   │   ├── hooks/ ...
│   │   │   ├── styles/index.css
│   │   │   ├── App.tsx main.tsx
│   │   │   └── vite-env.d.ts
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   └── package.json
│   ├── llm-gateway/            @verve-gant/llm-gateway
│   │   ├── src/
│   │   │   ├── index.mjs          # 入口:读配置→createMockServer().listen()
│   │   │   ├── server.mjs         # createMockServer(导出)
│   │   │   ├── config.mjs / content.mjs / tools.mjs / stream.mjs
│   │   │   ├── openai.mjs / anthropic.mjs
│   │   │   └── (Phase2: agent-loop.mjs / tool-registry.mjs / sandbox.mjs / memory.mjs)
│   │   └── package.json
│   ├── cli/                   @verve-gant/cli (Phase 3 占位,**当前不可用**,无脚本)
│   └── standalone/            @verve-gant/standalone (Phase 3 占位,**当前不可用**,无脚本)
├── pnpm-workspace.yaml
├── package.json               # 根(name: verve-gant, private:true)
├── tsconfig.base.json
├── .gitignore
└── README.md
```

## 8. 待定项(明确留口,不阻塞 Phase 1)
- **多模态输入**:profile 是否需 `supportsVision`/`supportsVideo` 及对应多模态请求构造(当前 OpenAI 已支持 image_url,Anthropic image source 待 Phase 1 实现时补)。
- **更细采样参数**:`topK`/`presencePenalty` 等是否进 schema(当前不加,需要再说)。
- **服务端会话态**:Agent runtime 是否引入 session_id(Phase 1 前端全量回传,先不需要)。
- **沙箱选型 / 向量记忆**:Phase 2 决策。
- **Electron vs Tauri**:Phase 3 决策。
