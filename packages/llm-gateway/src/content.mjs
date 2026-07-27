/**
 * @verve-gant/llm-gateway — 随机内容生成 + mulberry32 PRNG
 * 零运行时依赖。
 */

// ─── mulberry32 PRNG ─────────────────────────────────────────────────────────

/**
 * 创建 mulberry32 种子化 PRNG。
 * @param {number} seed 32 位无符号整数
 * @returns {() => number} 返回 [0, 1) 浮点数
 */
export function createPrng(seed) {
  let s = seed >>> 0;
  return function mulberry32() {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── 词库 ────────────────────────────────────────────────────────────────────

// 导出给 tools.mjs 复用(工具参数 string 填充时从此词库取词)
export const WORD_BANK = {
  topics: [
    '人工智能', '机器学习', '深度学习', '自然语言处理', '计算机视觉',
    '强化学习', '数据挖掘', '大语言模型', '知识图谱', '神经网络',
    '云计算', '边缘计算', '区块链', '物联网', '量子计算',
    '微服务架构', '容器化部署', '持续集成', '数据湖', '特征工程',
  ],
  concepts: [
    '数据处理', '模式识别', '特征提取', '参数优化', '分布式计算',
    '信息检索', '语义理解', '自主学习', '迁移学习', '联邦学习',
    '异常检测', '时序分析', '图计算', '流处理', '批处理',
  ],
  aspects: [
    '算法设计', '数据质量', '计算效率', '模型泛化', '系统架构',
    '用户体验', '安全隐私', '可解释性', '可扩展性', '容错机制',
    '监控告警', '自动化运维', '成本控制', '性能调优', '资源调度',
  ],
  fields: [
    '医疗健康', '金融科技', '智能制造', '自动驾驶', '在线教育',
    '科学研究', '电子商务', '社交媒体', '智慧城市', '农业科技',
    '网络安全', '游戏开发', '影视娱乐', '物流运输', '能源管理',
  ],
  factors: [
    '数据规模', '计算资源', '算法优化', '人才储备', '政策支持',
    '市场需求', '技术成熟度', '安全合规', '成本效益', '生态系统',
    '标准化程度', '可维护性', '社区活跃度', '文档完善度', '硬件支持',
  ],
  simpleDefs: [
    '一种基于数据的智能计算方法',
    '一种模拟人类认知的技术路径',
    '一种自动化决策的算法体系',
    '一种从经验中学习的技术方案',
    '一种处理复杂问题的系统方法',
    '一种优化目标函数的数学框架',
  ],
  analogies: [
    '像一个不断学习的学徒，在实践中成长',
    '如同人类的认知过程，从感知到理解',
    '类似于大脑的神经网络，层层递进处理信息',
    '好比一个自动化的工作流程，减少人工干预',
    '就像一位经验丰富的专家，能够快速判断',
    '如同搭建积木的过程，逐步构建复杂系统',
  ],
  values: [
    '提高效率、降低成本',
    '实现智能化转型',
    '推动技术创新突破',
    '优化决策过程',
    '提升用户体验',
    '释放数据价值',
    '加速科研进程',
    '赋能业务增长',
  ],
  relateds: [
    '数据处理流程', '模型训练方法', '评估指标体系', '部署运维策略',
    '数据治理框架', '版本管理规范', '测试验证流程', '安全防护机制',
    '监控告警系统', '日志采集分析', '缓存策略设计', '负载均衡方案',
  ],
  nextTopics: [
    '具体实现方案', '性能优化方法', '实际应用案例', '未来发展趋势',
    '架构设计原则', '最佳实践指南', '常见问题排查', '进阶学习路径',
    '与传统方案的对比', '多场景适配策略',
  ],
  items: [
    '数据分析', '模型训练', '部署上线', '监控反馈',
    '数据采集', '特征工程', '算法选型', '效果评估',
    '持续优化', '自动化流程', 'A/B 测试', '灰度发布',
    '性能压测', '容量规划', '故障恢复', '安全审计',
  ],
  actions: [
    '收集数据', '清洗数据', '构建模型', '训练模型',
    '评估效果', '优化参数', '部署服务', '监控运行',
    '分析结果', '迭代改进', '自动化测试', '持续交付',
    '容量评估', '安全扫描', '性能调优', '文档沉淀',
  ],
  codeSnippets: [
    {
      lang: 'python',
      code: `def train_model(X, y, epochs=100):\n    model = Sequential()\n    model.add(Dense(64, activation='relu'))\n    model.add(Dense(1, activation='sigmoid'))\n    model.compile(loss='binary_crossentropy')\n    return model.fit(X, y, epochs=epochs)`,
    },
    {
      lang: 'javascript',
      code: `async function fetchData(url) {\n  const response = await fetch(url);\n  if (!response.ok) {\n    throw new Error('Request failed');\n  }\n  return response.json();\n}`,
    },
    {
      lang: 'python',
      code: `import numpy as np\nfrom sklearn.cluster import KMeans\n\nX = np.random.randn(100, 2)\nkmeans = KMeans(n_clusters=3)\nkmeans.fit(X)\nlabels = kmeans.predict(X)`,
    },
    {
      lang: 'bash',
      code: `docker build -t my-service:latest .\ndocker run -d -p 8080:80 \\\n  --name my-service \\\n  --restart always \\\n  my-service:latest`,
    },
    {
      lang: 'python',
      code: `class AttentionLayer(Layer):\n    def __init__(self, **kwargs):\n        super().__init__(**kwargs)\n\n    def call(self, inputs):\n        score = tf.matmul(inputs, inputs, transpose_b=True)\n        weights = tf.nn.softmax(score)\n        return tf.matmul(weights, inputs)`,
    },
  ],
  tableExamples: [
    {
      header: ['算法', '准确率', '训练时间', '内存占用'],
      rows: [
        ['决策树', '85.2%', '12s', '256MB'],
        ['随机森林', '91.6%', '45s', '512MB'],
        ['XGBoost', '93.1%', '30s', '384MB'],
        ['神经网络', '95.8%', '120s', '1GB'],
      ],
    },
    {
      header: ['指标', 'Q1', 'Q2', 'Q3', 'Q4'],
      rows: [
        ['响应时间(ms)', '120', '95', '88', '76'],
        ['吞吐量(rps)', '1500', '2100', '2800', '3500'],
        ['错误率(%)', '0.5', '0.3', '0.2', '0.1'],
        ['CPU 使用率(%)', '65', '58', '52', '48'],
      ],
    },
  ],
  mermaidExamples: [
    `graph TD\n    A[数据采集] --> B[数据清洗]\n    B --> C[特征工程]\n    C --> D[模型训练]\n    D --> E[模型评估]\n    E -->|合格| F[部署上线]\n    E -->|不合格| C`,
    `sequenceDiagram\n    Client->>API: 发送请求\n    API->>Auth: 验证身份\n    Auth-->>API: 令牌有效\n    API->>Service: 处理业务\n    Service->>DB: 查询数据\n    DB-->>Service: 返回结果\n    Service-->>API: 响应数据\n    API-->>Client: 返回结果`,
    `flowchart LR\n    A[输入] --> B{条件判断}\n    B -->|是| C[处理分支A]\n    B -->|否| D[处理分支B]\n    C --> E[输出结果]\n    D --> E`,
    `gantt\n    title 项目进度\n    section 阶段一\n    需求分析: 2024-01-01, 14d\n    系统设计: 14d\n    section 阶段二\n    开发实施: 30d\n    测试验证: 14d\n    section 阶段三\n    部署上线: 7d\n    运维监控: 7d`,
  ],
  katexExamples: [
    'E = mc^2',
    '\\sum_{i=1}^{n} x_i',
    '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    '\\int_{a}^{b} f(x) \\, dx',
    '\\hat{y} = \\sigma(W \\cdot x + b)',
    '\\nabla_{\\theta} J(\\theta) = \\frac{1}{m} \\sum_{i=1}^{m} (h_\\theta(x^{(i)}) - y^{(i)}) x^{(i)}',
    'P(A \\mid B) = \\frac{P(B \\mid A) \\, P(A)}{P(B)}',
  ],
};

// ─── 模板池 ──────────────────────────────────────────────────────────────────

const TEMPLATES = {
  /** 陈述句 8 条 */
  statement: [
    '根据我的理解，{topic} 的核心是 {concept}。',
    '{topic} 的发展经历了多个重要阶段，从理论到实践不断演进。',
    '从技术角度看，{topic} 的关键在于 {aspect} 的优化。',
    '{topic} 对 {field} 领域产生了深远的影响。',
    '研究表明，{topic} 在 {aspect} 方面具有显著优势。',
    '我们可以将 {topic} 理解为 {concept} 的一种高级应用形式。',
    '{topic} 的实现离不开 {factor} 的有力支持。',
    '在实际应用中，{topic} 需要充分考虑 {factor} 等多方面因素。',
  ],
  /** 解释句 6 条 */
  explanation: [
    '简单来说，{topic} 指的是 {simple_def}。',
    '通俗地讲，{topic} 就是 {analogy}。',
    '更准确地说，{topic} 是一个关于 {concept} 的系统化方法论。',
    '{topic} 的本质可以概括为 {simple_def}。',
    '换个角度理解，{topic} 相当于 {analogy}。',
    '从定义上看，{topic} 是指 {simple_def}，涵盖了多个维度的内容。',
  ],
  /** 列举句 5 条 */
  enumeration: [
    '核心要素包括：{item1}、{item2} 和 {item3}。',
    '主要应用场景有：{item1}、{item2} 以及 {item3}。',
    '关键步骤分为三步：首先 {action1}，然后 {action2}，最后 {action3}。',
    '常见的实现方式包括：{item1}、{item2} 等多种选择。',
    '几个重要方面是：{aspect1}、{aspect2} 和 {aspect3}。',
  ],
  /** 总结句 4 条 */
  summary: [
    '综上所述，{topic} 的核心价值在于 {value}。',
    '总体而言，{topic} 为 {field} 领域带来了全新的可能性。',
    '简而言之，{topic} 的最大优势是 {value}。',
    '总的来说，深入理解 {topic} 有助于 {benefit}。',
  ],
  /** 过渡句 5 条 */
  transition: [
    '接下来，我们来探讨 {next_topic}。',
    '在此基础上，还需要重点考虑 {related}。',
    '与此相关的另一个重要概念是 {related}。',
    '让我们进一步分析 {aspect} 对整体架构的影响。',
    '除此之外，{related} 也是一个值得深入关注的方向。',
  ],
};

// ─── 工具函数 ────────────────────────────────────────────────────────────────

/**
 * 从数组中随机选一个元素。
 * @template T
 * @param {T[]} arr
 * @param {() => number} prng
 * @returns {T}
 */
// 导出给 tools.mjs 复用(string 参数取词)
export function pick(arr, prng) {
  return arr[Math.floor(prng() * arr.length)];
}

/**
 * 填充模板中的占位符。
 * @param {string} tmpl
 * @param {() => number} prng
 * @returns {string}
 */
function fillTemplate(tmpl, prng) {
  return tmpl
    .replace(/\{topic\}/g, () => pick(WORD_BANK.topics, prng))
    .replace(/\{concept\}/g, () => pick(WORD_BANK.concepts, prng))
    .replace(/\{aspect\}/g, () => pick(WORD_BANK.aspects, prng))
    .replace(/\{field\}/g, () => pick(WORD_BANK.fields, prng))
    .replace(/\{factor\}/g, () => pick(WORD_BANK.factors, prng))
    .replace(/\{simple_def\}/g, () => pick(WORD_BANK.simpleDefs, prng))
    .replace(/\{analogy\}/g, () => pick(WORD_BANK.analogies, prng))
    .replace(/\{value\}/g, () => pick(WORD_BANK.values, prng))
    .replace(/\{related\}/g, () => pick(WORD_BANK.relateds, prng))
    .replace(/\{next_topic\}/g, () => pick(WORD_BANK.nextTopics, prng))
    .replace(/\{item1\}/g, () => pick(WORD_BANK.items, prng))
    .replace(/\{item2\}/g, () => pick(WORD_BANK.items, prng))
    .replace(/\{item3\}/g, () => pick(WORD_BANK.items, prng))
    .replace(/\{action1\}/g, () => pick(WORD_BANK.actions, prng))
    .replace(/\{action2\}/g, () => pick(WORD_BANK.actions, prng))
    .replace(/\{action3\}/g, () => pick(WORD_BANK.actions, prng))
    .replace(/\{aspect1\}/g, () => pick(WORD_BANK.aspects, prng))
    .replace(/\{aspect2\}/g, () => pick(WORD_BANK.aspects, prng))
    .replace(/\{aspect3\}/g, () => pick(WORD_BANK.aspects, prng))
    .replace(/\{benefit\}/g, () => {
      const v = pick(WORD_BANK.values, prng);
      return `实现${v}`;
    });
}

// ─── Markdown 元素生成 ─────────────────────────────────────────────────────

/**
 * 生成一个纯文本段落（1~3 句）。
 */
function genPlainText(prng) {
  const count = 1 + Math.floor(prng() * 3);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const type = pick(['statement', 'explanation', 'enumeration', 'summary', 'transition'], prng);
    const tmpl = pick(TEMPLATES[type], prng);
    parts.push(fillTemplate(tmpl, prng));
  }
  return parts.join(' ') + '\n\n';
}

/**
 * 生成一个列表。
 */
function genList(prng) {
  const items = 3 + Math.floor(prng() * 4); // 3-6 items
  const lines = [];
  const isOrdered = prng() < 0.3;
  for (let i = 0; i < items; i++) {
    const text = fillTemplate(
      pick(TEMPLATES.explanation, prng).replace(/\{topic\}/g, pick(WORD_BANK.topics, prng)),
      prng
    );
    // Simplify — keep just the first sentence for list items
    const short = text.replace(/。.*$/, '。');
    if (isOrdered) {
      lines.push(`${i + 1}. ${short}`);
    } else {
      lines.push(`- ${short}`);
    }
  }
  return lines.join('\n') + '\n\n';
}

/**
 * 生成一个代码块。
 */
function genCode(prng) {
  const snippet = pick(WORD_BANK.codeSnippets, prng);
  return '```' + snippet.lang + '\n' + snippet.code + '\n```\n\n';
}

/**
 * 生成一个表格。
 */
function genTable(prng) {
  const ex = pick(WORD_BANK.tableExamples, prng);
  const sep = ex.header.map(() => '---').join(' | ');
  const rows = ex.rows.map(row => row.join(' | '));
  return '| ' + ex.header.join(' | ') + ' |\n| ' + sep + ' |\n| ' + rows.join(' |\n| ') + ' |\n\n';
}

/**
 * 生成行内代码文本。
 */
function genInlineCode(prng) {
  const snippets = [
    '`npm install` 命令用于安装项目依赖',
    '使用 `async/await` 可以简化异步代码编写',
    '`git commit -m` 用于提交代码变更',
    '`docker-compose up` 可以一键启动所有服务',
    '通过 `pip install` 安装 Python 包',
    '`map` 和 `filter` 是常用的数组操作方法',
    '`const` 和 `let` 是 ES6 引入的变量声明方式',
    '`useEffect` 是 React 中处理副作用的关键 Hook',
  ];
  return pick(snippets, prng) + '\n\n';
}

/**
 * 生成 Mermaid 图表。
 */
function genMermaid(prng) {
  const diagram = pick(WORD_BANK.mermaidExamples, prng);
  return '```mermaid\n' + diagram + '\n```\n\n';
}

/**
 * 生成 KaTeX 公式。
 */
function genKatex(prng) {
  const formula = pick(WORD_BANK.katexExamples, prng);
  return '$$\n' + formula + '\n$$\n\n';
}

// ─── 元素选择权重 ──────────────────────────────────────────────────────────

const ELEMENT_WEIGHTS = [
  { type: 'plain', weight: 0.35, gen: genPlainText },
  { type: 'list', weight: 0.25, gen: genList },
  { type: 'code', weight: 0.15, gen: genCode },
  { type: 'table', weight: 0.10, gen: genTable },
  { type: 'inlineCode', weight: 0.08, gen: genInlineCode },
  { type: 'mermaid', weight: 0.05, gen: genMermaid },
  { type: 'katex', weight: 0.02, gen: genKatex },
];

function pickElementType(prng) {
  const r = prng();
  let cumulative = 0;
  for (const el of ELEMENT_WEIGHTS) {
    cumulative += el.weight;
    if (r < cumulative) return el;
  }
  return ELEMENT_WEIGHTS[0]; // fallback to plain text
}

// ─── Token 化 ─────────────────────────────────────────────────────────────

/**
 * 将文本切分为模拟 token 的片段（中文 2~4 字一组，英文/数字按单词切）。
 * 用于模拟流式逐 token 输出。
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    // CJK characters
    if (ch >= '一' && ch <= '鿿') {
      const end = Math.min(i + 2 + (Math.floor(Math.random() * 3)), text.length);
      // 2~4 CJK chars per token
      tokens.push(text.slice(i, end));
      i = end;
    } else {
      // Non-CJK: split by word boundaries
      const m = text.slice(i).match(/^[a-zA-Z0-9_$]{1,6}|^[^a-zA-Z0-9_一-鿿]/);
      if (m) {
        tokens.push(m[0]);
        i += m[0].length;
      } else {
        tokens.push(ch);
        i++;
      }
    }
  }
  return tokens;
}

/**
 * 主内容生成函数。
 * 按权重随机选择 Markdown 元素类型，填充模板与占位符。
 * 生成长度受 maxTokens 约束（近似字符数）。
 *
 * @param {object} mockConfig — 含 maxTokens
 * @param {() => number} prng — mulberry32 PRNG
 * @returns {{ tokens: string[], combined: string }}
 */
export function generateContent(mockConfig, prng) {
  const maxChars = mockConfig.maxTokens * 2; // 近似：1 token ≈ 2 CJK chars
  const segments = [];
  let totalChars = 0;

  // 至少生成一段
  while (totalChars < maxChars * 0.6) {
    const el = pickElementType(prng);
    const text = el.gen(prng);
    // 若超出则截断
    if (totalChars + text.length > maxChars) {
      const remaining = maxChars - totalChars;
      if (remaining > 20) {
        segments.push(text.slice(0, remaining));
      }
      break;
    }
    segments.push(text);
    totalChars += text.length;
  }

  const combined = segments.join('');
  // 如果内容太短（空或几乎空），补一个默认段落
  if (combined.length < 10) {
    const fallback = fillTemplate('您好！关于 {topic}，我可以为您提供以下分析：{simple_def}', prng);
    return { tokens: tokenize(fallback), combined: fallback };
  }
  const tokens = tokenize(combined);
  return { tokens, combined };
}
