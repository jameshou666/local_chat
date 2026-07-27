import { useState, useEffect } from 'react';
import type { ToolCall, ToolResult } from '../../types';
import { ChevronDown, ChevronRight, Wrench, Zap } from 'lucide-react';

interface Props {
  toolCalls: ToolCall[];
  toolResults?: ToolResult[];
  isStreaming: boolean;
  /** Whether the card starts expanded (default: streaming → true, done → false) */
  defaultExpanded?: boolean;
}

/**
 * Render a tool's namespace from its full name.
 * skill__filesystem__read_file → filesystem.read_file
 */
function formatToolName(name: string): string {
  if (name.startsWith('skill__')) {
    return name.replace(/^skill__/, '').replace(/__/g, '.');
  }
  return name;
}

function isSkillTool(name: string): boolean {
  return name.startsWith('skill__');
}

/**
 * Parse arguments and render them nicely.
 */
function renderArguments(tc: ToolCall): string {
  if (tc.parsedArguments) {
    return JSON.stringify(tc.parsedArguments, null, 2);
  }
  return tc.rawArguments || '{}';
}

/**
 * 是否为"流结束仍 parse 失败":parsedArguments 为空、rawArguments 有内容且非空对象。
 * 此时不显示格式化 JSON,而显示原始串 + "参数解析异常"标记(见 IMPLEMENTATION §4.2 / TEST TC1-04)。
 */
function isParseFailedAfterStream(tc: ToolCall, isStreaming: boolean): boolean {
  if (isStreaming) return false;
  if (tc.parsedArguments) return false;
  const raw = (tc.rawArguments || '').trim();
  if (!raw || raw === '{}') return false;
  return true;
}

export function ToolCallCard({ toolCalls, toolResults, isStreaming, defaultExpanded }: Props) {
  const initExpanded = defaultExpanded ?? isStreaming;
  const [expanded, setExpanded] = useState(initExpanded);

  // Auto-collapse when streaming finishes and results are present
  useEffect(() => {
    if (!isStreaming && toolResults !== undefined && toolResults.length > 0 && expanded) {
      const timer = setTimeout(() => setExpanded(false), 100);
      return () => clearTimeout(timer);
    }
  }, [isStreaming, toolResults, expanded]);

  if (toolCalls.length === 0) return null;

  return (
    <div className="border border-sci-border rounded-lg overflow-hidden bg-sci-bg3/50">
      {/* Header bar */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-sci-bg3 transition-colors"
      >
        {expanded ? <ChevronDown size={14} className="text-sci-text2 shrink-0" /> : <ChevronRight size={14} className="text-sci-text2 shrink-0" />}
        <Wrench size={14} className="text-sci-accent shrink-0" />
        <span className="text-sci-text text-xs font-medium flex-1">
          {'⚙'} 工具调用 · {toolCalls.length} 个
        </span>
        {isStreaming && (
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-sci-accent animate-pulse" />
        )}
      </button>

      {expanded && (
        <div className="px-3 pb-2 space-y-2">
          {toolCalls.map((tc) => {
            const result = toolResults?.find(r => r.toolCallId === tc.id);
            const isSkill = isSkillTool(tc.name);
            return (
              <div key={tc.id} className="bg-sci-bg2 border border-sci-border/50 rounded-lg p-2.5">
                {/* Tool name header */}
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="text-sci-text text-xs font-mono font-medium">
                    {formatToolName(tc.name)}
                  </span>
                  {isSkill && (
                    <span className="flex items-center gap-0.5 text-[10px] text-purple-400 bg-purple-400/10 px-1.5 py-0.5 rounded">
                      <Zap size={10} />
                      Skill 工具
                    </span>
                  )}
                </div>

                {/* Arguments */}
                <div className="mb-1.5">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className="text-[11px] text-sci-text2">参数:</span>
                    {isParseFailedAfterStream(tc, isStreaming) && (
                      <span className="text-[10px] text-amber-400 bg-amber-400/10 px-1 py-0.5 rounded">
                        参数解析异常
                      </span>
                    )}
                  </div>
                  <pre className="text-xs text-sci-text font-mono bg-sci-bg3/50 rounded p-1.5 overflow-x-auto whitespace-pre-wrap break-all">
                    {renderArguments(tc)}
                  </pre>
                </div>

                {/* Result */}
                {result && (
                  <div className="border-t border-sci-border/30 pt-1.5 mt-1.5">
                    <div className="flex items-center gap-1 mb-0.5">
                      <span className="text-[11px] text-sci-text2">结果:</span>
                      {result.isError && (
                        <span className="text-[10px] text-red-400 bg-red-400/10 px-1 py-0.5 rounded">错误</span>
                      )}
                    </div>
                    <pre className={`text-xs font-mono rounded p-1.5 overflow-x-auto whitespace-pre-wrap break-all
                      ${result.isError ? 'text-red-400 bg-red-400/5' : 'text-green-400 bg-green-400/5'}`}>
                      {result.content}
                    </pre>
                  </div>
                )}

                {/* Pending state */}
                {!result && isStreaming && (
                  <div className="flex items-center gap-1.5 text-sci-text2 text-xs mt-1">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-sci-accent animate-pulse" />
                    等待执行...
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
