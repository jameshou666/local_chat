# Verve Gant — 架构设计

> 本文档是总纲,统一描述平台理念、整体结构、组件划分、演进路线(真实/模拟大模型 → Agent runtime → CLI / Standalone)。数据结构详见 `DESIGN_CN.md`,实现与算法详见 `IMPLEMENTATION_CN.md`。
>
> 本项目按**新项目**对待,不刻意体现与历史的差异。文档自洽,可独立阅读。

## 1. 项目定位

**Verve Gant** 是一个**可接真实大模型、可模拟、未来可编排**的大模型平台。一句话定位:

> 真实大模型、模拟大模型、Agent 编排——对调用方而言,是同一个东西。

- 接真实大模型 URL → 正常调用。
- 无真实大模型 → 本地 Mock 服务吃 OpenAI/Anthropic 格式请求,回同格式的随机正文与随机工具调用。
- Phase 1 即在前端跑**工具循环**:模型吐 `tool_calls` → 前端执行内置 host 工具 → 回传结果 → 再调用 → 直到无 `tool_calls` → 输出正文。
- 未来 → Agent runtime 把循环上移到服务端(`llm-gateway`),并补沙箱/记忆/会话态,仍以同一协议对外,让外部客户端也能一行请求拿到 Agent 结果。
- 再未来 → CLI 与桌面 App(Standalone),复用同一内核,作为不同交付外壳。

## 2. 设计理念(三原则)

1. **端点统一** —— 真实 LLM、Mock、Agent runtime 都是「OpenAI 或 Anthropic 兼容的 HTTP 端点」。调用方只认端点 URL + 协议,不关心后端性质。
2. **同构内核** —— 协议层、Mock 服务、Profile schema 写成框架无关(只用 Node18+ 与浏览器都有的 isomorphic API),可被 SPA / CLI / Standalone / Agent runtime 复用,不绑死 React/浏览器。
3. **渐进式** —— Mock 是最简单的兼容端点(随机、无状态),Agent runtime 是最复杂的(有状态编排),但**共用同一协议层与脚手架**。先把 Mock 与协议层做对,工具循环先在前端最小跑通,再上移到服务端 Agent runtime;Agent / CLI / Standalone 都是在 Phase 1 之上的增量。

## 3. 演进路线(三阶段)

| 阶段 | 组件 | 状态 | 一句话 |
|---|---|---|---|
| **Phase 1** | Mock 服务 + 协议层 + 前端 SPA + **前端工具循环** + 内核接缝预留 | ✅ 当下 | 能接真实模型,也能跑本地 Mock,双协议;前端已能执行工具调用并续写 |
| **Phase 2** | Agent runtime(服务端化) | 📋 规划(下一步) | 把工具循环上移到服务端,补沙箱/记忆/会话态,仍是兼容端点 |
| **Phase 3** | CLI + Standalone App | 📋 规划(更后) | 复用同构内核,换交付外壳 |

三阶段不是串行阻塞:Phase 2/3 复用 Phase 1 的协议层与脚手架,是增量,不是另起炉灶。Phase 2 的服务端循环是 Phase 1 前端循环的"上移与增强",不是从零开始——循环逻辑、工具注册表、回传消息格式在 Phase 1 已跑通。

## 4. 整体结构(Monorepo)

单仓多包,顶级命名 `verve-gant`,子包以 `@verve-gant/*` 命名。这样在 GitHub 上结构清晰、专业,且天然支持多外壳复用内核。

```
verve-gant/                      ← 顶级 monorepo
├── docs/                        ← 五份文档(架构/设计/实现/交互/部署)
│   ├── ARCHITECTURE_CN.md       (本文)
│   ├── DESIGN_CN.md
│   ├── IMPLEMENTATION_CN.md
│   ├── INTERACTION_CN.md
│   └── DEPLOYMENT_CN.md
├── packages/                    ← 子包
│   ├── core/                    ← @verve-gant/core  (同构内核:协议层 + profile/skills schema,见 DESIGN §7)
│   ├── ui/                      ← @verve-gant/ui    (前端 SPA)
│   ├── llm-gateway/             ← @verve-gant/llm-gateway (Mock + 未来 Agent runtime 服务)
│   ├── cli/                     ← @verve-gant/cli   (Phase 3,占位,**当前不可用**)
│   └── standalone/              ← @verve-gant/standalone (Phase 3,占位,**当前不可用**)
├── pnpm-workspace.yaml
├── package.json                 ← 根工作区(name: verve-gant)
├── tsconfig.base.json
└── README.md
```

