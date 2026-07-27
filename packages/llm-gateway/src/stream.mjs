/**
 * @verve-gant/llm-gateway — SSE 写入 + 延迟仿真
 * 零运行时依赖，仅使用内置 setTimeout / Promise。
 */

/**
 * 写入 SSE 格式帧。
 * @param {import('http').ServerResponse} res
 * @param {string|null} event 事件名（可选）
 * @param {string} data JSON 字符串
 */
export function writeSSE(res, event, data) {
  if (event) {
    res.write(`event: ${event}\n`);
  }
  res.write(`data: ${data}\n\n`);
}

/**
 * Promise 化 setTimeout，支持 AbortSignal 取消。
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      return reject(new DOMException('Aborted', 'AbortError'));
    }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    }
  });
}

/**
 * 基于 seed 确定本次请求的 TTFT 与 per-token 延迟。
 * @param {object} config — 含 ttft / tokenMs 范围
 * @param {function} prng — mulberry32 随机函数
 * @returns {{ ttftMs: number, tokenMs: number }}
 */
export function simulateDelay(config, prng) {
  const ttftMin = config.ttft.min;
  const ttftMax = config.ttft.max;
  const tokenMin = config.tokenMs.min;
  const tokenMax = config.tokenMs.max;

  const ttftMs = ttftMin + Math.floor(prng() * (ttftMax - ttftMin + 1));
  const tokenMs = tokenMin + Math.floor(prng() * (tokenMax - tokenMin + 1));

  return { ttftMs, tokenMs };
}
