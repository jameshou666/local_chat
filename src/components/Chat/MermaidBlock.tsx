import { useEffect, useRef, useState } from 'react';
import { initMermaid } from '../../utils/mermaidInit';

interface Props { code: string; }

let mermaidModule: any = null;

async function getMermaid() {
  if (!mermaidModule) {
    mermaidModule = await import('mermaid');
    initMermaid();
  }
  return mermaidModule;
}

export function MermaidBlock({ code }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    getMermaid().then(async (mermaid) => {
      if (cancelled) return;
      try {
        const id = `mermaid-${Math.random().toString(36).slice(2, 9)}`;
        const { svg: renderedSvg } = await mermaid.render(id, code);
        if (!cancelled) {
          setSvg(renderedSvg);
          setError('');
          setLoading(false);
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(`图表渲染失败: ${e.message}`);
          setLoading(false);
        }
      }
    });

    return () => { cancelled = true; };
  }, [code]);

  if (loading) return <div className="text-sci-text2 text-sm py-2">⏳ 图表渲染中...</div>;

  if (error) {
    return (
      <div className="border border-red-500/30 rounded-lg p-3 text-red-400 text-sm bg-red-500/5">
        <p className="font-bold">图表渲染失败</p>
        <pre className="text-xs mt-1 whitespace-pre-wrap text-sci-text2">{code}</pre>
        <p className="text-xs mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="bg-sci-bg2 rounded-lg p-4 border border-sci-border overflow-auto"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
