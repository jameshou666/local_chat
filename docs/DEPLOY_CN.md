# Local Chat UI — 部署方案（中文版）

> 本文档涵盖环境要求、安装依赖、开发/生产部署、运维操作、CORS 配置等。

## 一、环境要求

| 项目 | 要求 | 说明 |
|------|------|------|
| Node.js | ≥ 18.0.0（推荐 20.x LTS） | 稳定 LTS |
| pnpm | ≥ 8.0.0 | 包管理器 |
| React | 18.3.x | **不用 React 19**（与 react-markdown 有 children 兼容问题，见设计文档 2.3） |
| Vite | 5.4.x | 稳定，不用 8.x |
| Tailwind | 3.4.x | v3 经典配置，不用 v4 |
| 操作系统 | Windows / macOS / Linux | 项目在 Windows 11 开发 |
| 浏览器 | Chrome ≥ 90, Edge ≥ 90, Firefox ≥ 90 | ES2020 + ReadableStream |
| 本地模型 | OpenAI-compatible API 端点 | vLLM / Ollama(OpenAI模式) / LM Studio / LocalAI |

## 二、安装 pnpm

```bash
# 方式一：npm 安装（需已有 Node.js）
npm install -g pnpm

# 方式二：独立安装脚本（无需 Node.js）
# Windows (PowerShell):
iwr https://get.pnpm.io/install.ps1 -useb | iex
# macOS / Linux:
curl -fsSL https://get.pnpm.io/install.sh | sh -

# 验证
pnpm --version
```

## 三、项目初始化与依赖安装

### 3.1 创建项目（首次）

> **版本锁定**：本项目刻意使用 React 18（非 19）+ Vite 5（非 8）+ Tailwind 3（非 4）的稳定组合。原因见设计文档 2.3：React 19 改变 children 传递方式，导致 react-markdown 渲染内容消失。

```bash
# 1. 进入项目目录
cd D:/Projects/local_chat

# 2. 用 pnpm 初始化 Vite + React + TS 项目
pnpm create vite@latest . -- --template react-ts
#    注意：Vite latest 模板默认装 React 19，需手动降级（见第 3 步）

# 3. 降级到 React 18 + 安装核心依赖（锁定稳定版本）
pnpm add react@^18.3.1 react-dom@^18.3.1
pnpm add react-markdown@^9.0.0 remark-gfm@^4.0.0 rehype-highlight@^7.0.0 rehype-katex@^7.0.0 katex@^0.16.0 mermaid@^11.0.0 highlight.js@^11.10.0 lucide-react@^0.400.0

# 4. 安装开发依赖（锁定 Vite 5 + Tailwind 3）
pnpm add -D vite@^5.4.0 @vitejs/plugin-react@^4.3.0 tailwindcss@^3.4.0 postcss@^8.4.0 autoprefixer@^10.4.0 typescript@^5.5.0 @types/react@^18.3.0 @types/react-dom@^18.3.0

# 5. 移除 Vite 模板自带的 React 19 / Tailwind 4 残留（如存在）
pnpm remove @tailwindcss/postcss   # Tailwind 4 专用，v3 不需要

# 6. 初始化 Tailwind CSS（v3 经典配置）
pnpm exec tailwindcss init -p
# 生成 tailwind.config.js 和 postcss.config.js

# 7. 启动开发服务器验证
pnpm dev
# 应在 http://localhost:5173 启动
```

> **关键**: 第 3-4 步的版本锁定是必须的。若直接用 Vite latest 模板（默认 React 19 + Tailwind 4），会触发 react-markdown 内容消失的 BUG（见 IMPL_CN.md 8.8）。务必按上述版本安装。

### 3.2 已有项目（克隆/更新）

```bash
# 1. 克隆仓库
git clone <repo-url> D:/Projects/local_chat
cd D:/Projects/local_chat

# 2. 安装依赖（从 package.json + pnpm-lock.yaml 恢复）
pnpm install

# 3. 启动开发服务器
pnpm dev
```

### 3.3 pnpm 与 npm 命令对照

| 操作 | npm | pnpm | 说明 |
|------|-----|------|------|
| 安装所有依赖 | `npm install` | `pnpm install` | pnpm 使用硬链接+符号链接，更快更省空间 |
| 添加依赖 | `npm install <pkg>` | `pnpm add <pkg>` | 自动保存到 package.json |
| 添加开发依赖 | `npm install -D <pkg>` | `pnpm add -D <pkg>` | 同上 |
| 运行脚本 | `npm run <script>` | `pnpm <script>` 或 `pnpm run <script>` | pnpm 可省略 `run` |
| 执行一次性命令 | `npx <cmd>` | `pnpm exec <cmd>` 或 `pnpm dlx <cmd>` | dlx = 临时下载执行 |
| 删除依赖 | `npm uninstall <pkg>` | `pnpm remove <pkg>` | 同上 |
| 清理缓存 | `npm cache clean --force` | `pnpm store prune` | pnpm 清理全局 store 中未引用的包 |
| 查看依赖树 | `npm ls` | `pnpm ls` | pnpm 显示更扁平的结构 |
| 更新依赖 | `npm update` | `pnpm update` | 同上 |

