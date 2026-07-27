# Verve Gant — 实现方案

> 承接 `ARCHITECTURE_CN.md` 与 `DESIGN_CN.md`。本文聚焦**实现分期与顺序**、**各包模块划分**、**关键算法**、**验收标准**与**风险对策**。数据结构见 DESIGN §1,接口契约见 DESIGN §3。

## 1. 实施分期

| 期 | 范围 | 状态 |
|---|---|---|
| **Phase 1** | Mock 服务 + 协议层 + 前端 SPA + **前端工具循环(执行 host 工具并续写)** + 内核接缝预留 + monorepo 骨架 | ✅ 当下 |
| **Phase 2** | Agent runtime(把循环上移服务端 + 记忆/沙箱/会话态),在 `llm-gateway` 内演进 | 📋 下一步 |
| **Phase 3** | CLI + Standalone App,复用内核换外壳 | 📋 更后 |

### Phase 1 实施顺序
1. monorepo 骨架:`pnpm-workspace.yaml` + 根 `package.json` + `tsconfig.base.json` + 包目录占位。
2. `packages/core`:类型 + profile schema + OpenAI/Anthropic provider + `streamChat` 分派(收 `ModelProfile`)。可独立单测。
3. `packages/llm-gateway`:Mock 服务(OpenAI 端点先通 → Anthropic)。curl 独立验收两格式流式 + tool call。
4. `packages/ui`:从旧 `src/` 迁入,改用 `@verve-gant/core`,`ChatContext` 按 protocol 分流,渲染工具卡片,**跑前端工具循环**(执行 host 工具→回传结果→续写)。
5. 根脚本:`pnpm dev` 一条命令同起 ui + mock(concurrently)。
6. 自测链路(§6,含工具循环回归)。

## 2. `packages/core` — 同构内核实现

### 2.1 模块
| 文件 | 职责 |
|---|---|
| `types.ts` | `ModelProfile`/`Settings`/`Message`/`ToolCall`/`StreamEvent`/`MockConfig` 等类型 + `createDefaultProfile`/`getActiveProfile`/`normalizeProfile`/`normalizeSettings` + `buildApiUrl`(baseUrl 自动补 `/v1`,见下) |
| `openai.ts` | `buildRequestBody` + `parseSSEStream` + `testOpenAIConnection` |
| `anthropic.ts` | `buildAnthropicBody` + `parseAnthropicSSE` + `testAnthropicConnection` |
| `streamChat.ts` | 按 `profile.protocol` 选 provider、发 fetch、返回统一 `AsyncGenerator<StreamEvent>`(收 `ModelProfile` 而非 `Settings`) |

> **`buildApiUrl(baseUrl, endpoint)`**:规范 baseUrl 并拼路径——去末尾斜杠;若 baseUrl 不含 `/v1` 段则自动补 `/v1`(Anthropic/OpenAI 兼容端点标准布局是 `/v1/<endpoint>`,用户常漏填 `/v1` → 404)。例:`http://x:8080` + `messages` → `http://x:8080/v1/messages`;`http://x:8080/v1` + `messages` → 同。`streamChat`/`testOpenAIConnection`/`testAnthropicConnection` 三处请求 + UI 调试面板的 URL 显示统一用它。

### 2.2 关键算法

**OpenAI SSE 解析**(`parseSSEStream`):
- 读 `response.body` 为 `ReadableStream`,按 `\n` 切行,缓冲不完整行。
- 每行剥 `data: ` 前缀;`[DONE]` → emit `done`。
- `delta.content` → `token`;`delta.reasoning_content` → `thinking`。
- `delta.tool_calls[]`:按 `index` 对齐,累积 `function.name`(首片带)与 `function.arguments`(分片拼接),每片 emit `tool_call` 增量。**协议层只 emit 增量字符串,不阻塞等完整 JSON**;解析时机在 UI 层(见 §4.2)。

**OpenAI 请求构造**(`buildRequestBody`):
- 入参为 `(profile: ModelProfile, messages: Message[], opts)`。
- **采样参数省略逻辑**:仅当 `profile.useMaxTokens/useTemperature/useTopP` 为 `false` 时,对应 `max_tokens`/`temperature`/`top_p` 才写入请求体;为 `true`(默认)则省略,让服务端用其默认值。

**Anthropic SSE 解析**(`parseAnthropicSSE`):
- 同样的 SSE 帧读取(SSE 协议层与 OpenAI 共用读取逻辑,可抽 `readSSEFrames(response)` helper)。
- 解析事件:
  - `message_start` → 初始化。
  - `content_block_start`(type `text`/`thinking`/`tool_use`)→ 准备块;`tool_use` 带初始 `id`/`name`。
  - `content_block_delta`:`text_delta`→`token`、`thinking_delta`→`thinking`、`input_json_delta`→累积到对应 tool_use 块的 args,emit `tool_call` 增量。
  - `content_block_stop`→ 闭合块。
  - `message_delta`(带 `stop_reason`)→ 记录。
  - `message_stop`→ `done`。

