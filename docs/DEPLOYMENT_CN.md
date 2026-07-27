# Verve Gant — 部署与使用

> 本文档涵盖环境要求、安装、开发/生产部署、Mock 服务启动、外部客户端接入,以及终端用户的典型使用流程。架构见 `ARCHITECTURE_CN.md`,数据结构与接口见 `DESIGN_CN.md`,实现见 `IMPLEMENTATION_CN.md`,交互见 `INTERACTION_CN.md`。
>
> 本文档按 **Phase 1**(Mock + 协议层 + 前端 SPA)的实际形态写;Phase 2(Agent runtime)与 Phase 3(CLI/Standalone)的部署在文末单列规划。

## 1. 环境要求

| 项目 | 要求 | 说明 |
|------|------|------|
| Node.js | ≥ 18.0.0(推荐 20.x LTS) | 协议层用 isomorphic Web API(`fetch`/`ReadableStream`),Node18+ 全局可用 |
| pnpm | ≥ 8.0.0 | 包管理器,monorepo workspace |
| 操作系统 | Windows / macOS / Linux | 项目在 Windows 11 开发与验证 |
| 浏览器(用前端时) | Chrome ≥ 86, Edge ≥ 86, Firefox ≥ 90 | ES2020 + ReadableStream;**本地文件存储(File System Access API)需 Chrome/Edge ≥86**,Firefox/Safari 回退 localStorage(见 §8.1) |
| 真实大模型(可选) | OpenAI 或 Anthropic 兼容端点 | vLLM / Ollama(OpenAI 模式)/ LM Studio / DeepSeek / OpenAI / Anthropic 等 |

> 不强求真实大模型。无模型时用内置 Mock 服务即可完整体验。

## 2. 安装

### 2.1 安装 pnpm
```bash
# 已有 Node.js 时
npm install -g pnpm
# 或独立安装(无需 Node)
# Windows(PowerShell): iwr https://get.pnpm.io/install.ps1 -useb | iex
# macOS/Linux: curl -fsSL https://get.pnpm.io/install.sh | sh
pnpm -v   # 验证
```

### 2.2 获取代码并装依赖
```bash
git clone <repo-url> verve-gant
cd verve-gant
pnpm install            # monorepo:一次装好所有子包依赖
```

`pnpm install` 会按 `pnpm-workspace.yaml` 把 `packages/*` 的依赖一并安装,内核改动即时反映到各子包。

## 3. 开发部署

### 3.1 一条命令起前端 + Mock
```bash
pnpm dev
```
等价于:
```bash
concurrently -k "pnpm --filter @verve-gant/ui dev" "node packages/llm-gateway/src/index.mjs"
```
- 前端 UI:Vite dev server,`http://localhost:5175`(host 0.0.0.0,自动开浏览器)。
- Mock 服务:`http://localhost:8787`(双协议端点)。

**首次运行前**,需装一次依赖:
```bash
pnpm install --ignore-scripts
```
(跳过 esbuild 构建脚本校验,见下方注意)

两者同时起来后,打开浏览器在设置里点「Mock 预设」按钮(`protocol: openai, baseUrl: http://localhost:8787/v1, modelName: mock-gpt`)一键填入,保存即可零配置体验。

> **pnpm 11 的 esbuild 构建脚本**:pnpm 11 需要显式批准 esbuild 的 postinstall 脚本。`--ignore-scripts` 跳过此检查(esbuild 不跑该脚本仍可正常使用)。如需恢复构建脚本,执行 `pnpm approve-builds` 交互式批准后重装。

> **端口占用检测**:Mock 默认占 `8787`、Vite 占 `5175`。若本地其它服务占用 `8787`,Mock 启动报 `EADDRINUSE` 失败。改用环境变量 `MOCK_PORT=9000 pnpm dev`(或单独 `pnpm mock`)换端口;前端 Mock 预设的 `baseUrl` 也需相应改成 `http://localhost:9000/v1`。Vite 端口被占同理可改,详见 §8.2「修改前端端口」。

### 3.2 只起 Mock(给外部客户端用)
```bash
pnpm mock
# = node packages/llm-gateway/src/index.mjs
```
可带环境变量:
```bash
MOCK_PORT=9000 MOCK_TOOL_PROB=0.5 pnpm mock
```
也可直接 `node` 启动(无 pnpm 层级,更快):
```bash
node packages/llm-gateway/src/index.mjs
```

