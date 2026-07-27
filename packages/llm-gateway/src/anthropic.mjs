/**
 * @verve-gant/llm-gateway — Anthropic 帧生成
 * 零运行时依赖，生成流式 / 非流式 Anthropic Messages 响应。
 */

import { generateContent, createPrng } from './content.mjs';
import { pickTools, generateToolArgs } from './tools.mjs';

// ─── 辅助 ─────────────────────────────────────────────────────────────────

let requestCounter = 0;

function uid() {
  requestCounter++;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `msg_${ts}${rand}${requestCounter}`;
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 2));
}

// ─── 流式生成器 ───────────────────────────────────────────────────────────

/**
 * 生成 Anthropic 流式响应（SSE event 格式），每次 yield 完整的 event + data 块。
 *
 * 支持：
 * - 普通文本（text_delta）
 * - 思考块（thinking_delta）
 * - 工具调用（input_json_delta）
 *
 * @param {string} modelName
 * @param {{ tokens: string[], combined: string }} contentResult
 * @param {Array<{ name: string, args: object }>|null} toolResult
 * @param {string|null} thinkResult
 * @param {object} mockConfig
 * @param {() => number} prng
 * @yields {string} 完整 SSE 帧（含 event: 和 data: 行）
 */
export function* generateAnthropicStream(modelName, contentResult, toolResult, thinkResult, mockConfig, prng) {
  const msgId = uid();
  const promptTokens = 10 + Math.floor(prng() * 50);
  let outputTokens = 0;

  // message_start
  yield `event: message_start\ndata: ${JSON.stringify({
    type: 'message_start',
    message: {
      id: msgId,
      type: 'message',
      role: 'assistant',
      content: [],
      model: modelName,
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: promptTokens, output_tokens: 0 },
    },
  })}\n\n`;

  let blockIndex = 0;

  // ── 思考块 ──
  if (thinkResult) {
    // content_block_start (thinking)
    yield `event: content_block_start\ndata: ${JSON.stringify({
      type: 'content_block_start',
      index: blockIndex,
      content_block: { type: 'thinking', thinking: '' },
    })}\n\n`;

    const thinkFragments = splitIntoFragments(thinkResult, 8 + Math.floor(prng() * 12));
    for (const frag of thinkFragments) {
      outputTokens += estimateTokens(frag);
      yield `event: content_block_delta\ndata: ${JSON.stringify({
        type: 'content_block_delta',
        index: blockIndex,
        delta: { type: 'thinking_delta', thinking: frag },
      })}\n\n`;
    }

    // content_block_stop (thinking)
    yield `event: content_block_stop\ndata: ${JSON.stringify({
      type: 'content_block_stop',
      index: blockIndex,
    })}\n\n`;
    blockIndex++;
  }

  // ── 工具调用块 ──
  if (toolResult && toolResult.length > 0) {
    for (const tool of toolResult) {
      const toolUseId = `toolu_${uid().slice(4)}`;
      const argsJson = JSON.stringify(tool.args);

      // content_block_start (tool_use)
      yield `event: content_block_start\ndata: ${JSON.stringify({
        type: 'content_block_start',
        index: blockIndex,
        content_block: {
          type: 'tool_use',
          id: toolUseId,
          name: tool.name,
          input: {},
        },
      })}\n\n`;

      // input_json_delta — 分片
      if (argsJson.length > 0) {
        const argFragments = splitIntoFragments(argsJson, 4 + Math.floor(prng() * 8));
        for (const frag of argFragments) {
          outputTokens += estimateTokens(frag);
          yield `event: content_block_delta\ndata: ${JSON.stringify({
            type: 'content_block_delta',
            index: blockIndex,
            delta: { type: 'input_json_delta', partial_json: frag },
          })}\n\n`;
        }
      }

      // content_block_stop (tool_use)
      yield `event: content_block_stop\ndata: ${JSON.stringify({
        type: 'content_block_stop',
        index: blockIndex,
      })}\n\n`;
      blockIndex++;
    }

    // message_delta + message_stop (tool_use)
    outputTokens = Math.max(outputTokens, 10);
    yield `event: message_delta\ndata: ${JSON.stringify({
      type: 'message_delta',
      delta: { stop_reason: 'tool_use', stop_sequence: null },
      usage: { output_tokens: outputTokens },
    })}\n\n`;

    yield 'event: message_stop\ndata: {"type":"message_stop"}\n\n';
    return;
  }

  // ── 普通文本块 ──
  const tokens = contentResult.tokens || [];
  const combined = contentResult.combined || '';

  // content_block_start (text)
  yield `event: content_block_start\ndata: ${JSON.stringify({
    type: 'content_block_start',
    index: blockIndex,
    content_block: { type: 'text', text: '' },
  })}\n\n`;

  if (tokens.length === 0 && combined) {
    // 没有分 token 时整段发送
    outputTokens += estimateTokens(combined);
    yield `event: content_block_delta\ndata: ${JSON.stringify({
      type: 'content_block_delta',
      index: blockIndex,
      delta: { type: 'text_delta', text: combined },
    })}\n\n`;
  } else {
    for (const token of tokens) {
      outputTokens += estimateTokens(token);
      yield `event: content_block_delta\ndata: ${JSON.stringify({
        type: 'content_block_delta',
        index: blockIndex,
        delta: { type: 'text_delta', text: token },
      })}\n\n`;
    }
  }

  // content_block_stop (text)
  yield `event: content_block_stop\ndata: ${JSON.stringify({
    type: 'content_block_stop',
    index: blockIndex,
  })}\n\n`;

  // message_delta
  yield `event: message_delta\ndata: ${JSON.stringify({
    type: 'message_delta',
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: outputTokens },
  })}\n\n`;

  // message_stop
  yield 'event: message_stop\ndata: {"type":"message_stop"}\n\n';
}