### 4.1 包职责

| 包 | npm 名 | 职责 | 阶段 |
|---|---|---|---|
| `core` | `@verve-gant/core` | **同构内核**:OpenAI/Anthropic 协议层(buildRequest/parseSSE)、profile schema/默认值/校验、统一事件流类型。零 DOM/React 依赖,可被任何 JS 运行时复用 | Phase 1 |
| `ui` | `@verve-gant/ui` | 前端 SPA:Vite + React 18 + Tailwind v3 暗色科技感 Chat UI。依赖 `core` | Phase 1 |
| `llm-gateway` | `@verve-gant/llm-gateway` | 独立 HTTP 服务:Phase 1 = Mock 模型服务;Phase 2 在此包内演进为服务端 Agent runtime。零运行时依赖(纯 Node 内置模块) | Phase 1(Mock)→ 2(Agent) |
| `cli` | `@verve-gant/cli` | Node CLI:REPL chat + mock start + profile 管理。复用 `core` 与 `llm-gateway` 的 `createMockServer`。**Phase 3 预留,当前为占位目录,不可用** | Phase 3 |
| `standalone` | `@verve-gant/standalone` | 桌面 App(Electron 或 Tauri)。复用 `ui` + `core`,把 `llm-gateway` 作 sidecar 或 in-process。**Phase 3 预留,当前为占位目录,不可用** | Phase 3 |

### 4.2 为什么是 monorepo
- 内核(`core`)被 `ui`、`cli`、`standalone`、`llm-gateway` 共享,monorepo 让内核改动即时反映到所有外壳,无需发包。
- `llm-gateway` 的 Mock 与未来 Agent 共用 SSE/帧脚手架,放同一包内演进最自然。
- GitHub 上一眼可见多包结构,专业且意图清晰。

## 5. 系统组件图(运行时)

```
              调用方                              被调端点
  ┌──────────────────────┐                ┌──────────────────────────┐
  │ @verve-gant/ui  SPA  │──(profile)────▶│ 真实 OpenAI 兼容 LLM     │
  │  (Vite+React)        │   按 protocol   │   (vLLM/DeepSeek/OpenAI) │
  │        │             │   选 provider    │ 真实 Anthropic LLM      │
  │        ▼ core 协议层   │                  │ @verve-gant/llm-gateway  │
  │  buildRequest/parseSSE│                  │   · Mock(Phase1)        │
  └──────────────────────┘                  │   · Agent runtime(Phase2)│
  ┌──────────────────────┐                  └──────────────────────────┘
  │ @verve-gant/cli REPL │──(JSON 配置)─────┘
  └──────────────────────┘   (复用同一 core 协议层)
  ┌──────────────────────┐
  │ @verve-gant/standalone│──(打包 ui + 内嵌或 sidecar gateway)
  └──────────────────────┘
  ┌──────────────────────┐
  │ 外部客户端(curl/SDK)│── 直连 llm-gateway HTTP
  └──────────────────────┘
```

横向是「调用方」,纵向是「被调端点」。一切被调端点都讲 OpenAI 或 Anthropic 协议;一切调用方都复用 `@verve-gant/core` 的协议层。

## 6. 组件详述(Phase 1)

### 6.1 `@verve-gant/core` — 同构内核
- **协议层**:OpenAI provider(`buildRequestBody`/`parseSSEStream`)、Anthropic provider(`buildAnthropicBody`/`parseAnthropicSSE`),都产出统一 `StreamEvent`。工具调用 `arguments` 跨分片累积,每片以增量形式 emit,由调用方累积并在 JSON 可解析时 parse(不可解析则保留原始字符串,见 IMPLEMENTATION §4.2)。
- **同构纪律**:只用 `fetch`/`Response`/`TextDecoder`/`ReadableStream`/`AbortController`(Node18+ 与浏览器都有),不碰 React/DOM/`window`。
- **ModelProfile schema**:类型、默认值、校验、旧数据兼容。纯逻辑,不碰 localStorage。
- **消费单个 profile**:`streamChat` 接收 `ModelProfile`(而非整个 `Settings`)调用方负责维护镜像字段一致性(见 DESIGN §1.2/§3.1)。
- 这是 Phase 2/3 复用的支点:CLI REPL 直接 import `parseSSEStream` 跑 chat;Agent runtime 用同一协议层调真实模型。