## 四、开发模式

### 4.1 启动开发服务器

```bash
pnpm dev
```

- **默认地址**: `http://localhost:5173`
- **特性**: 热模块替换 (HMR)，修改代码后浏览器自动刷新
- **自定义端口**: `pnpm dev -- --port 3000`
- **局域网访问**: `pnpm dev -- --host 0.0.0.0`

### 4.2 停止开发服务器

- 终端中按 `Ctrl + C`
- 或关闭终端窗口

### 4.3 开发时的本地模型配置

| 模型服务 | 默认 Base URL | 启动方式 |
|----------|--------------|----------|
| vLLM | `http://localhost:8000/v1` | `python -m vllm.entrypoints.openai.api_server --model <model_path>` |
| Ollama (OpenAI模式) | `http://localhost:11434/v1` | `ollama serve` |
| LM Studio | `http://localhost:1234/v1` | LM Studio GUI 中启动 |
| LocalAI | `http://localhost:8080/v1` | `localai --model <model_path>` |

> ⚠️ 模型服务不在本机时，Base URL 填完整地址如 `http://192.168.1.100:8000/v1`

## 五、生产构建与部署

### 5.1 构建生产版本

```bash
pnpm build
```

- **输出目录**: `dist/`
- **产物**: 静态 HTML + JS + CSS，无需 Node.js 运行
- **优化**: 代码分割、tree-shaking、压缩

### 5.2 本地预览构建结果

```bash
pnpm preview
```

- **默认地址**: `http://localhost:4173`
- **用途**: 验证构建产物，不用于生产

### 5.3 部署方式（选择其一）

#### 方式 A：serve 静态服务器（最简单）

```bash
pnpm build

# 安装 serve（一次性）
pnpm add -g serve

# 启动
serve dist -s -l 3000
# 访问 http://localhost:3000

# 停止: Ctrl + C
```

#### 方式 B：Nginx 部署（推荐生产环境）

```bash
pnpm build
scp -r dist/* user@server:/path/to/local_chat/dist/
sudo nginx -t && sudo nginx -s reload
```

```nginx
# /etc/nginx/conf.d/local_chat.conf

server {
    listen 80;
    server_name chat.local;

    root /path/to/local_chat/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml;
    gzip_min_length 1024;
}
```

#### 方式 C：Docker 部署

```dockerfile
# Dockerfile

FROM node:20-alpine AS builder
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app
COPY pnpm-lock.yaml package.json ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

```bash
docker build -t local-chat .
docker run -d -p 80:80 --name local-chat local-chat

# 常用操作
docker stop local-chat          # 停止
docker start local-chat         # 启动
docker restart local-chat       # 重启
docker rm local-chat            # 删除
docker logs local-chat          # 查看日志
docker logs local-chat --tail 100  # 查看最近100行
```

#### 方式 D：PM2 守护（长期本地运行）

```bash
pnpm build

# 安装 PM2
pnpm add -g pm2

# 启动
pm2 start serve --name "local-chat" -- -s dist -l 3000

# 常用命令
pm2 stop local-chat        # 停止
pm2 start local-chat       # 启动
pm2 restart local-chat     # 重启
pm2 delete local-chat      # 删除进程
pm2 logs local-chat        # 查看日志
pm2 monit                  # 监控面板

# 开机自启
pm2 save
pm2 startup
```

## 六、Vite 配置

### 6.1 vite.config.ts

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    open: true,
    proxy: {
      '/v1': {
        target: 'http://localhost:8000',  // 模型 API 地址（开发时）
        changeOrigin: true,
      },
    },
  },
  preview: { port: 4173 },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
});
```

### 6.2 tailwind.config.js

```javascript
/** @type {import('tailwind').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'sci-bg': '#0a0a14',
        'sci-bg2': '#12121e',
        'sci-bg3': '#1a1a2e',
        'sci-accent': '#00d4ff',
        'sci-accent2': '#7c3aed',
        'sci-accent-glow': '#00d4ff33',
        'sci-text': '#e8e8f0',
        'sci-text2': '#8888aa',
        'sci-border': '#2a2a3e',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      animation: {
        'pulse-glow': 'pulse-glow 2s infinite',
        'fade-in': 'fade-in 0.3s ease-out',
      },
      keyframes: {
        'pulse-glow': {
          '0%, 100%': { boxShadow: '0 0 5px #7c3aed40' },
          '50%': { boxShadow: '0 0 20px #7c3aed80' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};
```

