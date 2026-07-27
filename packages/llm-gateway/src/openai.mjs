/**
 * @verve-gant/llm-gateway — OpenAI 帧生成
 * 零运行时依赖，生成流式 / 非流式 OpenAI chat completion 响应。
 */

import { generateContent, createPrng } from './content.mjs';
import { pickTools, generateToolArgs } from './tools.mjs';

// ─── 辅助 ─────────────────────────────────────────────────────────────────

let requestCounter = 0;

function uid() {
  requestCounter++;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `chatcmpl-${ts}${rand}${requestCounter}`;
}

function estimateTokens(text) {
  // 粗略估计：1 token ≈ 2 CJK chars
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 2));
}

// ─── 流式生成器 ───────────────────────────────────────────────────────────

/**
 * 生成 OpenAI 流式响应 chunk（含 data: 前缀），每次 yield 一行或多行字符串。
 *
 * 支持：
 * - 普通文本流式（delta.content）
 * - 思考内容流式（delta.reasoning_content）
 * - 工具调用流式（delta.tool_calls，arguments 分片）
 *
 * @param {string} modelName
 * @param {{ tokens: string[], combined: string }} contentResult — generateContent 结果
 * @param {Array<{ name: string, args: object }>|null} toolResult — 工具调用列表，null 表示不触发
 * @param {string|null} thinkResult — 思考文本，null 表示不触发
 * @param {object} mockConfig
 * @param {() => number} prng
 * @yields {string} 要写入响应的完整行（含 data: 前缀）
 */
export function* generateOpenAIStream(modelName, contentResult, toolResult, thinkResult, mockConfig, prng) {
  const id = uid();
  const created = Math.floor(Date.now() / 1000);

  // ── 思考内容 ──
  if (thinkResult) {
    const thinkFragments = splitIntoFragments(thinkResult, 8 + Math.floor(prng() * 12));
    for (const frag of thinkFragments) {
      const chunk = {
        id,
        object: 'chat.completion.chunk',
        created,
        model: modelName,
        choices: [{
          index: 0,
          delta: { reasoning_content: frag },
          finish_reason: null,
        }],
      };
      yield `data: ${JSON.stringify(chunk)}\n\n`;
    }
  }

  // ── 工具调用 ──
  if (toolResult && toolResult.length > 0) {
    for (let ti = 0; ti < toolResult.length; ti++) {
      const tool = toolResult[ti];
      const argsJson = JSON.stringify(tool.args);

      // 1) 工具调用开始：声明 name + id
      const startChunk = {
        id,
        object: 'chat.completion.chunk',
        created,
        model: modelName,
        choices: [{
          index: 0,
          delta: {
            tool_calls: [{
              index: ti,
              id: `call_${uid().slice(-12)}`,
              type: 'function',
              function: {
                name: tool.name,
                arguments: '',
              },
            }],
          },
          finish_reason: null,
        }],
      };
      yield `data: ${JSON.stringify(startChunk)}\n\n`;

      // 2) arguments 分片
      if (argsJson.length > 0) {
        const argFragments = splitIntoFragments(argsJson, 4 + Math.floor(prng() * 8));
        for (const frag of argFragments) {
          const argChunk = {
            id,
            object: 'chat.completion.chunk',
            created,
            model: modelName,
            choices: [{
              index: 0,
              delta: {
                tool_calls: [{
                  index: ti,
                  function: { arguments: frag },
                }],
              },
              finish_reason: null,
            }],
          };
          yield `data: ${JSON.stringify(argChunk)}\n\n`;
        }
      }
    }

    // tool_calls 结束
    const doneChunk = {
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelName,
      choices: [{
        index: 0,
        delta: {},
        finish_reason: 'tool_calls',
      }],
    };
    yield `data: ${JSON.stringify(doneChunk)}\n\n`;
    yield 'data: [DONE]\n\n';
    return;
  }

  // ── 普通文本 ──
  const tokens = contentResult.tokens || [];
  if (tokens.length === 0) {
    // Fallback: 整段返回
    const fallback = contentResult.combined || '您好！有什么可以帮助您的？';
    const fallbackChunk = {
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelName,
      choices: [{
        index: 0,
        delta: { role: 'assistant', content: fallback },
        finish_reason: null,
      }],
    };
    yield `data: ${JSON.stringify(fallbackChunk)}\n\n`;
    const doneChunk = {
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelName,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    };
    yield `data: ${JSON.stringify(doneChunk)}\n\n`;
    yield 'data: [DONE]\n\n';
    return;
  }

  // 首 chunk 带 role
  const first = {
    id,
    object: 'chat.completion.chunk',
    created,
    model: modelName,
    choices: [{
      index: 0,
      delta: { role: 'assistant', content: tokens[0] },
      finish_reason: null,
    }],
  };
  yield `data: ${JSON.stringify(first)}\n\n`;

  // 后续 token
  for (let i = 1; i < tokens.length; i++) {
    const chunk = {
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelName,
      choices: [{
        index: 0,
        delta: { content: tokens[i] },
        finish_reason: null,
      }],
    };
    yield `data: ${JSON.stringify(chunk)}\n\n`;
  }

  // 结束
  const done = {
    id,
    object: 'chat.completion.chunk',
    created,
    model: modelName,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  };
  yield `data: ${JSON.stringify(done)}\n\n`;
  yield 'data: [DONE]\n\n';
}

