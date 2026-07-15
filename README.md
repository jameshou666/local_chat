# Local Chat UI

一个纯前端的本地 AI 聊天界面，采用科技感黑色主题，通过 OpenAI-compatible API 连接本地部署的模型（如 vLLM、Ollama、LM Studio 等）。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![React](https://img.shields.io/badge/React-18.x-61dafb.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6.svg)
![Vite](https://img.shields.io/badge/Vite-5.x-646cff.svg)

## ✨ 特性

- 🖤 **科技感黑色主题**：深邃暗蓝黑背景 + 霓虹辉光 + 毛玻璃效果
- 🚀 **流式输出**：实时 token 逐字显示，支持深度思考模式
- 🔀 **并发对话**：多个对话同时生成，互不阻塞
- 📎 **多模态支持**：图片/视频上传（Qwen 系列模型）
- 🧠 **深度思考**：支持 DeepSeek/Qwen3.5 的思考模式，可视化推理过程
- 💾 **纯本地存储**：所有数据保存在浏览器 localStorage，无需后端
- 🛠️ **调试工具**：内置调试抽屉，可查看请求/响应/统计信息

## 📦 快速开始

### 环境要求

- Node.js ≥ 18.0.0（推荐 20.x LTS）
- pnpm ≥ 8.0.0
- 本地模型服务（vLLM / Ollama / LM Studio / LocalAI）

### 安装

```bash
# 克隆项目
git clone <repo-url> local-chat-ui
cd local-chat-ui

# 安装依赖
pnpm install

# 启动开发服务器
pnpm dev
```

访问 http://localhost:5173 即可使用。

### 构建生产版本

```bash
pnpm build
pnpm preview  # 本地预览构建产物
```

## 📚 文档

| 文档 | 说明 |
|------|------|
| [设计方案](./docs/DESIGN_CN.md) | 技术选型、架构设计、数据模型 |
| [用户交互](./docs/UX_CN.md) | 完整的交互行为定义 |
| [实现方案](./docs/IMPL_CN.md) | 数据结构、核心代码、API 客户端 |
| [部署指南](./docs/DEPLOY_CN.md) | 环境配置、生产部署、运维操作 |
| [测试文档](./docs/TEST_CN.md) | 测试用例、测试流程、缺陷记录 |
| [审查报告](./docs/REVIEW_REPORT.md) | 文档批判性审查与改进建议 |

## 🎯 核心功能

### 对话管理
- 新建/切换/删除对话
- 对话置顶（常用对话快速访问）
- 对话重命名
- 侧边栏折叠/展开

### 消息收发
- 文本消息发送（Enter 发送，Shift+Enter 换行）
- 多轮追问（自动携带上下文）
- 编辑已发送消息
- 重新生成 AI 回复
- 停止生成

### 流式与并发
- 实时 token 流式输出
- 多对话并行生成（互不阻塞）
- 流式中向上滚动查看历史
- 自动滚动跟随（可手动暂停）

### 深度思考模式
- DeepSeek：顶层 `enable_thinking` 参数
- Qwen3.5：`extra_body.enable_thinking` 参数
- 思考过程可视化（默认展开，可折叠）
- 思考循环防护（60s 超时自动停止）

### 文件上传
- 图片上传（base64 编码）
- 视频上传（仅 Qwen 系列 + vLLM）
- 拖放上传
- 附件预览与排序

### 设置与配置
- 多套模型配置管理
- 快速切换模型
- 配置导入/导出
- 采样参数调整（Temperature/Top P/Top K 等）

### 调试工具
- 请求/响应查看
- Token 统计（TTFT、tokens/s）
- SSE 原始 chunk 日志
- API Key 脱敏显示

## 🎨 主题色彩

| 用途 | 色值 |
|------|------|
| 主背景 | `#0a0a14` |
| 二级背景 | `#12121e` |
| 三级背景 | `#1a1a2e` |
| 主强调色（青） | `#00d4ff` |
| 二级强调色（紫） | `#7c3aed` |
| 主文字 | `#e8e8f0` |
| 二级文字 | `#8888aa` |

## 🔧 开发

### 技术栈

- **框架**: React 18.x（不用 React 19，避免与 react-markdown 兼容问题）
- **语言**: TypeScript 5.x
- **构建**: Vite 5.x
- **样式**: Tailwind CSS 3.x
- **Markdown**: react-markdown 9.x + remark-gfm + rehype-highlight + rehype-katex
- **图表**: mermaid 11.x
- **图标**: lucide-react 0.400+

> **注**：具体补丁版本详见 `package.json`。

### 命令参考

| 命令 | 用途 |
|------|------|
| `pnpm dev` | 启动开发服务器（HMR） |
| `pnpm build` | 构建生产版本 |
| `pnpm preview` | 本地预览构建产物 |
| `pnpm test` | 运行测试（watch 模式） |
| `pnpm test:run` | 运行测试（单次） |
| `pnpm test:coverage` | 运行测试并生成覆盖率报告 |

## 🚀 部署方式

### 方式 A：serve 静态服务器（最简单）

```bash
pnpm build
pnpm add -g serve
serve dist -s -l 3000
```

### 方式 B：Nginx 部署（推荐生产环境）

配置见 [部署指南](./docs/DEPLOY_CN.md#53-部署方式选择其一)。

### 方式 C：Docker 部署

```bash
docker build -t local-chat .
docker run -d -p 80:80 --name local-chat local-chat
```

### 方式 D：PM2 守护（长期本地运行）

```bash
pnpm build
pnpm add -g pm2
pm2 start serve --name "local-chat" -- -s dist -l 3000
```

## ⚠️ 注意事项

1. **React 版本锁定**：本项目刻意使用 React 18（非 19），因为 React 19 改变了 `children` prop 的传递方式，导致 react-markdown 渲染内容消失。详见 [设计文档](./docs/DESIGN_CN.md#23-关键决策为何回归 react-markdown)。

2. **视频上传限制**：`video_url` 是 Qwen 系列模型 + vLLM 的扩展类型，非 OpenAI 标准。其他模型（如 LLaVA、GPT-4o）不支持视频上传。

3. **并发连接数**：HTTP/1.1 下浏览器对同 origin 并发连接数限制为 6 个。建议模型服务启用 HTTP/2，或限制并发流式数（如最多 3 个）。

4. **localStorage 容量**：浏览器 localStorage 上限约 5MB。大量图片/视频上传可能触发存储满提示，建议定期清理旧对话。

5. **搜索模式说明**：当前"搜索模式"仅为提示模型进行事实核查的注入提示词，**并非真实联网搜索**。真实搜索功能待集成 SearXNG 等本地搜索引擎。

## 📝 键盘快捷键

| 快捷键 | 场景 | 行为 |
|--------|------|------|
| Enter | 输入框有内容 | 发送消息 |
| Shift+Enter | 输入框 | 换行 |
| Esc | 编辑态/设置弹窗 | 取消/关闭 |
| Ctrl/Cmd+K | 全局 | 新建对话 |
| Ctrl/Cmd+E | 对话选中时 | 导出对话 |
| Ctrl/Cmd+, | 全局 | 打开设置 |
| Ctrl/Cmd+L | 任意位置 | 聚焦输入框 |

## 🐛 已知问题与改进方向

详见 [审查报告](./docs/REVIEW_REPORT.md)，共识别出：
- 🔴 18 个严重问题（影响核心功能）
- 🟡 24 个中等问题（体验缺陷或实现风险）
- 🟢 12 个轻微问题（文档质量改进）

**已采纳的改进建议**：
1. ✅ 刷新恢复时增加时间戳校验（仅清理超过 5 分钟的残留流式状态）
2. ✅ 多标签页同步采用简单的 last-write-wins 策略
3. ✅ 删除英文文档条目，当前仅维护中文版
4. ✅ 版本号简化为核心版本（如 React 18.x），补丁版本仅维护在 package.json
5. ✅ 技术术语保留英文（行业惯例，无需强制统一）

**优先修复项**：
1. 数据模型字段不一致（DESIGN vs IMPL）
2. 并发流式状态更新逻辑矛盾
3. SSE 解析错误处理不完整
4. 思考循环防护 watchdog 实现细节缺失

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

---

*Built with ❤️ for local AI enthusiasts*
