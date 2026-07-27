/**
 * @verve-gant/llm-gateway — 工具定义与随机工具调用生成
 * 零运行时依赖。
 */

import { WORD_BANK, pick } from './content.mjs';

// ─── 内置工具定义 ─────────────────────────────────────────────────────────

/**
 * 内置工具 function schema（OpenAI format）。
 * @returns {object[]}
 */
export function getBuiltinTools() {
  return [
    {
      type: 'function',
      function: {
        name: 'get_weather',
        description: '获取指定地点的当前天气信息',
        parameters: {
          type: 'object',
          properties: {
            location: {
              type: 'string',
              description: '城市名称，例如 Beijing, Tokyo, London',
            },
            unit: {
              type: 'string',
              enum: ['celsius', 'fahrenheit'],
              description: '温度单位',
            },
          },
          required: ['location', 'unit'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_web',
        description: '搜索互联网获取最新信息',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: '搜索关键词',
            },
            max_results: {
              type: 'number',
              description: '返回结果数量',
              default: 5,
            },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'run_calc',
        description: '执行数学计算',
        parameters: {
          type: 'object',
          properties: {
            expression: {
              type: 'string',
              description: '数学表达式，例如 2 + 2 * 3',
            },
          },
          required: ['expression'],
        },
      },
    },
  ];
}

// ─── 随机参数生成 ────────────────────────────────────────────────────────

const LOCATIONS = [
  'Beijing', 'Shanghai', 'Tokyo', 'London', 'New York',
  'Paris', 'Berlin', 'Sydney', 'Seoul', 'Singapore',
];
const SEARCH_QUERIES = [
  'latest AI research papers 2024',
  'machine learning best practices',
  'cloud computing trends',
  'deep learning frameworks comparison',
  'natural language processing tutorials',
  'data engineering tools',
  'software architecture patterns',
  'cybersecurity best practices',
];
const EXPRESSIONS = [
  '2 + 2 * 3',
  '(15 + 7) * 2',
  'sqrt(144)',
  'sin(pi/2)',
  'log10(1000)',
  '2^10',
  '100 / 3',
  '(a + b)^2',
];

/**
 * 为指定工具生成随机参数。
 * @param {string} toolName
 * @param {() => number} prng
 * @returns {object}
 */
export function generateToolArgs(toolName, prng) {
  switch (toolName) {
    case 'get_weather':
      return {
        location: LOCATIONS[Math.floor(prng() * LOCATIONS.length)],
        unit: prng() < 0.7 ? 'celsius' : 'fahrenheit',
      };
    case 'search_web':
      return {
        query: SEARCH_QUERIES[Math.floor(prng() * SEARCH_QUERIES.length)],
        max_results: 3 + Math.floor(prng() * 8), // 3-10
      };
    case 'run_calc':
      return {
        expression: EXPRESSIONS[Math.floor(prng() * EXPRESSIONS.length)],
      };
    default:
      return {};
  }
}

// ─── JSON Schema 启发式填充 ─────────────────────────────────────────────

/**
 * 根据 JSON Schema 定义生成随机参数对象。
 * 支持 string / number / boolean / array / object / enum。
 * @param {object} schema — JSON Schema 对象
 * @param {() => number} prng
 * @returns {any}
 */
// 占位符词库键(供 string 参数取词):仅取简单词汇,排除 code/mermaid/katex 等模板片段。
const STRING_WORD_BANK_KEYS = [
  'topics', 'concepts', 'aspects', 'fields', 'factors',
  'simpleDefs', 'analogies', 'values', 'relateds', 'nextTopics', 'items', 'actions',
].filter(k => Array.isArray(WORD_BANK[k]) && WORD_BANK[k].length > 0);

/** 从字符串词库随机取一词;词库不可用时回退 value_<rand>。 */
function pickWordFromBank(prng) {
  if (STRING_WORD_BANK_KEYS.length > 0) {
    const bank = WORD_BANK[STRING_WORD_BANK_KEYS[Math.floor(prng() * STRING_WORD_BANK_KEYS.length)]];
    return pick(bank, prng);
  }
  return `value_${Math.floor(prng() * 1000)}`;
}

export function generateToolArgsFromSchema(schema, prng) {
  if (!schema) return {};

  const result = {};
  const props = schema.properties || {};
  const required = new Set(schema.required || []);

  for (const [key, prop] of Object.entries(props)) {
    // 非必填且有 50% 概率跳过
    if (!required.has(key) && prng() < 0.5) continue;

    // enum:从枚举值列表随机选一项(可出现在任意 type 上,优先处理)
    if (Array.isArray(prop.enum) && prop.enum.length > 0) {
      result[key] = prop.enum[Math.floor(prng() * prop.enum.length)];
      continue;
    }

    switch (prop.type) {
      case 'string': {
        // 优先从占位符词库随机取词(仅字符串词库);词库为空时回退 value_<rand>
        result[key] = pickWordFromBank(prng);
        break;
      }
      case 'number':
      case 'integer': {
        // 按 minimum/maximum 区间随机;无区间则 0–1000
        const hasMin = typeof prop.minimum === 'number';
        const hasMax = typeof prop.maximum === 'number';
        let min = hasMin ? prop.minimum : 0;
        let max = hasMax ? prop.maximum : 1000;
        if (min > max) max = min; // 防御:schema 写反
        let val = min + Math.floor(prng() * (max - min + 1));
        if (prop.type === 'integer') val = Math.trunc(val);
        result[key] = val;
        break;
      }
      case 'boolean':
        result[key] = prng() < 0.5;
        break;
      case 'array': {
        // 随机 1–5 个元素(元素按 items 递归填充)
        const len = 1 + Math.floor(prng() * 5);
        const itemSchema = prop.items || {};
        const arr = [];
        for (let i = 0; i < len; i++) {
          // items 为对象 schema(有 properties)时递归填充对象;
          // 否则按 items.type 生成标量(string 取词库,number 取区间,boolean 随机)
          if (itemSchema.properties) {
            arr.push(generateToolArgsFromSchema(itemSchema, prng));
          } else if (Array.isArray(itemSchema.enum) && itemSchema.enum.length > 0) {
            arr.push(itemSchema.enum[Math.floor(prng() * itemSchema.enum.length)]);
          } else if (itemSchema.type === 'number' || itemSchema.type === 'integer') {
            const hasMin = typeof itemSchema.minimum === 'number';
            const hasMax = typeof itemSchema.maximum === 'number';
            let min = hasMin ? itemSchema.minimum : 0;
            let max = hasMax ? itemSchema.maximum : 1000;
            if (min > max) max = min;
            arr.push(Math.trunc(min + Math.floor(prng() * (max - min + 1))));
          } else if (itemSchema.type === 'boolean') {
            arr.push(prng() < 0.5);
          } else {
            // string 或无 type:从词库取词(回退 value_<rand>)
            arr.push(pickWordFromBank(prng));
          }
        }
        result[key] = arr;
        break;
      }
      case 'object':
        // 递归填充 properties 必填字段
        result[key] = generateToolArgsFromSchema(prop, prng);
        break;
      default:
        result[key] = null;
    }
  }
  return result;
}

// ─── 概率判定 ────────────────────────────────────────────────────────────

/**
 * 按 toolProb 概率判定是否触发工具调用。
 * @param {object} config — 含 toolProb
 * @param {() => number} prng
 * @returns {boolean}
 */
export function shouldTriggerToolCall(config, prng) {
  return prng() < config.toolProb;
}

/**
 * 决定是否触发工具调用，返回工具名列表（空数组表示不触发）。
 * @param {object} config
 * @param {() => number} prng
 * @param {object[]} [requestTools] — 请求中携带的工具定义（可选）
 * @returns {string[]}
 */
export function pickTools(config, prng, requestTools) {
  if (!shouldTriggerToolCall(config, prng)) return [];

  const tools = requestTools && requestTools.length > 0
    ? requestTools
    : getBuiltinTools();

  // 随机选 1~3 个工具
  const count = 1 + Math.floor(prng() * Math.min(tools.length, 3));
  const shuffled = [...tools].sort(() => prng() - 0.5);
  return shuffled.slice(0, count).map(t => {
    // 兼容 OpenAI 格式和 Anthropic 格式
    return t.function ? t.function.name : t.name;
  });
}
