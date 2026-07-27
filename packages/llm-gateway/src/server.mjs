/**
 * @verve-gant/llm-gateway — HTTP 路由 + CORS + 鉴权
 * 零运行时依赖，仅使用 Node.js 内置 http 模块。
 */

import http from 'http';
import { createPrng } from './content.mjs';
import { getBuiltinTools } from './tools.mjs';
import { generateOpenAIResponse, generateOpenAIStream } from './openai.mjs';
import { generateAnthropicResponse, generateAnthropicStream } from './anthropic.mjs';
import { writeSSE, sleep, simulateDelay } from './stream.mjs';
import {
  readMockConfigFile, writeMockConfigFile, serializeConfig,
} from './config.mjs';

// ─── 请求体哈希（用于种子派生，保证同 seed + 同 body → 同 PRNG） ──────────

function hashBody(body, baseSeed) {
  let h = baseSeed >>> 0;
  const str = JSON.stringify(body);
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return h >>> 0;
}

// ─── 请求体解析 ─────────────────────────────────────────────────────────

/**
 * 从 IncomingMessage 读取完整的请求体。
 * @param {import('http').IncomingMessage} req
 * @returns {Promise<string>}
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

// ─── CORS 头 ────────────────────────────────────────────────────────────

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
  'Access-Control-Max-Age': '86400',
};

function setCORS(res) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    res.setHeader(k, v);
  }
}

// ─── JSON 响应辅助 ──────────────────────────────────────────────────────

function json(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS });
  res.end(JSON.stringify(data));
}

// ─── 流式发送 ──────────────────────────────────────────────────────────

/**
 * 将生成器产生的 chunk 逐帧写入响应，并在帧之间施加延迟。
 * @param {import('http').ServerResponse} res
 * @param {Generator} gen
 * @param {object} config
 * @param {() => number} prng
 */
async function streamGenerator(res, gen, config, prng) {
  const delay = simulateDelay(config, prng);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    ...CORS_HEADERS,
  });

  // TTFT 延迟
  await sleep(delay.ttftMs);

  let isFirst = true;
  for (const chunk of gen) {
    res.write(chunk);
    if (!isFirst) {
      await sleep(delay.tokenMs);
    }
    isFirst = false;
  }
  res.end();
}

// ─── 模型列表 ──────────────────────────────────────────────────────────

const DEFAULT_MODEL_IDS = ['mock-gpt', 'mock-gpt-4', 'mock-claude', 'mock-claude-opus', 'mock-claude-sonnet'];

function buildModels(config) {
  const ids = Array.isArray(config.models) && config.models.length > 0
    ? config.models
    : DEFAULT_MODEL_IDS;
  const created = Math.floor(Date.now() / 1000);
  return ids.map(id => ({ id, object: 'model', created, owned_by: 'mock' }));
}

// ─── 路由分发 ──────────────────────────────────────────────────────────

/**
 * 创建 Mock HTTP 服务器。
 * @param {object} config — MockConfig（loadConfig 输出）
 * @returns {import('http').Server}
 */
export function createMockServer(config) {
  // 不使用全局 PRNG（避免请求间状态耦合）。
  // 每请求从 config.seed + 请求体哈希 派生独立 PRNG（hashBody），
  // 保证同 seed + 同 body → 同输出，不受请求顺序影响。
  const seed = config.seed;

  const server = http.createServer(async (req, res) => {
    setCORS(res);

    // ── OPTIONS（CORS preflight）──
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    // ── 鉴权：放行任意 Authorization / x-api-key ──
    // 无需校验，mock 服务放行

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const path = url.pathname;

    try {
      // ── GET /v1/models ──
      if (req.method === 'GET' && path === '/v1/models') {
        json(res, 200, { object: 'list', data: buildModels(config) });
        return;
      }

      // ── GET /v1/mock-config — 返回当前 Mock 进程生效的配置 ──
      // 前端面板可拉取,确认实际生效值(环境变量 > 文件 > 默认)。
      if (req.method === 'GET' && path === '/v1/mock-config') {
        const envApplied = {
          port: !!process.env.MOCK_PORT,
          ttft: !!process.env.MOCK_TTFT_MS,
          tokenMs: !!process.env.MOCK_TOKEN_MS,
          toolProb: !!process.env.MOCK_TOOL_PROB,
          thinkProb: !!process.env.MOCK_THINK_PROB,
          maxTokens: !!process.env.MOCK_MAX_TOKENS,
          seed: !!process.env.MOCK_SEED,
        };
        json(res, 200, {
          effective: serializeConfig(config),
          envApplied, // 哪些字段被环境变量覆盖了
          file: readMockConfigFile(), // 文件里的原始值(null=无文件)
          note: '环境变量 > mock-config.json 文件 > 硬编码默认。envApplied 标记的字段已被环境变量覆盖,改文件不生效。',
        });
        return;
      }

      // ── POST /v1/mock-config — 写入 mock-config.json(下次启动生效) ──
      if (req.method === 'POST' && path === '/v1/mock-config') {
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          json(res, 400, { error: { message: 'Invalid JSON body', type: 'invalid_request_error' } });
          return;
        }
        // 只保留已知字段,忽略未知键
        const allowed = {};
        for (const k of ['ttft', 'tokenMs', 'toolProb', 'thinkProb', 'maxTokens', 'seed', 'port', 'models']) {
          if (body[k] !== undefined) allowed[k] = body[k];
        }
        // 合并已有文件内容(保留未传字段)
        const existing = readMockConfigFile() || {};
        const merged = { ...existing, ...allowed };
        try {
          writeMockConfigFile(merged);
        } catch (e) {
          json(res, 500, { error: { message: `写入配置文件失败: ${e.message}`, type: 'server_error' } });
          return;
        }
        json(res, 200, {
          written: merged,
          effective: serializeConfig(config),
          note: '已写入 mock-config.json。重启 Mock 进程后生效(本进程仍用启动时的配置)。',
        });
        return;
      }

      // ── POST /v1/chat/completions（OpenAI）──
      if (req.method === 'POST' && path === '/v1/chat/completions') {
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          json(res, 400, { error: { message: 'Invalid JSON body', type: 'invalid_request_error' } });
          return;
        }

        // 每次请求从 seed + body hash 派生独立种子（同 body → 同 seed → 同输出）
        const reqSeed = seed !== null ? hashBody(body, seed) : Math.floor(Math.random() * 0x100000000);
        const reqPrng = createPrng(reqSeed);

        const result = generateOpenAIResponse(body, config, reqPrng);

        if (result.isStream) {
          await streamGenerator(res, result.body, config, reqPrng);
        } else {
          json(res, 200, result.body);
        }
        return;
      }

      // ── POST /v1/messages（Anthropic）──
      if (req.method === 'POST' && path === '/v1/messages') {
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          json(res, 400, { error: { message: 'Invalid JSON body', type: 'invalid_request_error' } });
          return;
        }

        const reqSeed = seed !== null ? hashBody(body, seed) : Math.floor(Math.random() * 0x100000000);
        const reqPrng = createPrng(reqSeed);

        const result = generateAnthropicResponse(body, config, reqPrng);

        if (result.isStream) {
          await streamGenerator(res, result.body, config, reqPrng);
        } else {
          json(res, 200, result.body);
        }
        return;
      }

      // ── 404 ──
      json(res, 404, { error: { message: `Not found: ${req.method} ${path}`, type: 'not_found' } });
    } catch (err) {
      console.error('Server error:', err);
      if (!res.headersSent) {
        json(res, 500, { error: { message: 'Internal server error', type: 'server_error' } });
      } else {
        res.end();
      }
    }
  });

  return server;
}