**Anthropic 请求构造**(`buildAnthropicBody`):
- 入参为 `(profile: ModelProfile, messages: Message[], opts)`(收 `ModelProfile` 而非 `Settings`)。
- OpenAI 式 messages → `/v1/messages` 体。
- **`system` 提取**:从 `messages` 数组抽出所有 `role === 'system'` 的消息,合并文本后放入顶层 `system` 字段;这些 system 消息**不出现在 Anthropic 的 `messages` 数组中**。调用方传入的 `messages` 含 system 时无需自行分离,由本函数统一处理(契约见 DESIGN §3.1)。
- `max_tokens` 必填(Anthropic 硬性要求),取 `profile.maxTokens`(默认 4096)。
- **采样参数映射**:`profile.temperature` → `temperature`(仅 `useTemperature` 为 false 时才包含,否则省略让服务用默认);`profile.topP` → `top_p`(仅 `useTopP` 为 false 时才包含)。
- 多模态:`{type:'image_url',image_url}` → `{type:'image',source:{type:'base64',media_type,data}}`。
- `tools` 用 Anthropic schema;`thinking` 按需加。
- `enableSearch` 拼进 `system`;`enableThinking` 走 `thinking` 参数。

**同构纪律**:本包只用 `fetch`/`Response`/`TextDecoder`/`ReadableStream`/`AbortController`。不 import `react`,不碰 `window`/`document`/`localStorage`/`showDirectoryPicker`(这些存储相关 API 都在 `ui` 的 `storage.ts`/`fs-storage.ts`,不进 `core`)。

## 3. `packages/llm-gateway` — Mock 服务实现

纯 Node 内置模块(`http`/`crypto`/`stream`),零运行时依赖。

> **Mock 效果验证声明(重要,见 ARCHITECTURE §6.3)**:Mock 不调任何真实模型,正文/工具参数/思考均为随机生成,**不反映真实模型推理质量与协议行为细节**。Mock 产出**仅用于前端渲染回归、流式管线、工具卡片/思考块视觉的演练,不可作为模型效果/回答质量/工具选择准确性的验证依据,可能不准确**;真实集成须指向真实端点。

### 3.1 模块
| 文件 | 职责 |
|---|---|
| `index.mjs` | 入口:读配置(`loadConfig`,优先级 env>mock-config.json>默认)→ `createMockServer(config).listen(config.port)`;启动日志打印生效值与是否加载了配置文件 |
| `server.mjs` | 导出 `createMockServer(config)`:路由分发 + CORS + 忽略鉴权。路由:`GET/POST /v1/chat/completions`、`/v1/messages`、`GET /v1/models`、`GET/POST /v1/mock-config`(读写 `mock-config.json`) |
| `config.mjs` | 配置加载:`环境变量 > mock-config.json 文件 > 硬编码默认`。导出 `loadConfig`/`readMockConfigFile`/`writeMockConfigFile`/`serializeConfig`/`MOCK_CONFIG_FILE`(`packages/llm-gateway/mock-config.json`,已 gitignore) |
| `content.mjs` | 随机正文/代码/表格/mermaid/katex 模板池 + 可种子化 PRNG(mulberry32) |
| `tools.mjs` | 内置假工具定义 + 随机参数生成 |
| `stream.mjs` | 通用 SSE 帧写入 `writeSSE(res,event,data)` + TTFT/token 间隔仿真(**未来 agent runtime 复用**) |
| `openai.mjs` | OpenAI 帧生成(流式 delta + 非流式整包 + tool_calls/reasoning_content) |
| `anthropic.mjs` | Anthropic 帧生成(事件序列 + tool_use/thinking block) |
| `mcp/` | **Phase 2 新增、Phase 1 不存在(占位规划)**:`client.ts`(MCP Client 连接管理)/`registry.ts`(合并 tools/list 为统一 schema)/`executor.ts`(tool_calls 路由到对应 Skill)/`discovery.ts`(按 skills 配置启动/连接)。详见 §7.1。Phase 1 模块表列此行仅为预告,实际目录到 Phase 2 才建 |

### 3.2 关键算法

