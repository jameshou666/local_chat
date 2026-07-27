import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface Props {
  inline?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function CodeBlock({ inline, className, children }: Props) {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, '');
  const language = className?.replace('language-', '') || '';

  if (inline || !className) {
    return (
      <code className="bg-sci-accent/10 text-sci-accent px-1.5 py-0.5 rounded text-sm font-mono">
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group my-3">
      <div className="flex items-center justify-between bg-sci-bg3 px-4 py-2 rounded-t-lg border-b border-sci-border">
        <span className="text-xs text-sci-text2 font-mono">{language}</span>
        <button onClick={handleCopy}
          className="flex items-center gap-1 text-xs text-sci-text2 hover:text-sci-accent transition-colors">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre className="bg-[#0d1117] p-4 rounded-b-lg overflow-x-auto border border-sci-border border-t-0">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}
