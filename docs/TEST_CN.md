# Local Chat UI — 测试文档

> 测试用例按 `UX_CN.md` 的功能域组织，编号对齐。含测试用例设计、测试过程、缺陷记录规范。

## 1. 测试策略

### 1.1 测试分层

| 层级 | 范围 | 方式 |
|------|------|------|
| 单元测试 | utils（api/storage/fileUtils）、hooks | Vitest + React Testing Library |
| 组件测试 | 组件渲染、交互 | React Testing Library |
| 集成测试 | Context 联动、流式全流程 | RTL + MSW（Mock SSE） |
| 手工测试 | 真实模型对接、视觉、动画 | 浏览器实测（见第 4 章） |

### 1.2 测试工具

| 工具 | 用途 |
|------|------|
| Vitest | 单元/组件测试运行器（Vite 原生，快） |
| @testing-library/react | 组件渲染与交互 |
| @testing-library/user-event | 模拟用户操作 |
| msw | Mock HTTP/SSE 请求 |
| Playwright（可选） | E2E 真实浏览器流程 |

### 1.3 测试环境

- **测试依赖**（devDependencies）：
  - `vitest` `@testing-library/react` `@testing-library/user-event` `@testing-library/jest-dom` `jsdom` `msw`
- **配置**：`vitest.config.ts`（environment: jsdom，setup 测试 mock localStorage / matchMedia）
- **运行**：`pnpm test`（watch）/ `pnpm test:run`（单次）/ `pnpm test:coverage`

## 2. 测试用例设计

按 UX_CN.md 功能域组织。每个用例：**编号 / 前置条件 / 步骤 / 预期结果**。

### 2.1 对话管理（DM）

| 用例 ID | 场景 | 前置 | 步骤 | 预期 |
|---------|------|------|------|------|
| T-DM1 | 首次打开弹设置 | localStorage 空 | 加载页面 | SettingsModal 自动弹出 |
| T-DM2a | 点新对话 | 有活跃对话 | 点"+新对话" | 侧边栏新增条目，主区域空，旧对话流式不停（T-ST1 验证） |
| T-DM2b | 空状态输入自动新建 | 无活跃对话 | 输入"你好"点发送 | 自动新建对话，消息显示 |
| T-DM3 | 切换对话 | 2 个对话 | 点对话B | 主区域加载B消息 |
| T-DM4a | 删除弹确认 | 1 对话 | hover→🗑️ | 弹确认弹窗，不立即删 |
| T-DM4b | 删除流式中对话 | A 流式中 | 删A→确认 | 停A流+删除，B不受影响 |
| T-DM4c | 删除当前激活 | 当前对话 | 删除当前 | 切到列表第一个或空状态 |
| T-DM5 | 重命名 | 1 对话 | hover→✏️→改名→✓ | 标题更新 |
| T-DM6 | 置顶 | 2 对话 | hover→📌 | 该对话移到顶部 |
| T-DM7 | 折叠侧边栏 | 展开 | 点◀ | 切窄条，▶按钮可见 |

### 2.2 消息收发（MS）

| 用例 ID | 场景 | 前置 | 步骤 | 预期 |
|---------|------|------|------|------|
| T-MS1 | 发送文本 | 已配置 | 输入→发送 | 用户消息右滑入，AI流式回复左滑入 |
| T-MS2 | 多轮追问 | 1轮完成 | 发第2条 | API请求含完整上下文 [u1,a1,u2] |
| T-MS3 | 仅附件 | 上传图片无文字 | 发送 | content含默认提示词"请描述..."，非空text |
| T-MS4 | 空发送 | 无输入 | 点发送 | 按钮disabled，无反应 |
| T-MS5a | 重新生成 | AI回复完成 | hover AI→🔄 | 删该AI，用u+历史重新请求 |
| T-MS5b | 复制 | AI回复完成 | hover AI→📋 | 内容复制到剪贴板 |
| T-MS6 | 编辑用户消息 | 有历史 | hover u→✏️→改→确认 | 截断后续+重新生成 |
| T-MS7 | 停止 | 流式中 | 点⏹ | 停当前对话流，保留内容，仅当前对话影响 |

### 2.3 流式与并发（ST）