**随机内容**(`content.mjs`):
- **轻量句子模板池(非真实 LLM 词表)**,用 mulberry32 PRNG 做确定性随机选择。模板按类别分组:
  - **陈述句**(8 条)如:`"根据我的理解,{topic} 的核心是 {concept}。"` / `"我认为 {topic} 的关键在于 {factor}。"`
  - **解释句**(6 条)如:`"简单来说,{topic} 指的是 {simple_def}。"` / `"本质上,{topic} 做的事情是 {essence}。"`
  - **列举句**(5 条)如:`"核心要素包括:{item1}、{item2} 和 {item3}。"`
  - **总结句**(4 条)如:`"综上所述,{topic} 的价值在于 {value}。"`
  - **过渡句**(5 条)如:`"接下来,我们来探讨 {next_topic}。"`
  > 共 ~28 条模板 + 占位符词库,词库含 `topic`(AI/大模型/Transformer/RAG/Agent...)、`concept`(注意力机制/对比学习...)、`aspect`(架构设计/推理性能...)等。**模板内容是 AI/ML 话题,仅为练 markdown 渲染与流式管线,不模拟真实知识/效果**——见 §3 顶部"Mock 效果声明"。
- **Markdown 元素组合权重**(每段独立按权重选元素类型):

  | 元素 | 概率 | 说明 |
  |---|---|---|
  | 纯文本段落 | 35% | 陈述/解释/总结 |
  | 有序/无序列表 | 25% | 3–5 条目 |
  | 围栏代码块 | 15% | 语言在 js/py/tsx/sh/go/rust 中随机 |
  | 表格 | 10% | 2–4 列,3–5 行 |
  | 行内代码 | 8% | `code` 样式 |
  | Mermaid 流程图 | 5% | 简单 flowchart |
  | KaTeX 公式 | 2% | 行内或块级,避免过多 |

  权重和 100%。
- 长度受 `MOCK_MAX_TOKENS` 约束,按"字数 ≈ token 数"粗略计,逐 token 切分喂延迟仿真。
- **`MOCK_SEED` 固定时的可复现性**:用 mulberry32 PRNG,`seed` 固定 → 每次 `next()` 返回相同的伪随机序列,保证**同一 `MOCK_SEED` + 同一请求体**多次请求输出完全一致。种子影响所有随机决策:模板选择与组合顺序、占位符词选择、Markdown 元素类型选择、工具是否触发(`toolProb`)、工具调用次数(1–3)、工具参数填充值、思考是否触发(无显式标志时 `thinkProb`)、延迟抖动(TTFT/token 间隔偏移)、正文长度(`maxTokens` 内随机截断点)。
  > **示例**:种子是**全局**作用于 PRNG 的,与请求体内容无关。即固定 `MOCK_SEED=42` 后:两次发**完全相同**的请求体(同 model、同 messages、同 stream)→ 输出逐字节一致;若两次请求体**仅 model 名不同**(如 `mock-gpt` vs `mock-claude`)→ 由于请求体不同,PRNG 消费序列不同,输出**不保证**一致。换言之,"可复现"的判定是「同种子 + 同请求体」两者同时成立,而非仅看种子。

**随机工具调用**(`tools.mjs`):
- 工具来源:优先请求里的 `tools`,否则内置 `get_weather`/`search_web`/`run_calc`。
- 触发:按 `MOCK_TOOL_PROB` 概率决定本次是否走工具调用。
- **工具参数填充规则**(请求携带 `tools` 时,按 `parameters` JSON Schema 填充随机值):

  | JSON Schema 类型 | 填充规则 |
  |---|---|
  | `string` | 从占位符词库随机取词,或生成 `"value_<rand>"` |
  | `number`/`integer` | 按 `minimum`/`maximum` 区间随机;无区间则 0–1000 |
  | `boolean` | 随机 true/false(各 50%) |
  | `array` | 随机 1–5 个元素(元素按 `items` 递归填充) |
  | `object` | 递归填充 `properties` 必填字段 |
  | `enum` | 从枚举值列表随机选一项 |

  无 `tools` 时用内置工具的固定 schema。
- OpenAI 流式:`delta.tool_calls[].function.arguments` 增量吐 JSON 字符串片段(按 token 切),收尾仅 `finish_reason="tool_calls"`。非流式整包 `choices[0].message.tool_calls`。
- Anthropic 流式:`content_block_start`(tool_use,带 id+name)→ `content_block_delta`(input_json_delta,按 token 切)→ `content_block_stop`;`message_delta.stop_reason="tool_use"`。
- 偶尔(可配)在 tool call 前后附一段正文解释。

**思考过程**:请求**显式要求思考**时(Deploy 标志:OpenAI 侧 DeepSeek `enable_thinking: true`、Anthropic 侧 `thinking` 参数)**强制触发思考**,忽略 `MOCK_THINK_PROB`,先吐 reasoning 再吐正文。请求**无显式思考标志**时,按 `MOCK_THINK_PROB` 概率决定是否触发。OpenAI `delta.reasoning_content`;Anthropic `thinking` block + `thinking_delta`。

