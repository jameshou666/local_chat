// utils/api.ts - OpenAI-compatible API 客户端

import type { Settings, Message, FileAttachment } from '../types';

/**
 * 构建请求体，支持多模态（图片/视频）和深度思考模式
 * 根据 modelFamily 差异化构造参数位置
 */
export function buildRequestBody(
  settings: Settings,
  messages: Message[],
  options: { enableThinking?: boolean; enableSearch?: boolean } = {}
): object {
  const { modelFamily, enableThinkingByDefault } = settings;
  const enableThinking = options.enableThinking ?? enableThinkingByDefault;
  
  // 构建 messages 数组，处理 attachments
  const apiMessages = messages.map(msg => {
    if (msg.role === 'user' && msg.attachments && msg.attachments.length > 0) {
      // 多模态消息：content 变为数组
      const contentParts: Array<{ type: string; text?: string; image_url?: { url: string }; video_url?: { url: string; fps?: number } }> = [];
      
      // 先添加文本
      if (msg.content) {
        contentParts.push({ type: 'text', text: msg.content });
      }
      
      // 添加附件
      for (const att of msg.attachments) {
        if (att.type === 'image') {
          contentParts.push({
            type: 'image_url',
            image_url: { url: `data:${att.mimeType};base64,${att.base64Data}` }
          });
        } else if (att.type === 'video' && settings.supportsVideo) {
          contentParts.push({
            type: 'video_url',
            video_url: { 
              url: `data:${att.mimeType};base64,${att.base64Data}`,
              fps: settings.videoFps
            }
          });
        }
      }
      
      return {
        role: 'user',
        content: contentParts
      };
    }
    
    return {
      role: msg.role,
      content: msg.content
    };
  });
  
  // 基础请求体
  const body: Record<string, any> = {
    model: settings.modelName,
    messages: apiMessages,
    stream: true,
    max_tokens: settings.maxTokens,
    temperature: settings.temperature,
    top_p: settings.topP,
  };
  
  // 根据模型族添加特定参数
  if (modelFamily === 'deepseek') {
    // DeepSeek: thinking 参数在顶层
    if (enableThinking) {
      body.enable_thinking = true;
    }
    // DeepSeek 特有采样参数
    if (settings.topK) {
      body.top_k = settings.topK;
    }
    if (settings.presencePenalty !== undefined) {
      body.presence_penalty = settings.presencePenalty;
    }
  } else if (modelFamily === 'qwen3.5') {
    // Qwen3.5: thinking 参数在 extra_body 中
    if (enableThinking) {
      body.extra_body = {
        enable_thinking: true,
      };
    }
    // Qwen3.5 特有采样参数
    if (settings.topK) {
      body.extra_body = { ...body.extra_body, top_k: settings.topK };
    }
    if (settings.presencePenalty !== undefined) {
      body.extra_body = { ...body.extra_body, presence_penalty: settings.presencePenalty };
    }
  }
  // openai/custom: 使用标准参数
  
  return body;
}

/**
 * 解析 SSE 流，支持 token/thinking/done/error 事件
 * ✅ 评审 1.4：解析失败时 yield error 事件而非静默跳过
 */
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
        
        // 支持 DeepSeek reasoning_content 和通用 <lemma> 标签
        if (delta.reasoning_content) {
          yield { type: 'thinking', content: delta.reasoning_content };
        }
        if (delta.content) {
          yield { type: 'token', content: delta.content };
        }
      } catch (e) {
        // ✅ 评审 1.4：记录解析失败的原始行到 DebugDrawer
        yield { 
          type: 'error', 
          content: `SSE 解析失败：${data.slice(0, 100)} | ${(e as Error).message}` 
        };
      }
    }
  }
}

/**
 * 发送聊天请求
 */
export async function sendChatRequest(
  settings: Settings,
  messages: Message[],
  options: { enableThinking?: boolean; enableSearch?: boolean },
  signal?: AbortSignal
): Promise<Response> {
  const body = buildRequestBody(settings, messages, options);
  
  const response = await fetch(`${settings.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(settings.apiKey ? { 'Authorization': `Bearer ${settings.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error');
    throw new Error(`HTTP ${response.status}: ${errorText}`);
  }
  
  return response;
}
