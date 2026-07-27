/**
 * @verve-gant/llm-gateway — 入口
 * Mock HTTP 服务（Phase 1）。
 * 启动命令: pnpm --filter @verve-gant/llm-gateway start
 * 或: node packages/llm-gateway/src/index.mjs
 */

import { loadConfig, readMockConfigFile } from './config.mjs';
import { createMockServer } from './server.mjs';

const config = loadConfig();

const server = createMockServer(config);

server.listen(config.port, () => {
  const fileCfg = readMockConfigFile();
  console.log(`[llm-gateway] Mock server listening on :${config.port}`);
  console.log(`  OpenAI  : POST http://localhost:${config.port}/v1/chat/completions`);
  console.log(`  Anthropic: POST http://localhost:${config.port}/v1/messages`);
  console.log(`  Models  : GET  http://localhost:${config.port}/v1/models`);
  console.log(`  Cfg     : GET/POST http://localhost:${config.port}/v1/mock-config`);
  console.log(`  ConfigFile: ${fileCfg ? '已加载 mock-config.json' : '无 mock-config.json(用默认)'}`);
  console.log(`  Seed    : ${config.seed}`);
  console.log(`  TTFT    : ${config.ttft.min}-${config.ttft.max}ms`);
  console.log(`  Token   : ${config.tokenMs.min}-${config.tokenMs.max}ms/token`);
  console.log(`  Tool    : ${Math.round(config.toolProb * 100)}%`);
  console.log(`  Think   : ${Math.round(config.thinkProb * 100)}%`);
  console.log(`  MaxTokens: ${config.maxTokens}`);
});