**延迟仿真**(`stream.mjs`):
- TTFT 200–800ms(思考更长);每 token 间隔 20–60ms。
- `await sleep(interval)` 在每帧/token 之间;`AbortSignal` 友好(请求中断即停)。
- `writeSSE(res,event,data)` 通用 SSE 帧写入助手(现 OpenAI/Anthropic 帧生成器各自直接拼 `event:`/`data:` 串写入,未调用该助手;该助手作为 Phase 2 agent runtime 复用统一 SSE 写入的预留接口保留)。

### 3.3 配置(`config.mjs`)
| 变量 | 默认 | 说明 |
|---|---|---|
| `MOCK_PORT` | 8787 | 避开 vite 5175、常见本地模型 8000 |
| `MOCK_TTFT_MS` | `200-800` | 首 token 延迟区间(可给值固定) |
| `MOCK_TOKEN_MS` | `20-60` | 每 token 间隔 |
| `MOCK_TOOL_PROB` | 0.3 | 触发工具调用概率 |
| `MOCK_THINK_PROB` | 0.2 | 触发思考概率(**仅当请求无显式思考标志时生效**;请求显式要求思考则强制触发,忽略此概率) |
| `MOCK_MAX_TOKENS` | 512 | 单次回复上限 |
| `MOCK_SEED` | 随机 | 种子,固定则可复现 |

> **配置优先级**:`环境变量 > packages/llm-gateway/mock-config.json 文件 > 硬编码默认`。
> `loadConfig()` 启动时读一次文件(`readMockConfigFile`);前端「Mock 服务配置」抽屉保存时 `POST /v1/mock-config` → `writeMockConfigFile` 写文件,**需重启 Mock 进程才生效**。`serializeConfig` 把内部表示转成扁平结构(供 GET 返回/存文件)。`/v1/models` 的列表来自 `config.models`(文件里)或默认 5 个 mock 模型。详见 DEPLOYMENT §5 / server.mjs 路由。

### 3.4 调用示例
```bash
# OpenAI 流式
curl -N http://localhost:8787/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"mock-gpt","messages":[{"role":"user","content":"hi"}],"stream":true}'
# Anthropic 流式
curl -N http://localhost:8787/v1/messages \
  -H 'Content-Type: application/json' -H 'anthropic-version: 2023-06-01' \
  -d '{"model":"mock-claude","max_tokens":512,"messages":[{"role":"user","content":"hi"}],"stream":true}'
```
Python SDK:`base_url` 指向 `http://localhost:8787/v1`,`api_key` 任意。

> **`anthropic-version` 版本说明**:Mock 的 Anthropic 事件序列(`message_start`/`content_block_*`/`message_delta`/`message_stop`)是**固定生成**的,服务端**不读取也不校验**调用方传的 `anthropic-version` 头——传任意值都得到同一套 `2023-06-01` 形态的事件序列。当前 Mock **仅产出 `2023-06-01` 版本形态的响应**(实质等于只支持该版本);前端经 `@verve-gant/core` 调用时固定发送 `anthropic-version: 2023-06-01`。Anthropic 若未来推新版本,需届时在 `anthropic.mjs` 同步帧格式——**升级策略:若 Anthropic 发布新版本,届时需同步更新 `anthropic.mjs` 中的事件解析逻辑**(新版本可能引入新事件类型/字段,需在帧生成器中补齐并补充对应测试用例),并视情况按请求头或配置选择不同的事件序列形态。

## 4. `packages/ui` — 前端实现

### 4.1 从旧 `src/` 迁入
- 现有 `src/` 迁入 `packages/ui/src/`。
- `ChatContext` 改为 import `@verve-gant/core` 的 `streamChat`(收 `ModelProfile`),不再自己拼 fetch;由 `SettingsContext` 提供激活 profile。
- `api.ts`(原 OpenAI 客户端)拆解:协议逻辑进 `core`,UI 不保留协议细节。
- `types/index.ts` 内容并入 `core/src/types.ts`(UI 只 re-export 或直接 import core)。
- `storage.ts` 留在 UI,实现 localStorage 层(回退,浏览器专属)。新增 `fs-storage.ts`:存储适配层(FSA 目录主 / localStorage 回退,见 §4.5 / DESIGN §5)。新增 `tool-loop.ts`:前端工具循环 + 内置 host 工具注册表。