### 3.3 只起前端(连真实模型时)
```bash
pnpm --filter @verve-gant/ui dev
```
前端 profile 指向真实模型 baseUrl 即可,无需本地 Mock。

## 4. 生产部署

### 4.1 构建前端静态资源
```bash
pnpm build
# = pnpm -r build;产物在 packages/ui/dist/
```
产物是纯静态文件,可由任意静态服务器托管:
```bash
pnpm --filter @verve-gant/ui preview      # Vite 本地预览(端口 4173)
# 或用 nginx 托管 packages/ui/dist/
```

### 4.2 Mock 服务常驻
Mock 是独立 Node 进程,生产环境用进程管理器常驻:
```bash
# PM2 示例
pm2 start packages/llm-gateway/src/index.mjs --name verve-gant-mock --env MOCK_PORT=8787
pm2 save && pm2 startup
```
或直接 `node packages/llm-gateway/src/index.mjs &` 起后台进程。零运行时依赖,部署体积小。

### 4.3 反向代理(可选)
若前端与 Mock 同域部署,用 nginx 把 `/v1` 反代到 Mock(8787),前端 profile 的 baseUrl 填 `/v1` 即可同源调用,规避 CORS:
```nginx
location /v1 { proxy_pass http://127.0.0.1:8787; }
```
(不反代也行:Mock 已开宽松 CORS,前端直连 `http://host:8787/v1` 即可。)

## 5. Mock 服务配置(环境变量 + 配置文件)

> Mock 是**流式输出**的假模型服务。配置优先级:**环境变量 > `packages/llm-gateway/mock-config.json` 文件 > 硬编码默认值**。
> 三种改法:
> - **环境变量**(优先级最高,临时):`MOCK_TTFT_MS=500 pnpm mock`,重启进程即生效。
> - **配置文件**(持久,推荐):在前端「设置 → Mock 服务配置」抽屉编辑并保存——保存时通过 `POST /v1/mock-config` 写入 `packages/llm-gateway/mock-config.json`,**重启 Mock 进程后生效**。抽屉里显示「Mock 进程当前生效配置」可确认实测值。该文件已 gitignore。
> - **GET `/v1/mock-config`**:查看当前生效配置 + 哪些字段被环境变量覆盖。
>
> 注意:若某字段用环境变量启动,改文件该字段**不生效**(env 优先)。

| 变量 | 默认 | 说明 |
|---|---|---|
| `MOCK_PORT` | 8787 | 端口(避开 vite 5175、常见本地模型 8000) |
| `MOCK_TTFT_MS` | `200-800` | 首 token 延迟区间 TTFT(可给固定值) |
| `MOCK_TOKEN_MS` | `20-60` | 每 token 输出间隔 TPT(模拟流式速度) |
| `MOCK_TOOL_PROB` | 0.3 | 触发工具调用概率 |
| `MOCK_THINK_PROB` | 0.2 | 触发思考概率(无显式标志时) |
| `MOCK_MAX_TOKENS` | 512 | 单次回复上限 |
| `MOCK_SEED` | 随机 | 种子,固定则输出可复现(同 seed + 同 body → 同输出) |

Mock 鉴权一律忽略(任意 `Authorization`/`x-api-key` 放行),便于带 key 的真实配置也能调通演示。

> **Mock 效果验证声明(重要,见 ARCHITECTURE §6.3 / IMPLEMENTATION §3)**:Mock 是"假模型"——不调任何真实模型,正文/工具参数/思考均为随机生成,**不反映真实模型推理质量与协议行为细节**。Mock 产出**仅用于前端渲染回归、流式管线、工具卡片/思考块视觉的演练,不可作为模型效果/回答质量/工具选择准确性的验证依据,可能不准确**;真实集成须指向真实端点(场景 A)。Mock 不能用于 Anthropic/OpenAI 真实 API 的集成测试(不调真实 API,行为差异巨大)。

> **`MOCK_THINK_PROB` 与前端思考开关的关系**:请求**显式要求思考**时(OpenAI 侧 DeepSeek `enable_thinking: true`、Anthropic 侧 `thinking` 参数),Mock **强制触发思考,忽略 `MOCK_THINK_PROB`**;请求**无显式思考标志**时,按 `MOCK_THINK_PROB` 概率决定是否触发。