### 6.3 postcss.config.js

```javascript
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

## 七、常见运维操作

### 7.1 更新代码后重新部署

```bash
git pull
pnpm install              # 如依赖有变更
pnpm build

# 按部署方式重启:
# PM2:   pm2 restart local-chat
# Docker: docker stop local-chat && docker build -t local-chat . && docker run -d -p 80:80 --name local-chat local-chat
# Nginx: scp -r dist/* user@server:/path/to/local_chat/dist/ && sudo nginx -s reload
# serve:  Ctrl+C 停止旧进程 → serve dist -s -l 3000
```

### 7.2 日志与排查

- **浏览器 DevTools (F12)** — 前端错误、网络请求、SSE 流状态的首要排查位置
- `pm2 logs local-chat` — PM2 日志
- `docker logs local-chat --tail 100` — Docker 日志
- `tail -f /var/log/nginx/error.log` — Nginx 日志

### 7.3 清除浏览器本地数据

- **DevTools → Application → Local Storage → 右键 Clear**
- **SettingsModal 中添加"清除所有对话"按钮**（触发 `localStorage.clear()`）
- **只清消息保留设置**: 删除 `local_chat_messages_*` 相关 key

### 7.4 磁盘空间

| 场景 | 大小 | 建议 |
|------|------|------|
| dist/ | ~2-5 MB | `pnpm build` 覆盖即可 |
| node_modules/ | ~150-200 MB | pnpm 比 npm 省约 30% 空间 |
| pnpm 全局 store | 共享复用 | `pnpm store prune` 清理 |
| Docker 镜像 | ~50-80 MB | `docker image prune` 清理 |

## 八、CORS 与网络配置

### 8.1 开发环境

vite.config.ts 中的 `server.proxy` 已配置 `/v1` → `http://localhost:8000`，浏览器请求 `/v1/chat/completions` 自动代理到模型服务，无跨域问题。

如果代理地址需要修改，直接改 vite.config.ts 中 `target` 即可，无需重启模型服务。

### 8.2 生产环境

推荐将模型 API 用 Nginx 反代到同域名 `/v1` 路径：

```nginx
# 在 local_chat.conf 中追加
location /v1/ {
    proxy_pass http://localhost:8000/v1/;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 300s;   # SSE 流需要长超时
}
```

前端 Base URL 在设置中填 `/v1`（相对路径），同域无 CORS 问题。

### 8.3 模型服务端 CORS（备选方案）

如果不想反代，可在模型服务端配置允许来源：
- vLLM: `--allow-origin http://your-domain`
- Ollama: 默认允许所有来源
- LM Studio: 设置中启用 CORS

## 九、脚本命令汇总

| 命令 | 用途 |
|------|------|
| `pnpm dev` | 启动开发服务器 (HMR) |
| `pnpm build` | 构建生产版本 |
| `pnpm preview` | 本地预览构建产物 |
| `pnpm install` | 安装/更新依赖 |
| `pnpm add <pkg>` | 添加依赖 |
| `pnpm add -D <pkg>` | 添加开发依赖 |
| `pnpm remove <pkg>` | 删除依赖 |
| `pnpm exec tailwindcss init -p` | 初始化 Tailwind |
| `pnpm store prune` | 清理 pnpm 全局 store |

## 十、完整项目文件清单

```
D:/Projects/local_chat/
├── docs/                           # 方案文档
│   ├── DESIGN_CN.md               # 设计方案（中文）
│   ├── DESIGN_EN.md               # 设计方案（英文）
│   ├── IMPL_CN.md                 # 实现方案（中文）
│   ├── IMPL_EN.md                 # 实现方案（英文）
│   ├── DEPLOY_CN.md               # 部署方案（中文）
│   └── DEPLOY_EN.md               # 部署方案（英文）
├── dist/                           # 构建产物（pnpm build 生成）
├── node_modules/                   # 依赖（pnpm install 生成）
├── public/                         # 静态资源
│   └── favicon.svg
├── src/                            # 源代码（见实现方案）
├── index.html                      # Vite 入口 HTML
├── package.json                    # 依赖与脚本定义
├── pnpm-lock.yaml                  # pnpm 依赖锁定文件
├── tsconfig.json                   # TypeScript 配置
├── vite.config.ts                  # Vite 构建配置
├── tailwind.config.js              # Tailwind 配置
├── postcss.config.js               # PostCSS 配置
├── nginx.conf                      # Nginx 配置（部署用）
├── Dockerfile                      # Docker 构建文件
├── .gitignore                      # Git 忽略规则
└── README.md                       # 项目说明
```