### 6.2 `@verve-gant/ui` — 前端 SPA
- Vite + React 18 + Tailwind v3,暗色科技感 Chat UI(三栏:侧边栏/聊天/调试抽屉)。
- `ChatContext` 按 `profile.protocol` 选 core 的 provider,消费统一 `StreamEvent`。
- 渲染 Markdown(react-markdown + gfm/highlight/katex)、mermaid、思考块、**工具调用卡片**。Phase 1 已在 `ChatContext` 内跑**前端工具循环**:收到 `tool_calls` → 执行内置 host 工具 → 把结果作为 tool 消息回传 → 继续调用模型直到无 `tool_calls`(见 INTERACTION TC2、IMPLEMENTATION §4.2)。
- profile 与对话持久化:**优先用 File System Access API 落到用户授权的本地目录(JSON 文件,资源管理器可见、可编辑)**;不支持 FSA 的浏览器(Firefox/Safari)回退 `localStorage` + 手动导出/导入(浏览器专属层,见 DESIGN §5 / IMPLEMENTATION §4.1/§4.5)。
- **Skills(MCP)埋点(Phase 1 预留)**:`ModelProfile.skills?: SkillConfig[]`(见 DESIGN §1.1/§1.6)声明该 profile 可用的外部 Skills(MCP 风格)。UI 设置(CF1)可增删/启停 Skill 配置(name/transport/command/args/url/env/enabled)。**Phase 1 只存配置与 UI 展示,不执行**;工具卡片对 `skill__{server}__{tool}` 名做命名空间渲染(`skill__filesystem__read_file` → `filesystem.read_file`),提前适配 MCP 命名风格。执行归 Phase 2 服务端(见 §7.5)。

### 6.3 `@verve-gant/llm-gateway` — Mock 服务(Phase 1)
- 独立 Node 进程,**零运行时依赖**(纯内置 `http`/`crypto`/`stream`)。
- 端点:`POST /v1/chat/completions`(OpenAI)、`POST /v1/messages`(Anthropic),流式+非流式;`GET /v1/models`;`GET/POST /v1/mock-config`(读写 `mock-config.json`,见 §6.3 下);`OPTIONS *`(CORS)。
- 随机生成正文 / 工具调用 / 思考过程,带延迟仿真,可复现(种子)。
- 鉴权一律忽略(带 key 的真实配置也能调),宽松 CORS,外部客户端可直连。
- 入口只做"读配置→`createMockServer(config).listen()`",逻辑集中在可导出的 `createMockServer`,便于 CLI in-process、Standalone sidecar 复用。

> **Mock 的定位与效果验证声明(重要)**:Mock 是"假模型"——不调用任何真实模型,正文/工具参数/思考均为随机生成,**不反映真实模型的推理质量与协议行为细节**。因此:
> - Mock 的产出**仅用于 UI 渲染回归、流式管线、工具卡片/思考块视觉的演练**,不可作为"模型效果/回答质量/工具选择准确性"的验证依据,可能不准确。
> - Mock 不能用于 Anthropic / OpenAI 真实 API 的集成测试(它不调真实 API,行为与真实模型差异巨大)。真实集成需指向真实端点。
> - Mock 的价值在"前端是否正确消费了某协议帧",而非"模拟某协议模型会说什么"。

## 7. 演进:Agent runtime(Phase 2,规划)

### 7.1 定位
Phase 1 已让前端跑通工具循环(收 `tool_calls`→执行→回传→续写,见 INTERACTION TC2)。Phase 2 的 Agent runtime 是把这套循环**上移到服务端** `llm-gateway`,对外仍讲 OpenAI/Anthropic 协议:一个 profile(baseUrl 指向 runtime)就能让外部客户端(curl/SDK/其它 App)也一行请求拿到 Agent 结果,不必在前端各自实现循环逻辑。前端对接 runtime 仍是零特殊代码。

**Phase 1 vs Phase 2 的循环区别**:
- Phase 1:循环在浏览器前端,只跑**内置 host 工具**(无沙箱需求,工具白名单受前端控制)。
- Phase 2:循环在服务端,可跑 **sandbox 工具**(`code_exec`/`shell`,需沙箱隔离)、跨会话记忆、服务端会话态。

> 因为 Phase 1 已落地循环与回传消息格式,Phase 2 不是"另起炉灶",而是把前端那套逻辑迁到服务端并增强。

