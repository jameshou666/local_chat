/**
 * 前端工具循环 + 内置 host 工具注册表(Phase 1)。
 *
 * Phase 1 在浏览器内模拟执行内置 host 工具(time/http_fetch/web_search/file_io),
 * 把结果回传并续写,用于验证"执行→回传→续写"循环管线。真实工具/Skill 工具
 * (skill__ 前缀)留到 Phase 2 服务端执行。
 *
 * 见 docs/IMPLEMENTATION_CN.md §4.1 / §4.2。
 */
import type { ToolCall, ToolResult } from '../types';

/** 工具循环软上限(轮)。防止死循环:Mock 工具参数随机、无"任务完成"判断,
 * 不加限制会无限续写。真实模型极少触发。如需调整改此常量。
 * 见 IMPLEMENTATION §4.2 步骤 6 / TEST_CN TC2-01。 */
export const MAX_TOOL_LOOP = 5;

/** 达到循环上限时附加到 assistant 消息 content 末尾的可见标记。 */
export const TOOL_LOOP_LIMIT_MARKER = '已达工具循环上限(5 轮)';

// ── Host tool simulation (Phase 1: browser-only mock) ──────────────
// These simulate tool execution in the browser. No backend required.

function simulateHostTool(tc: ToolCall): ToolResult {
  const name = tc.name;
  const args = tc.parsedArguments || {};

  switch (name) {
    case 'time': {
      const now = new Date();
      return {
        toolCallId: tc.id,
        name,
        content: JSON.stringify({
          currentTime: now.toISOString(),
          unixTimestamp: Math.floor(now.getTime() / 1000),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      };
    }

    case 'http_fetch': {
      const url = (args as any).url || 'unknown';
      return {
        toolCallId: tc.id,
        name,
        content: JSON.stringify({
          status: 200,
          headers: { 'content-type': 'text/html' },
          body: `<模拟响应> 已拦截 URL: ${url} (Phase 1 前端模拟)`,
          truncated: true,
        }),
      };
    }

    case 'web_search': {
      const query = (args as any).query || 'unknown';
      return {
        toolCallId: tc.id,
        name,
        content: JSON.stringify({
          query,
          results: [
            { title: `模拟结果: ${query}`, url: 'https://example.com', snippet: `这是关于"${query}"的模拟搜索结果。(Phase 1 前端模拟)` },
          ],
          totalResults: 1,
        }),
      };
    }

    case 'file_io': {
      const operation = (args as any).operation || 'read';
      const path = (args as any).path || '/unknown';
      return {
        toolCallId: tc.id,
        name,
        content: JSON.stringify({
          operation,
          path,
          status: 'ok',
          message: `Phase 1 前端模拟: ${operation} ${path} (浏览器沙箱中不可用)`,
        }),
      };
    }

    default: {
      // Unknown host tool — return a default mock
      return {
        toolCallId: tc.id,
        name,
        content: JSON.stringify({
          status: 'simulated',
          message: `Phase 1 前端模拟: 未识别的工具 "${name}"`,
        }),
      };
    }
  }
}

/** Execute a batch of tool calls. Handles both host tools and skill__ tools. */
export async function executeToolCalls(toolCalls: ToolCall[]): Promise<ToolResult[]> {
  return toolCalls.map(tc => {
    // skill__ prefix tools: Phase 1 boundary, return placeholder
    if (tc.name.startsWith('skill__')) {
      return {
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({ status: 'skipped', message: 'Phase 1 边界: Skill 工具未实现' }),
        isError: false,
      };
    }
    return simulateHostTool(tc);
  });
}
