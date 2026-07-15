# Local Chat UI — 设计方案

## 1. 项目概述

构建一个类似 DeepSeek Chat 的前端界面，采用科技感黑色主题，通过 OpenAI-compatible API 连接本地部署的模型。纯前端 SPA，无后端服务器，浏览器直连本地模型 API。

## 2. 技术选型（稳定优先）

本项目曾使用 React 19 + Vite 8 + Tailwind v4 + TypeScript 6 等前沿版本，但在实测中踩到致命坑：**React 19 改变了 `children` prop 的传递方式，导致 `react-markdown` 渲染的内容整段消失**（流式时可见、流结束后空白）。因此重新选型，回归稳定版本。

### 2.1 选型原则

1. **稳定优先于前沿**：选择经过广泛生产验证的版本，避免 0.x / 刚发布的 major
2. **生态兼容**：核心依赖必须互相兼容，特别是 React 生态
3. **避免 React 19**：React 19 的 children 行为变更影响大量库，待生态完全跟进后再考虑
4. **Tailwind v3 而非 v4**：v4 改用 CSS 配置 + PostCSS 插件方式，生态尚不成熟，v3 配置成熟稳定

### 2.2 最终选型

| 类别 | 选择 | 版本 | 说明 |
|------|------|------|------|
| 框架 | React | 18.x | 稳定成熟，生态完整兼容，避开 React 19 的 children 变更 |
| 语言 | TypeScript | 5.x | 稳定 LTS |
| 构建 | Vite | 5.x | 稳定，不追 8.x |
| 样式 | Tailwind CSS | 3.x | v3 配置成熟，不用 v4 的 CSS-based 配置 |
| 包管理 | pnpm | ≥8 | 快、省空间、严格依赖 |
| Markdown | react-markdown | 9.x | React 18 下稳定，配 remark-gfm/rehype-highlight/rehype-katex |
| 代码高亮 | highlight.js（via rehype-highlight） | 11.x | 通过 rehype 插件集成 |
| 图表 | mermaid | 11.x | 流程图/序列图等 |
| 图标 | lucide-react | 0.400+ | 统一图标风格 |
| 数学公式 | katex + rehype-katex | 0.16 / 7.x | LaTeX 渲染 |
| 数据持久化 | localStorage（JSON） | — | 无需后端 |

> **注**：具体补丁版本详见 `package.json`。

### 2.3 关键决策：为何回归 react-markdown

实测中曾因 react-markdown + React 19 的问题改用 `marked + DOMPurify`。但回到 React 18 后，react-markdown 恢复稳定，且具备以下优势：
- 组件化渲染，天然支持自定义 `code`/`pre` 组件
- 类型安全，TS 体验好
- 无需 `dangerouslySetInnerHTML`，更安全

因此最终方案：**React 18 + react-markdown 9.x**，放弃 marked 方案。

## 3. 项目目录结构

```
src/
├── main.tsx                         # 入口
├── App.tsx                          # 根布局
├── types/
│   └── index.ts                     # 类型定义 + 默认值
├── contexts/
│   ├── SettingsContext.tsx           # 模型配置管理
│   ├── ConversationContext.tsx       # 对话列表管理
│   └── ChatContext.tsx               # 流式状态管理（按对话隔离）
├── hooks/
│   ├── useAutoScroll.ts             # 自动滚动（按对话记忆 isAtBottom）
│   ├── useFileUpload.ts             # 文件上传与 base64
│   └── useStreamingState.ts         # 多对话并发流式状态
├── components/
│   ├── Sidebar/
│   │   ├── Sidebar.tsx
│   │   ├── ConversationList.tsx
│   │   ├── ConversationItem.tsx
│   │   ├── NewChatButton.tsx
│   │   └── SettingsButton.tsx
│   ├── Chat/
│   │   ├── ChatArea.tsx
│   │   ├── MessageList.tsx
│   │   ├── MessageItem.tsx
│   │   ├── ThinkingBlock.tsx
│   │   ├── InputArea.tsx
│   │   ├── FilePreview.tsx
│   │   ├── ToggleSwitch.tsx
│   │   ├── StopButton.tsx
│   │   ├── CodeBlock.tsx
│   │   ├── MermaidBlock.tsx
│   │   ├── LoadingProgress.tsx      # 等待进度条
│   │   └── ScrollToBottom.tsx       # 回到底部按钮
│   ├── SettingsModal.tsx
│   ├── ConfirmDialog.tsx            # 通用确认弹窗
│   └── DebugDrawer.tsx              # 调试抽屉
├── utils/
│   ├── api.ts                       # OpenAI-compatible 客户端
│   ├── storage.ts                   # localStorage 工具
│   ├── fileUtils.ts                 # 文件转 base64
│   └── mermaidInit.ts               # Mermaid 暗色主题
├── services/
│   ├── searchService.ts             # 搜索服务抽象（预留）
│   ├── exportService.ts             # 导出服务（预留）
│   └── modelRegistry.ts            # 多模型注册（预留）
└── styles/
    └── index.css                    # 主题 + Tailwind
```

