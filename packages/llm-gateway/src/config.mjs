/**
 * @verve-gant/llm-gateway — 环境变量 + 配置文件 → MockConfig
 * 零运行时依赖，仅读取 process.env 与本地 JSON 文件。
 *
 * 配置优先级:环境变量 > mock-config.json 文件 > 硬编码默认值。
 * 前端「Mock 服务配置」面板保存时,会 POST 到 /v1/mock-config 写入
 * mock-config.json(见 server.mjs),需重启 Mock 进程才生效(本进程启动时读一次)。
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// 配置文件放在 llm-gateway 包根(packages/llm-gateway/mock-config.json)
export const MOCK_CONFIG_FILE = path.resolve(__dirname, '..', 'mock-config.json');

function parseRange(val, defaultMin, defaultMax) {
  if (typeof val === 'string' && val.includes('-')) {
    const parts = val.split('-');
    const min = parseInt(parts[0], 10);
    const max = parseInt(parts[1], 10);
    if (!isNaN(min) && !isNaN(max) && min >= 0 && max >= min) {
      return { min, max };
    }
  }
  // Try single number
  const num = parseInt(val, 10);
  if (!isNaN(num) && num >= 0) {
    return { min: num, max: num };
  }
  return { min: defaultMin, max: defaultMax };
}

/**
 * 读取 mock-config.json 文件(若存在)。前端面板写入此文件作为持久化的"建议值"。
 * 文件结构:{ ttft, tokenMs, toolProb, thinkProb, maxTokens, seed, port, models }
 * @returns {object|null}
 */
export function readMockConfigFile() {
  try {
    const raw = fs.readFileSync(MOCK_CONFIG_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * 写入 mock-config.json(前端面板 POST /v1/mock-config 调用)。
 * @param {object} data
 */
export function writeMockConfigFile(data) {
  fs.writeFileSync(MOCK_CONFIG_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * 把 MockConfig 内部表示序列化成可存文件/可回前端的扁平结构。
 */
export function serializeConfig(config) {
  return {
    port: config.port,
    ttft: `${config.ttft.min}-${config.ttft.max}`,
    tokenMs: `${config.tokenMs.min}-${config.tokenMs.max}`,
    toolProb: config.toolProb,
    thinkProb: config.thinkProb,
    maxTokens: config.maxTokens,
    seed: config.seed,
    models: config.models || null,
  };
}

export function loadConfig() {
  // 1) 配置文件(若存在)作为基线
  const fileConfig = readMockConfigFile() || {};

  const seedRaw = process.env.MOCK_SEED ?? (fileConfig.seed != null ? String(fileConfig.seed) : undefined);
  let seed;
  if (seedRaw !== undefined && seedRaw !== '') {
    seed = (parseInt(seedRaw, 10) || 0) >>> 0;
  } else {
    // Random default: stable-ish per process start
    seed = (Date.now() ^ ((Math.random() * 0x7fffffff) >>> 0)) >>> 0;
  }

  return {
    port: parseInt(process.env.MOCK_PORT || (fileConfig.port != null ? String(fileConfig.port) : '8787'), 10) || 8787,
    ttft: parseRange(process.env.MOCK_TTFT_MS ?? fileConfig.ttft, 200, 800),
    tokenMs: parseRange(process.env.MOCK_TOKEN_MS ?? fileConfig.tokenMs, 20, 60),
    toolProb: (() => {
      const raw = process.env.MOCK_TOOL_PROB ?? (fileConfig.toolProb != null ? String(fileConfig.toolProb) : undefined);
      const v = parseFloat(raw);
      return isNaN(v) ? 0.3 : Math.max(0, Math.min(1, v));
    })(),
    thinkProb: (() => {
      const raw = process.env.MOCK_THINK_PROB ?? (fileConfig.thinkProb != null ? String(fileConfig.thinkProb) : undefined);
      const v = parseFloat(raw);
      return isNaN(v) ? 0.2 : Math.max(0, Math.min(1, v));
    })(),
    maxTokens: (() => {
      const raw = process.env.MOCK_MAX_TOKENS ?? (fileConfig.maxTokens != null ? String(fileConfig.maxTokens) : undefined);
      const v = parseInt(raw, 10);
      return isNaN(v) || v <= 0 ? 512 : v;
    })(),
    seed,
    // 模型列表(供 /v1/models 与前端展示);前端面板可写
    models: fileConfig.models || null,
  };
}
