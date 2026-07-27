# Verve Gant — Mock 服务使用指南

> Mock 是内置的假模型服务,随机生成正文/工具调用/思考过程,**不调任何真实大模型**。
> 用于前端渲染回归、流式管线演练、工具卡片/思考块视觉调试,**不可作为模型效果验证依据**(见下方声明)。

## 快速启动

```bash
cd D:\Projects\verve-gant

# 1. 装依赖(首次)
pnpm install --ignore-scripts

# 2. 一键起 Mock + 前端
pnpm dev
```

或在**两个终端**分开起:

```bash
# 终端 1 — Mock 服务
node packages/llm-gateway/src/index.mjs

# 终端 2 — 前端
cd packages/ui && npx vite --host 0.0.0.0
```

Mock 默认监听 `http://localhost:8787`,前端在 `http://localhost:5175`。

## 前端配置

1. 打开 `http://localhost:5175` → 首次自动弹设置。
2. 点 **「Mock 预设」** 按钮 → 一键填入:
   - 协议: `OpenAI`
   - 模型名: `mock-gpt`
   - Base URL: `http://localhost:8787/v1`
   - Max Tokens: `512`
3. 点 **「测试连接」** → 绿 ✓ → **「保存」**。
4. 开始聊天。Mock 随机生成中文正文,偶发工具调用与思考块。

## 协议

Mock 同时暴露 **OpenAI** 和 **Anthropic** 双协议端点:

| 端点 | 协议 | 路径 |
|------|------|------|
| OpenAI 流式 | `POST /v1/chat/completions` | 标准 SSE(`data: {...}\n\n`) |
| Anthropic 流式 | `POST /v1/messages` | Anthropic 事件序列(`event:message_start`/`content_block_*`/`message_stop`) |
| 模型列表 | `GET /v1/models` | OpenAI 风格 |
| Mock 配置查询 | `GET /v1/mock-config` | 返回当前生效配置(及哪些字段被环境变量覆盖) |
| Mock 配置写入 | `POST /v1/mock-config` | 写入 `mock-config.json`,下次启动生效 |

前端配置时若选 **Anthropic** 协议,Mock 同样支持(返回 Anthropic 格式的 SSE 事件)。

## curl 命令行测试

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

# 查看当前生效配置
curl http://localhost:8787/v1/mock-config

# 写入配置(下次启动生效)
curl -X POST http://localhost:8787/v1/mock-config \
  -H 'Content-Type: application/json' \
  -d '{"ttft":"500-1000","toolProb":0.6}'
```

## Python SDK 接入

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

## 配置环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `MOCK_PORT` | 8787 | 端口 |
| `MOCK_TTFT_MS` | `200-800` | 首 token 延迟区间(ms) |
| `MOCK_TOKEN_MS` | `20-60` | 每 token 间隔(ms) |
| `MOCK_TOOL_PROB` | 0.3 | 触发工具调用概率 |
| `MOCK_THINK_PROB` | 0.2 | 触发思考概率(无显式思考标志时) |
| `MOCK_MAX_TOKENS` | 512 | 单次回复上限 |
| `MOCK_SEED` | 随机 | 固定则输出可复现 |

```bash
MOCK_PORT=9000 MOCK_TOOL_PROB=0.8 MOCK_SEED=42 node packages/llm-gateway/src/index.mjs
```

> **配置优先级**:环境变量 > `packages/llm-gateway/mock-config.json` 文件 > 硬编码默认。
> 除了环境变量,也可在前端「设置 → Mock 服务配置」抽屉里编辑并保存——保存时写入 `mock-config.json`(**重启 Mock 后生效**),或直接 `POST /v1/mock-config`。`GET /v1/mock-config` 可查当前生效值。详见 DEPLOYMENT §5。

## 种子与可复现性

固定 `MOCK_SEED` 后,以下决策全部确定(用 mulberry32 PRNG):

- 模板选择和组合顺序
- 占位符替换词选择
- Markdown 元素类型(文本/代码/表格/mermaid 等)
- 工具是否触发(`toolProb`)以及调用次数(1–3)
- 工具参数填充值(字符串/数字/布尔)
- 思考是否触发(无显式标志时)
- 延迟抖动(微小偏移)
- 正文长度截断点

> 同一 `MOCK_SEED` + 同一请求体 → **多次请求输出完全一致**。
>
> 种子是**全局**影响 PRNG 的,与请求体内容无关:即固定 `MOCK_SEED=42` 后,两次发**完全相同**的请求体(同 model、同 messages、同 stream)→ 输出逐字节一致;若两次请求体**仅 model 名不同**(如 `mock-gpt` vs `mock-claude`),因请求体不同、PRNG 消费序列不同,输出**不保证**一致。判定可复现是「同种子 + 同请求体」同时成立,而非只看种子。

## 工具调用行为

- **有 tools schema 时**:按 JSON Schema type 填充随机参数(string/number/boolean/array/object/enum)。
- **无 tools 时**:使用内置工具(`get_weather`/`search_web`/`run_calc`)。
- **前端行为**(Phase 1):前端收到 `tool_calls` 后,会模拟执行内置 host 工具(`http_fetch`/`web_search`/`time`/`file_io`),回传结果并续写——**完整展示"执行→回传→续写"管线**。
- **Phase 1 边界**:`skill__` 前缀的 MCP Skill 工具不在前端执行,显示"Phase 2 服务端执行"。

## 思考行为

- 请求显式要求思考(如 `enable_thinking: true` / Anthropic `thinking` 参数):**强制触发思考**,忽略 `MOCK_THINK_PROB`。
- 无显式标志:按 `MOCK_THINK_PROB` 概率决定。

## 效果验证声明(重要)

> Mock 不调任何真实模型,正文/工具参数/思考均为随机生成,**不反映真实模型的推理质量与协议行为细节**。Mock 产出**仅用于前端渲染回归、流式管线、工具卡片/思考块视觉的演练,不可作为模型效果/回答质量/工具选择准确性的验证依据**;真实集成须指向真实端点。
>
> 详细说明见 `docs/ARCHITECTURE_CN.md §6.3 / docs/IMPLEMENTATION_CN.md §3`。