## 4. UI 布局

详见 `UX_CN.md` 第 1 章。三栏式：侧边栏 / 聊天主区域 / 调试抽屉（底部可收起）。

## 5. 暗色科技感主题

### 5.1 色彩体系

| 用途 | 色值 |
|------|------|
| 主背景 | `#0a0a14` |
| 二级背景 | `#12121e` |
| 三级背景 | `#1a1a2e` |
| 主强调色（青） | `#00d4ff` |
| 二级强调色（紫） | `#7c3aed` |
| 主文字 | `#e8e8f0` |
| 二级文字 | `#8888aa` |
| 边框 | `#2a2a3e` |
| 错误 | `#ef4444` |
| 成功 | `#22c55e` |

### 5.2 视觉效果
- 网格背景、霓虹辉光、毛玻璃、消息滑入动画

## 6. 数据模型

详见 `IMPL_CN.md` 第 1 章。核心：`ModelProfile`（多套配置，含采样参数 + modelFamily）、`Conversation`（含 pinned）、`Message`、按对话隔离的 `StreamState`。

### 6.1 ModelProfile 字段（含采样参数）

`ModelProfile` 包含所有请求体所需字段，避免 `buildRequestBody` 从 Settings 散落读取：

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `id` | string | — | 配置 ID |
| `name` | string | — | 显示名 |
| `modelName` | string | — | API 模型名 |
| `baseUrl` | string | — | API 地址 |
| `apiKey` | string | — | 可选 |
| `maxTokens` | number | 4096 | 思考模式可达 81920 |
| `temperature` | number | 0.7 | 思考模式推荐 1.0 |
| `topP` | number | 0.8 | 思考模式推荐 0.95 |
| `topK` | number | 20 | Qwen3.5 推荐 |
| `presencePenalty` | number | 1.5 | Qwen3.5 推荐 |
| `videoFps` | number | 2 | 视频采样帧率（vLLM） |
| `modelFamily` | `'deepseek'\|'qwen3.5'\|'openai'\|'custom'` | `'custom'` | **显式模型族判定**，替代脆弱的字符串匹配 |
| `supportsVision` | boolean | true | 是否支持图片/视频输入 |
| `supportsVideo` | boolean | false | 是否支持 video_url 类型（仅 Qwen 系） |

> **关键修正**：`modelFamily` 显式声明，替代 `modelName.includes('deepseek')` 的脆弱判定。用户在设置时选择模型族，决定参数位置（顶层 vs extra_body）和思考参数名。

### 6.2 Settings 镜像字段

Settings 保留 activeProfile 的镜像（modelName/baseUrl/apiKey/maxTokens/temperature/topP/topK/presencePenalty/videoFps/modelFamily/supportsVision/supportsVideo），由 SettingsContext 在切换/更新时同步，供 api.ts 直接读。

### 6.3 Conversation 字段（含 pinned）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | 对话 ID |
| `title` | string | 标题 |
| `createdAt`/`updatedAt` | number | 时间戳 |
| `messageCount` | number | 消息数 |
| `modelUsed` | string | 使用的模型名 |
| `pinned` | boolean | 是否置顶（DM6） |
| `pinnedAt` | number | 置顶时间（排序用） |

## 7. 预留接口

| 方向 | 接口 | 说明 |
|------|------|------|
| 本地搜索 | `SearchProvider` | 抽象层，可插拔 SearXNG |
| 多模型 | `ModelProfile[]` | 已实现多套配置 |
| 导出 | `ExportOptions` | Markdown/JSON |
| 主题 | `theme` 字段 | 预留扩展 |
| 国际化 | `language` 字段 | 预留 |
