import { useEffect, useRef } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import 'highlight.js/styles/github-dark-dimmed.css';

interface Props {
  content: string;
}

// Configure marked once
marked.setOptions({
  gfm: true,
  breaks: false,
});

// Custom renderer to add highlight.js classes and preserve mermaid blocks
const renderer = new marked.Renderer();

renderer.code = ({ text, lang }: { text: string; lang?: string }) => {
  // Mermaid blocks: render as a placeholder div, MermaidBlock will pick it up via a ref scan
  if (lang === 'mermaid') {
    const escaped = text.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<div class="mermaid-placeholder" data-mermaid="${escaped}"></div>`;
  }
  // Highlight with hljs if language is known
  if (lang && hljs.getLanguage(lang)) {
    try {
      const highlighted = hljs.highlight(text, { language: lang }).value;
      return `<pre class="hljs"><code class="language-${lang}">${highlighted}</code></pre>`;
    } catch {
      // fall through to plain
    }
  }
  // Plain code block
  const escaped = text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<pre class="hljs"><code>${escaped}</code></pre>`;
};

marked.use({ renderer });

export function MarkdownRenderer({ content }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Parse markdown -> HTML
    const rawHtml = marked.parse(content, { async: false }) as string;
    // Sanitize to prevent XSS
    const cleanHtml = DOMPurify.sanitize(rawHtml, {
      ADD_ATTR: ['data-mermaid', 'class'],
      ADD_TAGS: ['div'],
    });
    containerRef.current.innerHTML = cleanHtml;

    // Process mermaid placeholders lazily
    const placeholders = containerRef.current.querySelectorAll<HTMLElement>('.mermaid-placeholder');
    if (placeholders.length > 0) {
      // Dynamic import to avoid loading mermaid until needed
      import('mermaid').then(async ({ default: mermaid }) => {
        const { initMermaid } = await import('../../utils/mermaidInit');
        initMermaid();
        for (const ph of Array.from(placeholders)) {
          const code = ph.getAttribute('data-mermaid') || '';
          try {
            const id = `m-${Math.random().toString(36).slice(2, 9)}`;
            const { svg } = await mermaid.render(id, code);
            ph.innerHTML = svg;
          } catch (e: any) {
            ph.innerHTML = `<div style="color:#ef4444;border:1px solid #ef444440;border-radius:8px;padding:8px;font-size:12px">Mermaid 渲染失败: ${e?.message || ''}</div>`;
          }
        }
      });
    }
  }, [content]);

  return (
    <div
      ref={containerRef}
      className="markdown-body text-sci-text text-sm leading-relaxed"
      style={{ color: '#e8e8f0' }}
    />
  );
}
