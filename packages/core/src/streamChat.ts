// ──────────────────────────────────────────────────────
// streamChat — unified dispatch by profile.protocol
// ──────────────────────────────────────────────────────

import type { ModelProfile, Message, StreamEvent, StreamOptions } from './types.js';
import { buildApiUrl } from './types.js';
import { buildRequestBody, parseSSEStream } from './openai.js';
import { buildAnthropicBody, parseAnthropicSSE } from './anthropic.js';

/**
 * Stream a chat completion, dispatching to the correct provider
 * based on `profile.protocol`.
 *
 * @param profile  — the active model profile
 * @param messages — full message history (system messages included; Anthropic provider
 *                   extracts them to the top-level `system` field automatically)
 * @param opts     — streaming options + AbortSignal
 */
export async function* streamChat(
  profile: ModelProfile,
  messages: Message[],
  opts: StreamOptions,
): AsyncGenerator<StreamEvent> {
  const isOpenAI = profile.protocol === 'openai';

  // 1. Build request body
  const body = isOpenAI
    ? buildRequestBody(profile, messages, opts)
    : buildAnthropicBody(profile, messages, opts);

  // 2. Set headers
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (isOpenAI) {
    const path = buildApiUrl(profile.baseUrl, 'chat/completions');
    if (profile.apiKey) headers.Authorization = `Bearer ${profile.apiKey}`;

    const response = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: opts.signal,
    });

    if (!response.ok) {
      const err = await response.text().catch(() => '');
      yield { type: 'error', content: `OpenAI HTTP ${response.status}: ${err.slice(0, 300)}` };
      return;
    }

    yield* parseSSEStream(response);
  } else {
    const path = buildApiUrl(profile.baseUrl, 'messages');
    headers['anthropic-version'] = '2023-06-01';
    if (profile.apiKey) headers['x-api-key'] = profile.apiKey;

    const response = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: opts.signal,
    });

    if (!response.ok) {
      const err = await response.text().catch(() => '');
      yield { type: 'error', content: `Anthropic HTTP ${response.status}: ${err.slice(0, 300)}` };
      return;
    }

    yield* parseAnthropicSSE(response);
  }
}