| 用例 ID | 场景 | 前置 | 步骤 | 预期 |
|---------|------|------|------|------|
| T-ST1a | 并发流式 | A流式中 | 新建B发消息 | A不停，B独立流式，侧边栏A有"正在执行"标记 |
| T-ST1b | 切回流式对话 | A流式中切B | 切回A | A流式继续，实时追加 |
| T-ST1c | 三并发 | 无 | A/B/C同时流 | 各自独立状态，互不影响 |
| T-ST1d | 停指定对话 | A/B并发 | 停A | 只停A，B继续 |
| T-ST2a | 流式中上滚 | A流式 | 向上滚 | 停自动滚，显示"↓回到底部" |
| T-ST2b | 回到底部 | 上滚后 | 点↓ | 平滑回底，恢复跟随 |
| T-ST2c | 切换记忆滚动 | A流式切B切回 | — | A恢复滚动位置或显示"N条新消息" |
| T-ST3 | 首字前等待 | 发送后 | 观察 | 进度条+光标+"等待回复" |

### 2.4 深度思考与搜索（TS）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-TS1a | DeepSeek思考 | 开思考+发送 | 顶层enable_thinking:true，思考块默认展开逐字 |
| T-TS1b | Qwen3.5思考 | Qwen3.5+开思考 | extra_body.enable_thinking:true，采样temp=1.0/top_p=0.95 |
| T-TS1c | 通用模型思考 | 非DeepSeek/非Qwen3.5+思考 | 注入系统提示，`<lemma>`标签提取为thinkingContent |
| T-TS1d | 关思考(DeepSeek) | 关思考+发送 | 顶层enable_thinking:false+thinking:false+chat_template_kwargs |
| T-TS1e | 关思考(Qwen3.5) | Qwen3.5+关思考 | extra_body.enable_thinking:false，采样temp=0.7/top_p=0.8 |
| T-TS1f | 采样参数随思考切换 | 开/关思考 | temp/top_p自动切换（思考1.0/0.95，非思考0.7/0.8） |
| T-TS1g | 思考不自动折叠 | 思考完成 | 保持展开，点头部才折叠 |
| T-TS2 | 全局折叠思考 | 多思考块 | 点全局按钮→全折叠/展开 |
| T-TS3a | 思考循环超时 | Qwen3.5-0.8B+开思考+触发循环 | 60s无token→自动中止+提示"陷入循环" |
| T-TS3b | 思考超长告警 | thinkingContent超50000字 | 提示"思考过长，可手动停止" |
| T-TS4 | 搜索模式 | 开搜索+发送 | 显示提示标签，请求注入系统提示 |

### 2.5 文件上传（FU）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-FU1a | 上传图片 | 📎选图→发送 | 请求含image_url(data URL)，缩略图预览 |
| T-FU1b | 上传视频(Qwen3.5) | 选mp4→发送 | 请求含video_url类型(非image_url)+mm_processor_kwargs{fps:2} |
| T-FU1c | 拖放到主区域 | 拖图到MessageList | 全区域高亮，加入附件 |
| T-FU1d | 上传视频图标预览 | 选mp4 | 图标+名称预览（非缩略图） |
| T-FU2 | 附件排序 | 多附件 | 拖拽调整顺序，影响content数组顺序 |
| T-FU3 | 超大文件 | 选25MB | 红色错误，不加入 |
| T-FU4 | 不支持格式 | 选txt | 红色错误 |
| T-FU5 | vision不支持 | supportsVision=false | 上传禁用或提示 |

### 2.6 等待与进度（LP）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-LP1a | 伪进度 | 发送后未首token | 进度0→20%快→90%匀，永不到100% |
| T-LP1b | 首token跳95 | 首 token 到达 | 进度跳95%，文案"正在生成回复" |
| T-LP1c | TTFT历史驱动 | 多次请求 | 填充速度趋近历史平均TTFT |
| T-LP1d | 进度按对话隔离 | A/B并发 | 各自进度独立 |
| T-LP2 | 离线提示 | 服务不可达 | 顶部banner持续提示 |

### 2.7 滚动与导航（SC）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-SC1a | 贴底自动滚 | 在底部+新内容 | 自动跟随 |
| T-SC1b | 上滚停跟随 | 上滚 | 停跟随+显示↓按钮 |
| T-SC2 | N条新消息 | 上滚后有新 | 按钮显示"↓N条" |

### 2.8 设置与配置（CF）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-CF1a | 新增配置 | 设置→新增 | 列表加项，自动切到编辑 |
| T-CF1b | 切换激活 | 设为当前 | 镜像字段同步 |
| T-CF1c | 删除配置 | 删一配置 | 至少保留1个 |
| T-CF1d | 测试连接 | 填表→测试 | 成功绿/失败红 |
| T-CF1e | 旧配置迁移 | 旧单一配置 | 自动包装为profile |
| T-CF2 | 快速切换下拉 | 侧边栏下拉 | 不开设置即切换 |
| T-CF3 | 变更提示 | 切模型 | 顶部banner提示 |
| T-CF4 | 配置导入导出 | 导出→导入 | JSON备份恢复 |