/**
 * 生成非流式 Anthropic 响应。
 */
function generateAnthropicResponseSync(msgId, modelName, contentResult, toolResult, thinkResult, mockConfig, prng) {
  const promptTokens = 10 + Math.floor(prng() * 50);

  if (toolResult && toolResult.length > 0) {
    const content = [];
    if (thinkResult) {
      content.push({ type: 'thinking', thinking: thinkResult });
    }
    for (const tool of toolResult) {
      content.push({
        type: 'tool_use',
        id: `toolu_${uid().slice(4)}`,
        name: tool.name,
        input: tool.args,
      });
    }
    return {
      id: msgId,
      type: 'message',
      role: 'assistant',
      content,
      model: modelName,
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: {
        input_tokens: promptTokens,
        output_tokens: 20 + Math.floor(prng() * 30),
      },
    };
  }

  // 普通文本
  let text = contentResult ? contentResult.combined : '';
  if (thinkResult) {
    text = thinkResult + '\n\n' + text;
  }

  return {
    id: msgId,
    type: 'message',
    role: 'assistant',
    content: [{ type: 'text', text }],
    model: modelName,
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: promptTokens,
      output_tokens: estimateTokens(text),
    },
  };
}

// ─── 主入口 ────────────────────────────────────────────────────────────────

/**
 * 解析请求并生成 Anthropic 格式响应。
 * @param {object} body — 请求体（含 model / messages / stream / tools / enable_thinking 等）
 * @param {object} config — MockConfig
 * @param {() => number} prng — 外部传入的 PRNG
 * @returns {{ body: object|function, isStream: boolean }}
 */
export function generateAnthropicResponse(body, config, prng) {
  const modelName = body.model || 'mock-claude';
  const isStream = body.stream === true || body.stream === 'true';
  const hasThinking = body.enable_thinking === true || body.thinking !== undefined;
  const hasTools = Array.isArray(body.tools) && body.tools.length > 0;

  const localPrng = createPrng(Math.floor(prng() * 0x7fffffff));

  // 决定思考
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

  if (isStream) {
    const gen = generateAnthropicStream(modelName, contentResult, toolResult, thinkResult, config, prng);
    return { body: gen, isStream: true };
  }

  const msgId = uid();
  const responseBody = generateAnthropicResponseSync(msgId, modelName, contentResult, toolResult, thinkResult, config, prng);
  return { body: responseBody, isStream: false };
}

// ─── 内部工具 ─────────────────────────────────────────────────────────────

function splitIntoFragments(str, chunkSize) {
  if (!str) return [];
  const size = chunkSize || 5;
  const fragments = [];
  for (let i = 0; i < str.length; i += size) {
    fragments.push(str.slice(i, i + size));
  }
  return fragments;
}
