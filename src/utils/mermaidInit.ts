// utils/mermaidInit.ts - Mermaid 暗色主题初始化

import mermaid from 'mermaid';

// Initialize mermaid with dark theme
mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  securityLevel: 'loose',
  fontFamily: 'JetBrains Mono, Fira Code, monospace',
});

/**
 * Render mermaid code to SVG
 * Handles errors gracefully
 */
export async function renderMermaid(code: string): Promise<string> {
  try {
    const id = `mermaid-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const { svg } = await mermaid.render(id, code);
    return svg;
  } catch (e) {
    return `<div class="text-red-500 p-4 border border-red-500 rounded bg-red-500/10">
      <h4 class="font-bold mb-2">Mermaid 渲染失败</h4>
      <p class="text-sm">${(e as Error).message}</p>
      <pre class="mt-2 text-xs overflow-auto max-h-40"><code>${escapeHtml(code)}</code></pre>
    </div>`;
  }
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