## 6. 外部客户端接入 Mock

Mock 对外暴露 OpenAI 与 Anthropic 双协议端点,任何兼容客户端可直连。

### 6.1 curl
```bash
# OpenAI 流式
curl -N http://localhost:8787/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"mock-gpt","messages":[{"role":"user","content":"hi"}],"stream":true}'

# Anthropic 流式
curl -N http://localhost:8787/v1/messages \
  -H 'Content-Type: application/json' -H 'anthropic-version: 2023-06-01' \
  -d '{"model":"mock-claude","max_tokens":512,"messages":[{"role":"user","content":"hi"}],"stream":true}'

# 模型列表
curl http://localhost:8787/v1/models

# 查看 Mock 当前生效配置(及哪些字段被环境变量覆盖)
curl http://localhost:8787/v1/mock-config

# 写入配置文件(下次启动生效)
curl -X POST http://localhost:8787/v1/mock-config \
  -H 'Content-Type: application/json' \
  -d '{"ttft":"500-1000","toolProb":0.6,"models":["mock-gpt"]}'
```

> **`anthropic-version` 说明**:Mock 的 Anthropic 事件序列是**固定生成**的,服务端**不校验**调用方传的 `anthropic-version` 头——传任意值都得到 `2023-06-01` 形态的事件序列;当前 Mock **仅产出 `2023-06-01` 版本形态的响应**(实质等于只支持该版本),前端固定发送 `anthropic-version: 2023-06-01`。Anthropic 若未来推新版本需届时在 `anthropic.mjs` 同步帧格式(见 IMPLEMENTATION §3.4)。

### 6.2 Python SDK
```python
# OpenAI SDK
from openai import OpenAI
client = OpenAI(base_url="http://localhost:8787/v1", api_key="any")
stream = client.chat.completions.create(
    model="mock-gpt", messages=[{"role":"user","content":"hi"}], stream=True)

# Anthropic SDK
import anthropic
client = anthropic.Anthropic(base_url="http://localhost:8787", api_key="any")
with client.messages.stream(model="mock-claude", max_tokens=512,
    messages=[{"role":"user","content":"hi"}]) as s:
    for text in s.text_stream: print(text, end="")
```

### 6.3 浏览器/其它 App
直连 `http://<host>:8787/v1`,Mock 已开 `Access-Control-Allow-Origin: *`,前端跨域可调。也可用 §4.3 反代同域。

## 7. 用户使用流程

### 场景 A:有真实大模型
1. `pnpm dev` 起前端(或只起 `pnpm --filter @verve-gant/ui dev`)。
2. 打开 `http://localhost:5175`,首次自动弹设置。
3. 新增 profile:填 name / 选 protocol(OpenAI 或 Anthropic)/ modelName / baseUrl(如 `http://localhost:8000/v1` 或厂商地址)/ apiKey。
4. 点「测试连接」→ 绿✓ 即通。
5. 设为当前 → 直接聊天。流式、思考、(若模型支持)工具调用卡片均正常。
6. (可选)想看本地对话文件:设置→「选择数据目录」授权一个本地目录(CF5),对话以 JSON 文件落盘,资源管理器可见;Chrome/Edge 支持,其它浏览器用导出/导入。

### 场景 B:无真实大模型,用 Mock
1. `pnpm dev`(同时起前端 + Mock)。
2. 打开设置,新增配置时选内置「Mock(本地模拟)」预设(`baseUrl: http://localhost:8787/v1`,protocol: openai,modelName: mock-gpt),一键填入。
3. 测试连接 → 通。设为当前。
4. 聊天:Mock 随机生成正文,偶发工具调用——**Phase 1 前端会执行内置 host 工具、回传结果并续写**(见 INTERACTION TC2)。Mock 工具参数随机,续写仅验证前端循环管线,不作为模型效果依据(见 §5 声明)。偶发思考块。用于 UI 渲染与循环回归。

### 场景 C:纯用 Mock 服务(不经前端)
按 §6 用 curl/SDK 调 `:8787`,把 Mock 当成"假大模型"接入你自己的应用做联调,无需起前端。

## 8. 运维与排错

