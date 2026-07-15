import { Settings, Message } from '../types';

export function buildRequestBody(
  settings: Settings,
  messages: Message[],
  options: { enableThinking: boolean; enableSearch: boolean }
): object {
  const apiMessages: any[] = messages.map(m => {
    if (m.attachments?.length) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...m.attachments.map(a => ({
            type: 'image_url',
            image_url: { url: a.base64Data, detail: 'auto' }
          }))
        ]
      };
    }
    return { role: m.role, content: m.content };
  });

  if (options.enableSearch) {
    apiMessages.unshift({
      role: 'system',
      content: '在回答前，请先搜索并验证相关事实。如果无法获取搜索结果，请如实说明。'
    });
  }

  const extraParams: Record<string, any> = {};
  const isDeepSeek = settings.modelName.toLowerCase().includes('deepseek');
  if (options.enableThinking) {
    // Deep thinking ON
    if (isDeepSeek) {
      extraParams.enable_thinking = true;
    } else {
      apiMessages.unshift({
        role: 'system',
        content: '请进行深度思考，展示你的推理过程。在给出最终答案前，先逐步分析问题。'
      });
    }
  } else {
    // Deep thinking OFF — explicitly request no-thinking so models that support
    // a reasoning toggle (e.g. DeepSeek-R1, Qwen3) skip the reasoning phase entirely.
    if (isDeepSeek) {
      extraParams.enable_thinking = false;
    }
    // Also honor the common "thinking" param used by some Qwen3 / other backends.
    extraParams.thinking = false;
    extraParams.chat_template_kwargs = { enable_thinking: false };
  }

  return {
    model: settings.modelName,
    messages: apiMessages,
    stream: true,
    max_tokens: settings.maxTokens,
    temperature: settings.temperature,
    ...extraParams,
  };
}

export async function* parseSSEStream(
  response: Response
): AsyncGenerator<{ type: 'token' | 'thinking' | 'done' | 'error'; content: string }> {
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
        yield { type: 'done', content: '' };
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
      } catch {
        // Skip unparseable lines
      }
    }
  }
}

export async function testConnection(
  settings: Settings
): Promise<{ success: boolean; message: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

    const response = await fetch(`${settings.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.modelName,
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 10,
        stream: false,
      }),
    });

    if (response.ok) {
      return { success: true, message: `连接成功！模型: ${settings.modelName}` };
    }
    const err = await response.text();
    return { success: false, message: `HTTP ${response.status}: ${err.slice(0, 200)}` };
  } catch (e) {
    return { success: false, message: `连接失败: ${(e as Error).message}` };
  }
}