### 7.2 组件(选型留待未来,标注影响)
| 组件 | 职责 | 选项(由弱到强) |
|---|---|---|
| Agent loop | 模型调用→有 tool_calls 则执行→append 结果→再调用→直到无 tool_calls→返回 | Phase 1 前端已有 ReAct/tool-calling loop 雏形;Phase 2 迁到服务端,中间步骤以 `reasoning_content`/可见 text 透传给前端(前端已有思考块渲染,天然适配) |
| Tool registry | 声明工具 schema(喂模型 `tools`)+ 分派执行 | Phase 1 已有 host 工具(http_fetch/web_search/file_io/time)。Phase 2 扩展为 **MCP Client**:从 `ModelProfile.skills` 配置连接外部 MCP Servers,拉取 `tools/list` 合并为统一 schema 喂模型,并把 `tool_calls` 路由到对应 Skill 的 `tools/call`(见 §7.5)。sandbox 工具(`code_exec`/`shell`)本身也可作为一个 MCP Skill 或内置工具接入 |
| Sandbox | 安全执行 LLM 生成代码(仅 Phase 2 服务端需要) | ①Node `vm`(轻,非真隔离)②子进程+资源限制 ③Docker per-exec ④WASM(wasmtime/wasmer)⑤远程 gVisor/Firecracker |
| Context(短期) | 控制喂给模型的窗口,超长压缩 | 滑窗 + 摘要(模型自摘要旧轮) |
| Memory(长期) | 跨会话持久记忆 | 起步 SQLite(零依赖、Windows 友好)存结构化记忆;语义检索后加嵌入+向量库 |
| Session 状态 | 谁持有历史 | Phase 1 前端持有(localStorage 全量回传),每轮请求自带完整上下文与服务端无状态。Phase 2 runtime 可引入 session_id 作优化(非必需) |

### 7.3 复用 Phase 1 的什么
- 前端协议抽象层(`core`):agent runtime 用同一客户端调真实模型,零改动。
- **前端工具循环逻辑**(Phase 1 已跑通):Phase 2 把同一套"收 tool_calls→执行→回传 tool 消息→续写"迁到服务端,回传消息格式直接复用。
- `llm-gateway` 的 `stream.mjs`(SSE 写入)+ OpenAI/Anthropic 帧封装:Mock 与 runtime 共用,届时提升为共享帧工具。
- profile 概念:agent 就是个 profile。

### 7.4 关键决策(留待未来,不阻塞 Phase 1)
沙箱技术(取决于部署目标与是否愿装 Docker)、长期记忆是否上向量检索(取决于是否需跨会话语义召回)、服务端会话态(纯优化可后加)。

### 7.5 Skills(MCP)集成架构(Phase 2)

Phase 2 Agent runtime 作为 **MCP Client**,消费 `ModelProfile.skills`(Phase 1 已埋点,见 §6.2)中配置的外部 Skills,而非硬编码工具:

- **传输方式**:`stdio`(子进程,适合本地工具,如 `@modelcontextprotocol/server-filesystem`)与 `sse`(远程端点,适合云端工具)。
- **技能发现**:runtime 启动时连接所有已启用 Skills,调 `tools/list` 取工具列表,合并为统一 schema。
- **执行路由**:Agent Loop 收到 `tool_calls` 后,按工具名前缀 `skill__{server}__{tool}` 路由到对应 Skill 的 `tools/call`,结果以 `tool_result` 回填,继续循环直到无 `tool_calls`。
- **命名空间**:统一 schema 的工具名用 `skill__{skill_name}__{tool_name}` 格式,便于路由;UI 展示解码为友好格式(§6.2 已在 Phase 1 适配渲染)。

**Phase 1 → Phase 2 平滑过渡**:
- `ModelProfile.skills` 字段 Phase 1 已存在于 schema 与 UI(§6.2 / DESIGN §1.1),仅不执行。
- Phase 2 `llm-gateway` 新增 `mcp/` 模块(见 IMPLEMENTATION §3 / §7.1)读同一 skills 配置执行。
- 前端零改动:`baseUrl` 指向 Phase 2 runtime 即体验 Skills 能力。

**Skill 配置示例**(`ModelProfile.skills[]`):
```json
{ "name": "filesystem", "transport": "stdio", "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"], "enabled": true }
```
```json
{ "name": "github", "transport": "sse", "url": "http://localhost:3000/sse", "enabled": true }
```

> **MCP 依赖与零依赖约束**:`llm-gateway` Phase 1 是零运行时依赖;Phase 2 可选 `@modelcontextprotocol/sdk`(见 DESIGN §2.2)接入 Skills。若坚持零依赖,也可手写 JSON-RPC over stdio/sse 客户端(协议简单,端点少),代价是自行维护协议细节。

## 8. 演进:CLI 与 Standalone(Phase 3,规划)