### 4.2 ChatContext 按 protocol 分流 + 前端工具循环
- `sendMessage`:取激活 `profile` 调 `core.streamChat(profile, messages, opts)`;`buildRequestBody`/`buildAnthropicBody` 由 `streamChat` 内部按 `profile.protocol` 选。
- **消费 `StreamEvent`**:`token`→累积正文;`thinking`→累积思考;`tool_call`→累积到 `message.toolCalls`;`done`→本轮结束。其余(用户消息入库、assistant 占位、abort、retry)与协议无关,共享。
  - **`usedThinking`/`usedSearch` 写入时机**:在 `sendMessage` 开头按请求构造时的 `opts.enableThinking`/`opts.enableSearch` **立即**记到本次 assistant 占位消息的 `usedThinking`/`usedSearch`(开关是发送时确定的,不是结束时才确定);`done` 事件持久化消息时带上这两个字段。这样即使中途 abort/出错,标志也准确反映"本次请求是否带了思考/搜索"。
- **`tool_call` arguments 解析策略(增量安全)**:协议层每片 emit `argumentsDelta` 字符串,UI 按 `index` 累积到 `rawArguments`。每次增量后尝试 `JSON.parse(累积串)`:
  - 成功 → 更新 `parsedArguments`(对象),UI 渲染时优先显示格式化 JSON。
  - 失败 → 保留 `rawArguments` 原始字符串,UI 显示原始串(不美观但可用,不报错)。
  - 流结束(`done`)仍 parse 失败 → 显示原始串 + 标记"参数解析异常"。
  - 调用方据此决定"JSON 完整":不依赖协议层判断,而是 parse 成功即视为完整。
- **前端工具循环(Phase 1 执行工具并续写,见 INTERACTION TC2)**:
  1. 收到 `done` 且本条 `message.toolCalls` 非空 → 进入循环。
  2. 对每个 `ToolCall` 执行内置 host 工具(`http_fetch`/`web_search`/`file_io`/`time`,**白名单受前端控制,无沙箱**)。
  3. 结果写入 `message.toolResults`(`{toolCallId, name, content, isError}`),并把 tool 消息(`role:'tool'`/Anthropic `tool_result`)追加到 `messages`。
  4. 用更新后的 `messages` 再次调 `streamChat` 续写;循环直到模型无 `tool_calls`。
  5. 循环中产生的中间 text/thinking 正常累积;UI 在工具卡片旁展示执行结果。
  6. **软限制:循环最多 5 轮**。即第 5 轮续写仍收到 `tool_calls` 时,前端不再发起下一轮,而是停止并在 UI 标注"已达工具循环上限(5 轮)"。**原因:防止死循环**——Mock 的工具参数随机生成、工具结果回传后模型可能继续返回 `tool_calls`,在无真实模型"判断任务完成"能力时极易陷入无限续写;5 轮上限是对 Phase 1(尤其 Mock 场景)的安全兜底,真实模型极少触发。该上限为常量(实现于 `tool-loop.ts`),如需调整改此常量。
- **Mock 工具结果处理**:Mock 的 `tool_calls` 参数是随机的(见 §3.2 / ARCHITECTURE §6.3 声明),host 工具按真实工具语义执行(如 `get_weather` 取随机参数 → 实际不联网、返回占位/错误结果)并续写。**Mock 循环仅用于验证前端循环管线(执行→回传→续写)是否跑通,不作为模型工具选择质量的依据**。
- 真实模型与 Mock 走同一套代码,仅 profile 不同。

### 4.3 工具调用 UI
- `MessageItem` 正文下方渲染「🔧 工具调用」卡片:工具名 + 参数 JSON(复用 `ReactMarkdown` 的代码渲染或轻量 `<pre>`)。
- **折叠/展开时序**(与思考块一致):流式中**默认展开**,让用户看到参数实时累积(`parsedArguments` 格式化 JSON,parse 失败显示原始串);流结束后**自动折叠**只显示工具名,避免占用空间;用户可手动点击展开/折叠。
- 工具循环执行后,卡片下方附加执行结果(`toolResults`),同样可折叠。