| 现象 | 排查 |
|---|---|
| 前端连不上模型 | 设置里测连接;查 baseUrl/protocol/apiKey;浏览器控制台看 fetch 报错;CORS 是否被拦(用 §4.3 反代规避) |
| Mock 起不来 | 端口被占?改 `MOCK_PORT`;Node 版本 ≥18? |
| 流式不更新 | 模型是否真支持 `stream:true`;Anthropic 是否带 `anthropic-version` 头 |
| localStorage 满(回退路径) | 删旧对话;或设→「选择数据目录」迁文件存储;前端有存储满提示(交互 RC4) |
| 看不到本地对话文件 | 用 Chrome/Edge;设置→「选择数据目录」授权目录(交互 CF5);授权后在资源管理器看 `<目录>/conversations/` |
| 目录存储失效/对话没了 | 目录被删/换盘?设→重新选目录或「断开」切回 localStorage;已加载对话在内存未丢(交互 RC5 降级) |
| 工具调用卡片不出现 | 模型/Mock 是否吐 tool_calls;前端是否已消费 `tool_call` 事件(见 IMPLEMENTATION §4.2) |

### 8.1 前端数据存储位置与可配置性
- **存储位置(两路径,自动按浏览器能力选)**:
  - **主路径 — 本地目录(推荐,Chrome/Edge ≥86)**:用户在设置里点「选择数据目录」授权一个本地目录,对话历史以 JSON 文件落盘,**资源管理器可直接看到、编辑器可打开、复制目录即备份、网盘同步目录即多设备同步**。目录布局:
    ```
    <授权目录>/            如 D:\VerveGant-data\
    ├── settings.json          # 设置(多 profile/激活 id/镜像/全局开关)
    ├── conversations.json     # 对话列表(轻量元数据)
    ├── ttft.json              # TTFT 历史移动平均
    └── conversations/
        ├── <对话id>.json      # 单对话消息体(含工具结果)
        └── ...
    ```
    无服务端数据库,数据不离开设备;刷新不丢失;handle 存 IndexedDB 自动重连(彻底关浏览器后下次需再点一次确认,浏览器安全策略)。
  - **回退路径 — localStorage(Firefox/Safari 或禁用 FSA)**:数据存浏览器内,资源管理器看不到。key:`local_verve_settings`/`local_verve_conversations`/`local_verve_messages_{id}`/`local_verve_ttft`(前缀固定)。可见性用「导出/导入全部数据」按钮补偿(CF4)。
- **可配置性**:目录路径可授权后更换(设置内「选择数据目录」/「断开」);可手动编辑 JSON 文件(注意流式写入时避免冲突);localStorage key 前缀固定。
- **迁移**:首次授权空目录 → 从 localStorage 一次性迁到文件,localStorage 留备份(不自动清);文件↔localStorage 可互转。
- **预警/上限(仅回退路径)**:单 key 达 **4MB 预警**(toast 提示清理或迁文件存储);触顶 `QuotaExceededError`(浏览器实际上限 5–10MB,见 INTERACTION RC4)。**主路径无配额预警**,磁盘满时捕获写入错误提示。
- **清除**:清除所有对话(RC2,主路径删目录内文件 + localStorage);或文件存储下手动删目录内文件;或开发者工具删 `local_verve_*` key(回退)。
- **降级**:主路径目录失效(删盘)→ toast 提示并临时切回 localStorage,已加载对话不丢。
- CLI/Standalone(Phase 3)改用 JSON 文件层,可直读 ui 写的目录。

### 8.2 修改前端端口

前端默认端口 **5175**(定义在 `packages/ui/vite.config.ts` 的 `server.port`)。若该端口被本地其它服务占用,有以下三种改法,任选其一:

1. **命令行参数(临时,单次启动)**:给 `pnpm dev` 透传 Vite 的 `--port`。
   ```bash
   pnpm --filter @verve-gant/ui dev -- --port 5180
   # 或根目录起前端 + Mock 时只改前端:在 packages/ui/package.json 的 dev 脚本里临时加 --port
   ```
2. **环境变量(临时,免改文件)**:Vite 支持 `PORT` 环境变量(优先级低于 `server.port` 配置,需配合 `--port` 或在 config 里读 env)。推荐用 `vite --port` 或下方第 3 种。
   ```bash
   # Vite 也识别 server.port 被占时自动递增,但显式指定更稳:
   PORT=5180 pnpm --filter @verve-gant/ui dev
   ```
