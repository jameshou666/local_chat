// ──────────────────────────────────────────────────────
// Anthropic provider — buildAnthropicBody, parseAnthropicSSE, testAnthropicConnection
// ──────────────────────────────────────────────────────

import type { ModelProfile, Message, StreamEvent } from './types.js';
import { buildApiUrl } from './types.js';

// ── Request body construction ────────────────────────
export function buildAnthropicBody(
  profile: ModelProfile,
  messages: Message[],
  opts: { enableThinking: boolean; enableSearch: boolean },
): Record<string, unknown> {
  // 1. Extract system messages from the messages array (they go to top-level "system").
  const systemParts: string[] = [];
  const apiMessages: any[] = [];

  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content);
      continue;
    }

    // Tool result messages for Anthropic
    if (m.role === 'tool') {
      apiMessages.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: m.tool_call_id || '',
            content: m.content,
          },
        ],
      });
      continue;
    }

    // Assistant messages with tool_calls
    if (m.role === 'assistant' && m.toolCalls?.length) {
      const content: any[] = [];
      if (m.content) content.push({ type: 'text' as const, text: m.content });
      for (const tc of m.toolCalls) {
        content.push({
          type: 'tool_use' as const,
          id: tc.id,
          name: tc.name,
          input: tc.parsedArguments || (tc.rawArguments ? JSON.parse(tc.rawArguments) : {}),
        });
      }
      apiMessages.push({ role: m.role, content });
      continue;
    }

    // Convert attachments to Anthropic multi-modal format
    if (m.attachments?.length) {
      const content: any[] = [];
      if (m.content) content.push({ type: 'text' as const, text: m.content });
      for (const att of m.attachments) {
        if (att.type === 'image') {
          const mediaType = att.mimeType || 'image/png';
          content.push({
            type: 'image' as const,
            source: { type: 'base64' as const, media_type: mediaType, data: att.base64Data },
          });
        }
      }
      apiMessages.push({ role: m.role, content });
    } else {
      apiMessages.push({ role: m.role, content: m.content });
    }
  }

  // Inject search prompt into system if enabled
  if (opts.enableSearch) {
    systemParts.push('在回答前，请先搜索并验证相关事实。如果无法获取搜索结果，请如实说明。');
  }

  const body: Record<string, unknown> = {
    model: profile.modelName,
    max_tokens: profile.maxTokens, // Anthropic hard-requires max_tokens
    messages: apiMessages,
    stream: true,
  };
  // temperature/top_p omitted when "follow default" is enabled
  if (profile.useTemperature) body.temperature = profile.temperature;
  if (profile.useTopP) body.top_p = profile.topP;

  // Guard: messages array must not be empty (Anthropic API requirement)
  if (apiMessages.length === 0) {
    apiMessages.push({ role: 'user', content: '(empty prompt)' });
  }

  if (systemParts.length > 0) {
    body.system = systemParts.join('\n\n');
  }

  if (opts.enableThinking) {
    body.thinking = { type: 'enabled', budget_tokens: Math.min(profile.maxTokens, 32000) };
  }

  return body;
}

// ── Anthropic SSE event stream parser ────────────────
export async function* parseAnthropicSSE(
  response: Response,
): AsyncGenerator<StreamEvent> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  // Track tool-call blocks by content-block index for incremental argument delivery
  const toolBlocks = new Map<number, { id: string; name: string; rawArgs: string }>();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop()!;

    let eventType = '';
    for (const line of lines) {
      if (line.startsWith('event: ')) {
        eventType = line.slice(7).trim();
        continue;
      }
      if (line.startsWith('data: ')) {
        const data = line.slice(6).trim();
        if (!data) continue;

        try {
          const parsed = JSON.parse(data);

          switch (eventType) {
            case 'message_start':
              // Initialization — nothing to emit to UI
              break;

            case 'content_block_start': {
              const block = parsed.content_block;
              if (block?.type === 'thinking') {
                // thinking block start — thinking content starts empty
              } else if (block?.type === 'tool_use') {
                toolBlocks.set(parsed.index, {
                  id: block.id,
                  name: block.name,
                  rawArgs: '',
                });
                yield { type: 'tool_call', toolCall: { index: parsed.index, id: block.id, name: block.name } };
              }
              break;
            }

            case 'content_block_delta': {
              const delta = parsed.delta;
              if (delta?.type === 'text_delta') {
                yield { type: 'token', content: delta.text };
              } else if (delta?.type === 'thinking_delta') {
                yield { type: 'thinking', content: delta.thinking };
              } else if (delta?.type === 'input_json_delta') {
                const idx = parsed.index;
                const block = toolBlocks.get(idx);
                if (block) {
                  block.rawArgs += delta.partial_json || '';
                  yield { type: 'tool_call', toolCall: { index: idx, argumentsDelta: delta.partial_json || '' } };
                }
              }
              break;
            }

            case 'content_block_stop':
              // Not actionable for streaming events — the accumulated data has already been emitted
              break;

            case 'message_delta':
              // delta.stop_reason: "end_turn" | "tool_use" — informational
              break;

            case 'message_stop':
              yield { type: 'done' };
              return;

            case 'error':
              yield { type: 'error', content: parsed.error?.message || JSON.stringify(parsed.error) };
              break;
          }
        } catch {
          // skip unparseable lines
        }

        eventType = '';
      }
    }
  }
}

// ── Test connection ─────────────────────────────────
/**
 * Test Anthropic connectivity by sending a minimal non-streaming request.
 * Uses the /v1/messages endpoint.
 */
export async function testAnthropicConnection(
  profile: ModelProfile,
): Promise<{ success: boolean; message: string }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    };
    if (profile.apiKey) headers['x-api-key'] = profile.apiKey;

    const url = buildApiUrl(profile.baseUrl, 'messages');
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: profile.modelName,
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Hi' }],
        stream: false,
      }),
    });

    if (response.ok) {
      return { success: true, message: `连接成功！模型: ${profile.modelName}` };
    }
    const err = await response.text();
    return { success: false, message: `Anthropic HTTP ${response.status}: ${err.slice(0, 200)}` };
  } catch (e) {
    return { success: false, message: classifyAnthropicConnError(e) };
  }
}

/** 同 openai.ts:classifyConnError,把 fetch 异常分类成可读提示。 */
function classifyAnthropicConnError(e: unknown): string {
  const msg = (e instanceof Error) ? e.message : String(e);
  const looksLikeNetwork = /^(Failed to fetch|NetworkError|Load failed|Network request failed)/i.test(msg)
    || (e instanceof TypeError);
  if (looksLikeNetwork) {
    return `无法连接(网络/CORS):${msg}。常见原因:① URL 不可达或端口错;② 浏览器跨域被拦(真实 API 多不放开 CORS)。建议:用同源反代(见 DEPLOYMENT §4.3),或先用本地 Mock(baseUrl http://localhost:8787/v1)验证流程。`;
  }
  return `连接失败: ${msg}`;
}