### 4.4 SettingsModal
- profile 编辑表单加 `protocol` 单选(OpenAI / Anthropic)。
- **API Key 字段按 protocol 切换 label/placeholder**:OpenAI → "API Key (Bearer Token)" / 占位 `sk-...`;Anthropic → "API Key (x-api-key)" / 占位 `sk-ant-...`。让用户明确同一字段用于两种协议(见 INTERACTION CF1)。
- **API Key 输入框右侧「眼睛」按钮**:`onMouseDown`/`onTouchStart` 切 `type=text` 显示真实值,`onMouseUp`/`onMouseLeave`/`onTouchEnd` 切回 `type=password`(黑点)。按住查看、松开隐藏,避免明文常驻。
- **「设为当前使用」入口在左侧列表项的 hover 工具条**里(非激活项显示,在删除按钮左侧),点该项即 `switchProfile(id)` 并保存其草稿(若正在编辑它)。底部不再放该按钮。
- 「测试连接」按 protocol 分调 `testOpenAIConnection`/`testAnthropicConnection`;**结果同步记入调试面板**(方法标 `TEST`),失败时可见真实错误。
- 内置「Mock(本地模拟)」预设 profile:`baseUrl: http://localhost:8787/v1`、`protocol: openai`、`modelName: mock-gpt`,一键创建。
- **「Mock 服务配置」改为右侧抽屉**(不再用内嵌折叠区撑大主面板):编辑 TTFT/TPT/概率/模型列表,保存时 `POST /v1/mock-config` 写入 `mock-config.json`(同时存 localStorage 备份);抽屉内「Mock 进程当前生效配置」用 `GET /v1/mock-config` 拉取显示(标 env 覆盖)。见 §3.3 / DEPLOYMENT §5。
- **「选择数据目录」按钮**(见 CF5):调 `chooseDataDir()` 授权本地目录,启用文件存储;显示当前模式("本地目录: D:\VerveGant-data" 或 "浏览器存储(回退)")与"切换/断开"操作。

### 4.5 文件存储适配层(`fs-storage.ts`)

目标:让对话历史落到本地可见 JSON 文件,资源管理器可见、可编辑、可备份;不破坏 `core` 同构纪律(存储层只在 `ui`,见 §2.2)。统一接口对上层透明:

```ts
// 适配层对外接口(上层 Context 只调这组,不关心主/回退)
loadSettings(): Promise<Settings>;        saveSettings(s: Settings): Promise<void>;
loadConvList(): Promise<Conversation[]>;  saveConvList(list: Conversation[]): Promise<void>;
loadMessages(id: string): Promise<Message[]>;  saveMessages(id: string, msgs: Message[]): Promise<void>;
loadTTFT(): Promise<number[]>;            saveTTFT(arr: number[]): Promise<void>;
chooseDataDir(): Promise<void>;           // 弹目录选择器,授权后切主路径
getStorageMode(): 'fs' | 'local';          // 当前生效路径
```

**主路径(File System Access API)**:
- `chooseDataDir()`:`window.showDirectoryPicker({ mode: 'readwrite' })` 取 handle,存 IndexedDB(`verve_fs_handle`)。
- 启动时 `queryPermission` + `requestPermission` 复用 handle;失败(用户拒/删盘)→ 降级回退路径。
- 目录布局:`settings.json` / `conversations.json` / `ttft.json` / `conversations/<convId>.json`(见 DESIGN §5.1)。
- 写文件:`FileSystemFileHandle.createWritable()` → `write(json)` → `close()`;读:`getFile()` → `text()` → `JSON.parse`。
- **写入时机**:流式在内存累积(不每 token 写盘,避免 IO 风暴);`done`/abort/retry 后批量落盘当前对话 + 列表。`saveMessages` 防抖(如 300ms 合并多次状态更新)。

**回退路径(localStorage)**:
- 无 FSA 或 handle 不可用 → 用 `storage.ts` 的 localStorage 实现,同一接口。
- 单 key 达 4MB 预警、触顶报错(见 DESIGN §5.2 / INTERACTION RC4)。
- 提供「导出全部数据」(把 settings+conversations+messages 打包成 zip/json 下载)与「导入」(见 CF4)。

**降级与迁移**:
- `getStorageMode()` 返回当前态;设置 UI 据此显示"启用本地目录"或"已启用: <path>"。
- 首次从 localStorage 迁移到目录(§5.4):授权空目录 → 一次性写入 → localStorage 留作备份,不自动清。
- 主路径中途 `NotFoundError`(目录被删)→ toast 提示,切回 localStorage,已加载对话不丢。

**单测**:用固定对象 mock FSA handle,验证 `saveX/loadX` 往返一致、降级分支正确。

## 5. 根工作区与脚本

`package.json`(根):
```json
{
  "name": "verve-gant",
  "private": true,
  "scripts": {
    "dev": "concurrently -k \"pnpm --filter @verve-gant/ui dev\" \"pnpm --filter @verve-gant/llm-gateway start\"",
    "build": "pnpm -r build",
    "mock": "pnpm --filter @verve-gant/llm-gateway start"
  },
  "devDependencies": { "concurrently": "...", "typescript": "...", ... }
}
```
`pnpm-workspace.yaml`:
```yaml
packages:
  - 'packages/*'
```
`packages/ui` 的 `dev`:`concurrently` 起 vite(端口 5175)+ 可选 proxy。`packages/llm-gateway` 的 `start`:`node src/index.mjs`(端口 8787)。