/**
 * 生成非流式 OpenAI 响应。
 */
function generateOpenAIResponseSync(id, created, modelName, contentResult, toolResult, thinkResult, mockConfig, prng) {
  const promptTokens = 10 + Math.floor(prng() * 50);
  const completionTokens = contentResult ? estimateTokens(contentResult.combined) : (toolResult ? 20 : 5);

  if (toolResult && toolResult.length > 0) {
    return {
      id,
      object: 'chat.completion',
      created,
      model: modelName,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: null,
          tool_calls: toolResult.map(t => ({
            id: `call_${uid().slice(-12)}`,
            type: 'function',
            function: {
              name: t.name,
              arguments: JSON.stringify(t.args),
            },
          })),
        },
        finish_reason: 'tool_calls',
      }],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    };
  }

  // 普通文本
  const content = contentResult ? contentResult.combined : '';

  const message = {
    role: 'assistant',
    content,
  };
  // thinking goes into reasoning_content (not prepended to content)
  if (thinkResult) {
    message.reasoning_content = thinkResult;
  }

  return {
    id,
    object: 'chat.completion',
    created,
    model: modelName,
    choices: [{
      index: 0,
      message,
      finish_reason: 'stop',
    }],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

// ─── 主入口 ────────────────────────────────────────────────────────────────

/**
 * 解析请求并生成 OpenAI 格式响应。
 * @param {object} body — 请求体（含 stream / model / messages / tools 等）
 * @param {object} config — MockConfig
 * @param {() => number} prng — 外部传入的 PRNG
 * @returns {{ body: object|function, isStream: boolean }}
 *   body 为对象（非流式）或 generator（流式）
 */
export function generateOpenAIResponse(body, config, prng) {
  const modelName = body.model || 'mock-gpt';
  const isStream = body.stream === true || body.stream === 'true';
  const hasThinking = body.enable_thinking === true || body.thinking !== undefined;
  const hasTools = Array.isArray(body.tools) && body.tools.length > 0;

  // 额外创建子 PRNG 用于本次请求决策
  const localPrng = createPrng(Math.floor(prng() * 0x7fffffff));

  // 决定思考触发
  let thinkResult = null;
  if (hasThinking || localPrng() < config.thinkProb) {
    const thinkContent = generateContent(config, createPrng(Math.floor(localPrng() * 0x7fffffff)));
    thinkResult = thinkContent.combined;
  }

  // 决定工具调用
  let toolResult = null;
  const toolNames = pickTools(config, localPrng, hasTools ? body.tools : undefined);
  if (toolNames.length > 0) {
    toolResult = toolNames.map(name => ({
      name,
      args: generateToolArgs(name, createPrng(Math.floor(localPrng() * 0x7fffffff))),
    }));
  }

  // 生成文本内容（仅在无工具调用时）
  const contentResult = toolResult && toolResult.length > 0
    ? { tokens: [], combined: '' }
    : generateContent(config, createPrng(Math.floor(localPrng() * 0x7fffffff)));

  const id = uid();
  const created = Math.floor(Date.now() / 1000);

  if (isStream) {
    const gen = generateOpenAIStream(modelName, contentResult, toolResult, thinkResult, config, prng);
    return { body: gen, isStream: true };
  }

  const responseBody = generateOpenAIResponseSync(id, created, modelName, contentResult, toolResult, thinkResult, config, prng);
  return { body: responseBody, isStream: false };
}

// ─── 内部工具 ─────────────────────────────────────────────────────────────

/**
 * 将字符串切分为片段列表，用于模拟流式分片输出。
 * @param {string} str
 * @param {number} [chunkSize]
 * @returns {string[]}
 */
function splitIntoFragments(str, chunkSize) {
  if (!str) return [];
  const size = chunkSize || 5;
  const fragments = [];
  for (let i = 0; i < str.length; i += size) {
    fragments.push(str.slice(i, i + size));
  }
  return fragments;
}
