// ──────────────────────────────────────────────────────
// OpenAI provider — buildRequestBody, parseSSEStream, testOpenAIConnection
// All functions take a single ModelProfile (not Settings).
// ──────────────────────────────────────────────────────

import type { ModelProfile, Message, StreamEvent, ToolCallDelta } from './types.js';
import { buildApiUrl } from './types.js';

// ── Request body construction ────────────────────────
export function buildRequestBody(
  profile: ModelProfile,
  messages: Message[],
  opts: { enableThinking: boolean; enableSearch: boolean },
): Record<string, unknown> {
  const apiMessages: any[] = messages.map(m => {
    // Tool role messages: include tool_call_id for OpenAI
    if (m.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: m.tool_call_id || '',
        content: m.content,
      };
    }

    // Assistant messages with tool_calls
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: tc.parsedArguments ? JSON.stringify(tc.parsedArguments) : tc.rawArguments,
          },
        })),
      };
    }

    if (m.attachments?.length) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...m.attachments.map(a => ({
            type: 'image_url',
            image_url: { url: a.base64Data, detail: 'auto' } as const,
          })),
        ],
      };
    }
    return { role: m.role, content: m.content };
  });

  if (opts.enableSearch) {
    apiMessages.unshift({
      role: 'system',
      content: '在回答前，请先搜索并验证相关事实。如果无法获取搜索结果，请如实说明。',
    });
  }

  const extraParams: Record<string, unknown> = {};
  const modelLower = profile.modelName.toLowerCase();
  const isDeepSeek = modelLower.includes('deepseek');

  if (opts.enableThinking) {
    if (isDeepSeek) {
      extraParams.enable_thinking = true;
    } else {
      apiMessages.unshift({
        role: 'system',
        content: '请进行深度思考，展示你的推理过程。在给出最终答案前，先逐步分析问题。',
      });
    }
  } else {
    if (isDeepSeek) {
      extraParams.enable_thinking = false;
    }
    extraParams.thinking = false;
    extraParams.chat_template_kwargs = { enable_thinking: false };
  }

  const body: Record<string, unknown> = {
    model: profile.modelName,
    messages: apiMessages,
    stream: true,
    ...extraParams,
  };
  // Only include sampling params when user opted to set them (not "follow default")
  if (profile.useMaxTokens) body.max_tokens = profile.maxTokens;
  if (profile.useTemperature) body.temperature = profile.temperature;
  if (profile.useTopP) body.top_p = profile.topP;
  return body;
}

// ── SSE stream parser → StreamEvent async generator ──
export async function* parseSSEStream(
  response: Response,
): AsyncGenerator<StreamEvent> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop()!;

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();

      if (data === '[DONE]') {
        yield { type: 'done' };
        return;
      }

      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) continue;

        if (delta.reasoning_content) {
          yield { type: 'thinking', content: delta.reasoning_content };
        }
        if (delta.content) {
          yield { type: 'token', content: delta.content };
        }
        // tool_calls delta: each chunk emits a tool_call event for one index
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const tcd: ToolCallDelta = { index: tc.index };
            if (tc.id) tcd.id = tc.id;
            if (tc.function?.name) tcd.name = tc.function.name;
            if (tc.function?.arguments) tcd.argumentsDelta = tc.function.arguments;
            yield { type: 'tool_call', toolCall: tcd };
          }
        }
      } catch {
        // skip unparseable lines
      }
    }
  }
}

// ── Test connection ─────────────────────────────────
export async function testOpenAIConnection(
  profile: ModelProfile,
): Promise<{ success: boolean; message: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (profile.apiKey) headers.Authorization = `Bearer ${profile.apiKey}`;

    const url = buildApiUrl(profile.baseUrl, 'chat/completions');
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: profile.modelName,
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 10,
        stream: false,
      }),
    });

    if (response.ok) {
      return { success: true, message: `连接成功！模型: ${profile.modelName}` };
    }
    const err = await response.text();
    return { success: false, message: `HTTP ${response.status}: ${err.slice(0, 200)}` };
  } catch (e) {
    return { success: false, message: classifyConnError(e) };
  }
}

/**
 * 把 fetch 抛出的异常分类成可读提示。浏览器对真实远程 API 的跨域请求常因
 * CORS 被拦而抛 TypeError("Failed to fetch"),这里给出明确建议。
 */
function classifyConnError(e: unknown): string {
  const msg = (e instanceof Error) ? e.message : String(e);
  // 浏览器 fetch 失败:TypeError("Failed to fetch") / "NetworkError" / "Load failed"
  const looksLikeNetwork = /^(Failed to fetch|NetworkError|Load failed|Network request failed)/i.test(msg)
    || (e instanceof TypeError);
  if (looksLikeNetwork) {
    return `无法连接(网络/CORS):${msg}。常见原因:① URL 不可达或端口错;② 浏览器跨域被拦(真实 API 多不放开 CORS)。建议:用同源反代(见 DEPLOYMENT §4.3),或先用本地 Mock(baseUrl http://localhost:8787/v1)验证流程。`;
  }
  return `连接失败: ${msg}`;
}
