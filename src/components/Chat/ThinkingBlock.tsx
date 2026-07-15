import { useState } from 'react';
import { ChevronDown, Brain } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface Props {
  content: string;
  isStreaming?: boolean;
}

export function ThinkingBlock({ content, isStreaming }: Props) {
  // Default expanded so user sees thinking content arrive token-by-token.
  // Only collapses when the user explicitly clicks the header.
  const [collapsed, setCollapsed] = useState(false);
  const expanded = !collapsed;

  return (
    <div className="mb-3 rounded-lg border border-sci-accent2/30 bg-sci-accent2/5 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center gap-2 px-3 py-2 text-sci-accent2 text-xs font-medium
          hover:bg-sci-accent2/10 transition-colors"
      >
        <ChevronDown
          size={14}
          className={`transition-transform ${expanded ? '' : '-rotate-90'}`}
        />
        <Brain size={14} />
        {isStreaming ? (
          <span className="animate-pulse-glow rounded px-1">正在思考...</span>
        ) : (
          <span>思考过程</span>
        )}
      </button>

      {/* Content — visible by default, streams in token-by-token */}
      {expanded && content && (
        <div className="px-3 pb-2 pt-1 border-t border-sci-accent2/20 max-h-96 overflow-y-auto">
          <div className="text-sci-text2 text-xs leading-relaxed">
            <MarkdownRenderer content={content} />
            {isStreaming && (
              <span className="inline-block w-1 h-3 bg-sci-accent2 animate-pulse rounded ml-0.5 align-middle" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