> **`concurrently -k` 在 Windows 的注意**:`-k` 意为"一个进程退出则全杀"。部分 Windows / PowerShell 环境下 `-k` 可能行为异常(进程未按预期级联退出)。若 `pnpm dev` 在 Windows 下停止时出现残留进程,可移除 `-k`(改为手动 `Ctrl+C` 逐个停止),或用任务管理器结束 `node` 进程。

## 6. Phase 1 验收标准
- `curl -N :8787/v1/chat/completions`(stream)正常吐 token + 偶发 tool_calls。
- `curl -N :8787/v1/messages`(stream)按 Anthropic 事件序列吐。
- 前端切 Mock(OpenAI)profile → 流式 + 偶发工具卡片 + 思考块。
- **前端工具循环回归**:Mock 吐 `tool_calls` → 前端执行 host 工具 → 回传结果 → 续写直到无 `tool_calls`;UI 展示工具卡片 + 执行结果 + 续写正文。
- 前端切真实 OpenAI 兼容 profile → 行为符合预期(回归)。
- 前端切真实 Anthropic profile(若有 key)→ 正常流式。
- **文件存储回归(Chrome/Edge)**:设置里选数据目录 → 聊一轮 → 资源管理器在授权目录看到 `conversations/<id>.json` 含对话与工具结果;刷新页面 → handle 自动恢复,对话仍在;删目录 → 降级 localStorage + toast 提示,不丢已加载对话。
- **回退路径回归(Firefox/Safari 或禁用 FSA)**:数据进 localStorage;「导出全部数据」可下载、「导入」可恢复。
- monorepo:`pnpm dev` 一条命令同时起 ui + mock,均可用。

## 7. Phase 2 实现指引(服务端 Agent runtime,规划,现在不动)

> Phase 1 已让前端跑通工具循环(§4.2)。Phase 2 是把循环上移到 `llm-gateway` 服务端,并补沙箱/记忆/会话态,让外部客户端(curl/SDK)也能一行请求拿到 Agent 结果。循环与回传消息格式直接复用 Phase 1 前端那套。

### 7.1 在 `llm-gateway` 内演进,新增模块
| 文件 | 职责 |
|---|---|
| `agent-loop.mjs` | 服务端 ReAct/tool-calling 循环(迁自 Phase 1 前端逻辑):调真实模型→有 tool_calls 执行→append 工具结果→再调→直到无 tool_calls→返回。中间步骤以 `reasoning_content`/text 透传 |
| `tool-registry.mjs` | 工具 schema 声明(喂模型 `tools`)+ 分派执行(含 Phase 1 host 工具 + Phase 2 sandbox 工具 + MCP Skills 合并后的工具) |
| `sandbox.mjs` | 安全执行 LLM 生成代码(沙箱选型见下,仅 Phase 2 需要) |
| `memory.mjs` | 跨会话记忆,起步 SQLite |
| `mcp/client.ts` | MCP Client 初始化与连接管理,连接多个 Skills,管理连接生命周期 |
| `mcp/registry.ts` | 从所有已连接 Skills 拉 `tools/list`,合并为统一 tools schema,工具名加命名空间前缀 `skill__{name}__` |
| `mcp/executor.ts` | 接收模型 `tool_calls`,解析命名空间还原 skill 名与 tool 名,路由到对应 Skill 的 `tools/call`,返回执行结果 |
| `mcp/discovery.ts` | 按 `ModelProfile.skills` 配置启动 stdio 子进程或建立 SSE 连接 |

### 7.2 复用与提取
- 复用 `stream.mjs`(SSE 写入)+ `openai.mjs`/`anthropic.mjs` 帧封装。届时若 Mock 与 Agent 的帧逻辑重叠明显,提取共享帧工具(不提前抽)。
- runtime 调真实模型时,用 `core` 的协议层(Node 侧 import)。

### 7.3 关键决策(Phase 2 时定)
- 沙箱:Node `vm` / 子进程+资源限制 / Docker / WASM / 远程 gVisor,按部署目标选。
- 记忆:SQLite 起步,语义检索再上嵌入+向量库。
- 会话态:先无状态(每轮吃全量历史),服务端会话态作优化。

### 7.4 Skills(MCP)集成(Phase 2)
Phase 2 的 Agent runtime 通过 MCP 协议连接外部 Skills,而非硬编码工具。集成流程:
1. 请求到达 → `discovery` 按 `ModelProfile.skills` 配置启动/连接所有已启用 Skills(stdio 子进程或 SSE 连接)。
2. `registry` 拉取所有 Skills 的 `tools/list`,合并为统一 tools schema,注入请求 `tools` 字段(工具名 `skill__{skill_name}__{tool_name}`)。
3. 模型返回 `tool_calls` → `executor` 解析命名空间还原 skill 名与 tool 名 → 路由到对应 Skill 的 `tools/call`。
4. 执行结果以 `tool_result` 回填 → 继续 Agent Loop → 直到无 `tool_calls`。