### 2.9 恢复与清理（RC）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-RC1a | 刷新恢复 | 流式中刷新 | 历史保留，isStreaming残留清false |
| T-RC1b | 多并发残留清理 | 多对话流式中刷新 | 所有对话isStreaming清false |
| T-RC2 | 清除所有 | 设置→清除 | 确认后清空，保留settings |
| T-RC3 | 多标签同步 | A改B监听 | B自动刷新 |
| T-RC4 | 存储满 | 写满5MB | toast提示 |

### 2.10 错误处理（ER）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-ER1 | 网络错误 | 断网发送 | 红色错误+重试按钮 |
| T-ER2 | 4xx错误 | 错误模型名 | 提示检查配置+打开设置 |
| T-ER3 | 5xx错误 | 服务端崩 | 提示稍后重试 |
| T-ER4 | 发送防抖 | 流式中按Enter | 当前对话禁用，其他对话可输入 |

### 2.11 调试与日志（DG）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-DG1a | 打开抽屉 | 点▲ | 底部抽屉升起 |
| T-DG1b | 调整高度 | 拖边框 | 20-70vh范围 |
| T-DG1c | RequestLog | 发送请求 | 记录url/headers/body/chunks/stats |
| T-DG1d | 脱敏 | 含API Key | 显示Bearer sk-*** |
| T-DG1e | TTFT统计 | 流式完成 | 统计Tab显示TTFT/增量时延/tokens/s |
| T-DG2 | 浮动入口 | 抽屉收起 | 右下角Console按钮可见 |

### 2.12 性能（PF）

| 用例 ID | 场景 | 步骤 | 预期 |
|---------|------|------|------|
| T-PF1 | 长对话 | 50+消息 | 虚拟滚动，无卡顿 |
| T-PF2 | 流式渲染 | 流式中 | 纯span，结束后切Markdown |
| T-PF3 | 导出 | hover→导出 | 生成MD/JSON文件 |

## 3. 单元测试重点（Vitest）

### 3.1 utils/api.ts
- `buildRequestBody`: 思考开/关参数、搜索注入、多模态、无文字附件默认提示词
- `parseSSEStream`: token/thinking/done 解析、异常行跳过、[DONE]终止
- `testConnection`: 成功/失败返回

### 3.2 utils/storage.ts
- `loadSettings`: 旧格式迁移、activeProfileId 校验
- `load`/`save`: JSON 序列化、QuotaExceeded 事件
- `deleteConversation`: 消息体+列表联动删除

### 3.3 utils/fileUtils.ts
- `validateFile`: 类型/大小/数量
- `fileToAttachment`: base64 + 缩略图

### 3.4 hooks
- `useAutoScroll`: isAtBottom 判定、按对话记忆、切回恢复
- `useStreamingState`: Map 增删改、并发隔离
- `useFileUpload`: 多文件、去重、错误

## 4. 手工测试流程

真实模型对接与视觉验证，无法自动化，按场景脚本手工执行。

### 4.1 准备
1. 启动本地模型（vLLM/Ollama 等），确认 `http://localhost:8000/v1` 可访问
2. `pnpm dev` 启动应用
3. 浏览器打开 `http://localhost:5173`，F12 开控制台

### 4.2 核心流程脚本

**脚本 A — 首次使用**:
1. 清空 localStorage（DevTools→Application→Local Storage→Clear）
2. 刷新 → 设置弹窗 → 配置 DeepSeek 模型 → 测试连接 → 保存
3. 输入"你好"发送 → 验证用户消息右滑入 + AI 流式回复

**脚本 B — 并发流式（ST1，重点）**:
1. 对话A 发一个长问题（让回复慢，如"写一首100行的诗"）
2. A 流式中点"+新对话" → 验证 A 不停、侧边栏A有标记
3. 对话B 发另一个问题 → 验证 B 独立流式
4. 切回 A → 验证 A 流式继续追加
5. 同时观察两对话各自完成

**脚本 C — 流式中滚动（ST2）**:
1. 对话A 流式中向上滚 → 验证不被拉回 + 显示"↓回到底部"
2. 点↓ → 验证平滑回底 + 恢复跟随
3. 上滚后切到B再切回A → 验证滚动位置记忆或"N条新消息"