3. **改配置文件(持久)**:编辑 `packages/ui/vite.config.ts`,把 `server.port`(及 `preview.port`)改成目标端口。一劳永逸,`pnpm dev` / `pnpm build` / `pnpm preview` 全部生效。
   ```ts
   // packages/ui/vite.config.ts
   server: { port: 5180, host: '0.0.0.0', open: true },
   preview: { port: 4180 },
   ```

> 改端口后:浏览器访问地址相应换成 `http://localhost:<新端口>`;Mock 端口 `8787` 与此无关,无需同步改。若你把 Mock 的 `baseUrl` 写死在 profile 里也无需动——Mock 监听 8787,前端只是访问者。

## 9. Phase 2 部署规划(Agent runtime,未实现)

Agent runtime 与 Mock 同在 `@verve-gant/llm-gateway` 包,复用同一进程模型部署:
```bash
# 规划形态(未实现)
VERVE_MODE=agent node packages/llm-gateway/src/index.mjs
```
- 仍暴露 OpenAI/Anthropic 端点,但**把 Phase 1 前端已跑通的工具循环上移到服务端**(让外部客户端也能一行请求拿到 Agent 结果),并补沙箱/记忆/会话态。
- 前端把它当普通 profile 接入(baseUrl 指向 runtime)。
- 额外依赖取决于 Phase 2 选型:沙箱(可能需 Docker)、向量记忆(可能需嵌入模型/向量库)。届时在本文档补充。

### 9.1 Phase 2 Skills(MCP)依赖
- Agent runtime 启动时按 `ModelProfile.skills` 配置启动 MCP Server 子进程(stdio)或建立 SSE 连接(Phase 1 配置已埋点,见 §8.1 / ARCHITECTURE §7.5)。
- **stdio 方式**依赖 PATH 中包含 `npx`(或对应启动命令)或已预装 MCP Server 二进制;Docker 部署时需确保子进程的资源隔离与生命周期管理(Skill 崩溃不影响 Agent 主进程)。
- **SSE 方式**连接远程 Skills 需配置 `url` 且网络可达。
- 依赖可引 `@modelcontextprotocol/sdk`,或手写 JSON-RPC over stdio/sse 以保持零运行时依赖(见 DESIGN §2.2 / IMPLEMENTATION §7.4)。届时在本文档补充具体安装与配置。

## 10. Phase 3 部署规划(CLI / Standalone,未实现)

### CLI(`@verve-gant/cli`)
```bash
npx @verve-gant/cli repl            # 交互式聊天(复用 core 协议层)
npx @verve-gant/cli mock start      # in-process 起 Mock
```
可全局安装作日常命令行工具,profile 存 JSON 文件。

### Standalone(`@verve-gant/standalone`)
- **Electron**:`ui` 包进 BrowserWindow,Main 进程 in-process 跑 Mock/Agent。安装包 ~100MB,无需用户另装 Node。
- **Tauri**:`ui` 编进 webview,Mock/Agent 作 sidecar(独立 Node 二进制)或 Rust 重写。~10MB。
- 选型取决于安装体积敏感度与是否接受 Rust 介入,Phase 3 定。届时在本文档补充打包步骤。

## 11. 目录与产物速查

| 路径 | 内容 |
|---|---|
| `packages/ui/dist/` | 前端生产静态产物(`pnpm build` 后) |
| `packages/llm-gateway/src/index.mjs` | Mock/Agent 服务入口 |
| `packages/llm-gateway/src/mcp/` | Skills(MCP)集成模块(**Phase 2**;client/registry/executor/discovery,见 IMPLEMENTATION §3/§7.4) |
| `packages/core/` | 同构内核(协议层 + profile schema,被各包复用) |
| `packages/core/src/skills.ts` | `SkillConfig` 类型与默认值(**Phase 1** 埋点;Phase 2 执行时被 mcp/ 模块消费) |
| `docs/` | 七份文档(架构/设计/实现/交互/部署/Mock 使用指南/交互测试用例) |
| `docs/MOCK_USAGE_CN.md` | Mock 服务快速使用指南:启动、配置、curl/Python 接入、环境变量、种子 |
| `docs/TEST_CN.md` | 功能测试用例:覆盖交互/存储/Mock 等全功能的回归测试 |