**Phase 1 → Phase 2 复用**:
- `ModelProfile.skills` 字段 Phase 1 已存在于 schema 与 UI(CF1 Skills 区),仅不执行;加载时缺省视为 `[]`(旧数据兼容)。
- Phase 2 `llm-gateway` 新增 `mcp/` 模块读同一 skills 配置执行。
- 前端工具卡片展示 Skill 工具调用时,工具名做命名空间渲染(`skill__filesystem__read_file` → `filesystem.read_file`),与 Phase 2 完全兼容(Phase 1 已适配渲染,见 INTERACTION TC1)。

> **依赖与零依赖约束**:Phase 2 可选 `@modelcontextprotocol/sdk` 接入(见 DESIGN §2.2);若坚持 llm-gateway 零运行时依赖,可手写 JSON-RPC over stdio/sse 客户端(协议简单,端点少)替代。

## 8. Phase 3 实现指引(CLI / Standalone,规划,现在不动)

### 8.1 CLI(`packages/cli`)
- `repl` 命令:Node 交互式 chat,import `core.streamChat`,直接消费 `StreamEvent` 打印。
- `mock start` 命令:import `llm-gateway` 的 `createMockServer` in-process 起。
- profile 管理:读写 JSON 文件(复用 `core` schema,不重写)。
- 发行为:`npx @verve-gant/cli` 或全局 bin。

### 8.2 Standalone(`packages/standalone`)
- Electron:把 `ui` 包进 BrowserWindow,`llm-gateway` in-process(Main 进程跑 `createMockServer`)。
- Tauri:`ui` 编进 webview,`llm-gateway` 作 sidecar(独立 Node 二进制)或 Rust 重写。
- 选型 Phase 3 定(体积 vs Rust 介入 vs Mock 形态)。

## 9. 技术风险与对策
| 风险 | 对策 |
|---|---|
| Anthropic 流式事件序列复杂易错 | 对照官方 stream events 文档写固定输入 fixture,`parseAnthropicSSE` 单测 |
| `tool_calls` arguments 跨分片拼接错位 | 按 OpenAI `index`/Anthropic block index 对齐;UI 每片增量后尝试 `JSON.parse`,成功用对象、失败保留原始串,流结束仍失败标记"参数解析异常"(见 §4.2) |
| 前端工具循环与模型续写不一致 | 循环用同一 `messages` 累积,每次续写前 append `tool`/`tool_result` 消息;Mock 工具结果仅作管线回归,不作效果依据 |
| monorepo 跨包类型/导入路径混乱 | `tsconfig.base.json` 设 paths,包内 export 清晰;`core` 不反向依赖 `ui` |
| Mock 零依赖约束被破坏 | `llm-gateway` 不引任何 npm 包,全内置;CORS/SSE 手写 |
| 旧代码迁 monorepo 引入回归 | 渐进迁移:`core` 加默认值兼容旧 localStorage;UI 切 `core` 后跑回归链路 |
| React 19 / Tailwind v4 坑(历史教训) | 锁定 React 18 + Tailwind 3,不升 |
| File System Access API 仅 Chrome/Edge 支持 | 存储适配层降级到 localStorage + 导出/导入按钮兜底;主/回退走同一接口,上层无感(见 §4.5) |
| FSA handle 失效(目录被删/换盘) | 捕获 `NotFoundError`/`AbortError`,toast 提示并切回 localStorage,已加载对话留在内存不丢 |
| 流式高频写盘 IO 风暴 | 内存累积,`done`/abort 后批量落盘;`saveMessages` 防抖 300ms 合并 |

## 10. 改名与结构重组的执行清单(下一轮执行,本文档先定)
- 根文件夹 `local_chat` → `verve-gant`(git 历史不受影响)。
- 根 `package.json` `name` → `verve-gant`,`private:true`,改 workspace 脚本。
- PyCharm 项目名:`.idea/local_chat.iml` → `verve-gant.iml`(`.idea` 已 gitignore,仅本地)。
- `index.html` `<title>` → `Verve Gant`。
- 旧 `src/`、`vite.config.ts`、`tsconfig.json` 迁入 `packages/ui/`。
- 旧 `package.json` 依赖按子包重新分配:`ui` 拿 React/Tailwind/markdown 链;`llm-gateway` 不拿运行时依赖;根留 `concurrently`/`typescript`/`vite`(共享 dev)。
- `docs/` 保留五份文档(架构/设计/实现/交互/部署)。