**脚本 D — 深度思考（TS1）**:
1. 开深度思考 + DeepSeek 模型
2. 发"证明勾股定理" → 验证思考块默认展开逐字 + 正式回复在下
3. 思考完成 → 验证不自动折叠
4. 关深度思考再发 → 验证无思考块 + 请求含 no-thinking
5. 切换到 Qwen3.5 模型 → 开思考发 → 验证 `extra_body.enable_thinking:true`（Network 面板查请求体）+ 采样 temp=1.0/top_p=0.95

**脚本 D2 — 思考循环防护（TS3，Qwen3.5-0.8B）**:
1. 配置 Qwen3.5-0.8B 模型，开深度思考
2. 发易触发循环的问题（如"Type 'I love Qwen3.5' backwards"）
3. 观察：若陷入循环（思考内容持续增长无 content）→ 验证 60s 超时自动中止 + 提示"陷入循环"
4. 或 thinkingContent 超 50000 字 → 验证"思考过长"告警 + StopButton 可手动停

**脚本 E — Markdown 渲染（回归 BUG S31）**:
1. 让 AI 输出含代码块、表格、Mermaid、LaTeX 的回复
2. 流式逐字可见 → **流结束后验证内容不消失**（关键回归点）
3. 验证代码高亮、Mermaid 图表、公式正确渲染

**脚本 E2 — 多模态（FU1，Qwen3.5）**:
1. 上传图片 + "Where is this?" → Network 查请求体含 `image_url` (data URL)
2. 上传视频 + "Summarize" → 查请求体含 `video_url` 类型 + `extra_body.mm_processor_kwargs{fps:2}`
3. 验证用户消息气泡显示图片/视频图标

**脚本 F — 错误处理**:
1. 故意填错 Base URL → 发送 → 验证红色错误 + 重试
2. 关闭模型服务 → 发送 → 验证离线提示 banner

**脚本 G — 刷新恢复**:
1. 流式中刷新页面 → 验证历史保留 + 无永久闪烁光标

### 4.3 视觉检查清单
- [ ] 科技感黑色主题一致
- [ ] 网格背景、霓虹辉光、毛玻璃效果
- [ ] 用户消息右滑入动画
- [ ] AI 消息左滑入动画
- [ ] 思考块脉冲动画
- [ ] 流式光标闪烁
- [ ] 进度条霓虹效果

## 5. 缺陷记录规范

每个缺陷记录：
- **ID**: BUG-序号
- **标题**: 一句话描述
- **复现步骤**: 1. 2. 3.
- **预期**: 应该的行为
- **实际**: 实际的行为
- **严重程度**: 致命/严重/一般/轻微
- **优先级**: P0/P1/P2/P3
- **状态**: 新建/修复中/已修复/已验证/关闭
- **关联用例**: T-XX
- **根因**:（修复后填）
- **修复方案**:（修复后填）

### 严重程度定义
- **致命**: 功能完全不可用（如发送无反应、内容消失）
- **严重**: 主要功能异常但有 workaround
- **一般**: 次要功能或体验问题
- **轻微**: 文案、样式细节

## 6. 回归测试重点

每次发版必跑的回归用例（历史踩坑点）：

| 回归用例 | 验证的历史 Bug / 风险 |
|----------|----------------|
| T-MS1 发送文本 | BUG A/H 首次发送不显示 |
| T-MS2 多轮追问 | BUG C 上下文闭包 |
| T-TS1 深度思考 | BUG D/E 思考内容 |
| T-TS1b/e Qwen3.5思考参数位置 | enable_thinking 在 extra_body（非顶层）+ 采样随思考切换 |
| T-TS3a 思考循环超时 | Qwen3.5-0.8B 循环风险，60s 超时中止 |
| T-FU1b 视频video_url | Qwen3.5 视频用 video_url 类型 + mm_processor_kwargs |
| T-ER1 网络错误重试 | BUG F 重试 |
| T-ST1 并发流式 | BUG S42 单一状态限制 |
| T-ST2 流式滚动 | BUG S43 强制拉回 |
| **脚本 E Markdown 流结束不消失** | **BUG S31 React 19 react-markdown 消失（最关键回归点）** |

> BUG S31 是选型回归 React 18 的直接原因。即使切回 React 18，仍需在每次涉及 Markdown 渲染的改动后回归验证"流结束后内容不消失"。
> Qwen3.5 的参数位置差异（extra_body）和思考循环风险是新增重点，每次涉及请求体或思考逻辑的改动后必跑 T-TS1b/e + T-TS3a + T-FU1b。