### 8.1 定位
两者都是「交付外壳」,复用同一同构内核,换 I/O 层。**不在 Phase 1 预建本身,只预留接缝**(见 §9)。

### 8.2 CLI(`@verve-gant/cli`)
- Node REPL:交互式 chat,复用 `core` 的 `parseSSEStream`/`parseAnthropicSSE` 直接跑流式。
- `mock start` 命令:import `llm-gateway` 的 `createMockServer` in-process 起服务。
- profile 管理:读写 JSON 文件(复用 `core` 的 schema,不重写)。
- 可发为 `npx @verve-gant/cli` 或全局二进制。

### 8.3 Standalone(`@verve-gant/standalone`)
- 桌面包,两条路线(**真分叉,打包时再选,不阻塞 Phase 1**):
  - **Electron**:JS 通吃,把 `ui` 直接包进去,`llm-gateway` in-process 跑。~100MB。
  - **Tauri**:Rust 后端,~10MB;`ui` 编进 webview,`llm-gateway` 作 sidecar(独立 Node 二进制)或用 Rust 重写。
- 选型取决于:安装体积敏感度、是否愿引入 Rust、Mock 是否接受 sidecar。

## 9. 同构内核与接缝预留(贯穿三阶段)

```
同构内核 @verve-gant/core(框架无关,无 DOM/React 依赖)
  · 协议层    buildRequest / parseSSE(OpenAI + Anthropic,统一事件流)
  · profile schema / defaults / validation
   ▲           ▲            ▲              ▲
   │           │            │              │
@verve-gant/ui @verve-gant/cli @verve-gant/standalone @verve-gant/llm-gateway(Agent runtime)
```

**Phase 1 就落实的接缝(代价极低)**:
- 协议层同构:只用 isomorphic API(§6.1)。
- Mock 可程序化启动:`createMockServer` 导出(§6.3)。
- ModelProfile schema 与存储分离:`core` 管 schema,`ui` 实现存储适配层(FSA 目录 / localStorage 回退,同一接口),`cli` 将管 JSON 文件层。
- 前端工具循环:`tool_calls` 执行/回传/续写逻辑写在前端 `ChatContext`,Phase 2 上移服务端时直接搬走。

**明确不在 Phase 1 预建(避免过度工程)**:
- 不建 `cli`/`standalone` 的实际代码,只留包目录占位 + 文档。
- 不提前抽共享帧工具到更细粒度——等 Agent runtime 落地时按实际共性再提取。
- 不定 Electron vs Tauri(真分叉,Phase 3 再选)。

## 10. 技术选型总览

| 类别 | 选择 | 说明 |
|---|---|---|
| 单仓结构 | pnpm workspace | 多包共享内核,改一处即时生效 |
| 前端框架 | React 18.3 | 稳定,避开 React 19 对 react-markdown 的 children 影响 |
| 构建 | Vite 5.4 | 稳定 |
| 样式 | Tailwind CSS 3.4 | v3 配置成熟 |
| Markdown | react-markdown 9 + remark-gfm/rehype-highlight/rehype-katex | |
| 协议层运行时 | 仅 isomorphic Web API | Node18+/浏览器通用 |
| Mock/Agent 服务 | Node 内置模块(零运行时依赖) | 纯 `http`/`crypto`/`stream` |
| 前端持久化 | File System Access API(主)+ localStorage(回退) | 主路径:授权目录落 JSON,资源管理器可见;回退:浏览器存储(见 DESIGN §5) |
| 进程编排 | concurrently(devDep) | `pnpm dev` 一条命令同起 ui + mock |
| 未来:桌面 | Electron 或 Tauri(Phase 3 选) | |

## 11. 文档索引

| 文档 | 内容 |
|---|---|
| `ARCHITECTURE_CN.md`(本文) | 总纲:理念、结构、组件、演进路线、接缝 |
| `DESIGN_CN.md` | 设计:关键数据结构、技术选型理由、组件接口契约 |
| `IMPLEMENTATION_CN.md` | 实现:模块划分、关键算法、分期与顺序、验收 |
| `INTERACTION_CN.md` | 前端交互:布局、对话管理、消息收发、流式并发、工具调用、设置等 |
| `DEPLOYMENT_CN.md` | 部署与使用:环境、安装、开发/生产部署、Mock 启动、外部客户端、用户流程 |
| `MOCK_USAGE_CN.md` | Mock 服务快速使用指南:启动、配置(env+mock-config.json)、curl/Python、环境变量、种子 |
| `TEST_CN.md` | 功能测试用例:覆盖交互/存储/Mock 等全功能的回归测试 |
