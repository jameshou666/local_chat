import { useState, useEffect, useRef } from 'react';
import { Download, X, ChevronRight, ChevronDown, Bug } from 'lucide-react';

export interface RequestRecord {
  id: string;
  time: string;
  url: string;
  method: string;
  status: number | null;          // 真实 HTTP 状态码(null=请求未发出/网络失败)
  duration: number;               // 总耗时(ms)
  ttft: number | null;            // 首 token 到达时间(ms)(流式实测)
  tokenCount: number;             // 收到的 token 数
  thinkingLength: number;         // 思考内容字符数
  toolCalls: { name: string; args: string }[]; // 工具调用列表
  loopCount: number;              // 工具循环轮数
  error: string | null;           // 错误信息
  requestBody: object;           // 完整请求体
  responsePreview: string;        // 响应摘要(正文首段)
}

// Global registry so ChatContext can push requests
const requestLog: RequestRecord[] = [];
let requestId = 0;

/**
 * 记录一条请求到调试面板。
 * 用 object 参数(向后兼容旧的位置参数调用)。
 */
export function logRequest(rec: Partial<RequestRecord> & { url: string; method: string }) {
  const full: RequestRecord = {
    id: `req-${++requestId}`,
    time: new Date().toLocaleTimeString(),
    url: rec.url,
    method: rec.method,
    status: rec.status ?? null,
    duration: rec.duration ?? 0,
    ttft: rec.ttft ?? null,
    tokenCount: rec.tokenCount ?? 0,
    thinkingLength: rec.thinkingLength ?? 0,
    toolCalls: rec.toolCalls ?? [],
    loopCount: rec.loopCount ?? 0,
    error: rec.error ?? null,
    requestBody: rec.requestBody ?? {},
    responsePreview: rec.responsePreview ?? '',
  };
  requestLog.push(full);
  if (requestLog.length > 200) requestLog.splice(0, 20);
  // Dispatch event for live UI update
  window.dispatchEvent(new CustomEvent('request-logged'));
}

export function clearRequestLog() {
  requestLog.length = 0;
  window.dispatchEvent(new CustomEvent('request-logged'));
}

export function DebugDrawer() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = () => setTick(t => t + 1);
    window.addEventListener('request-logged', handler);
    return () => window.removeEventListener('request-logged', handler);
  }, []);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(requestLog, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verve-gant-requests-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="fixed bottom-3 right-3 z-50 w-9 h-9 rounded-full bg-sci-bg3/80 border border-sci-border
          text-sci-text2 hover:text-sci-accent hover:border-sci-accent/50 transition-all flex items-center justify-center backdrop-blur-sm shadow-lg"
        title="调试日志">
        <span className="text-sm leading-none">▲</span>
      </button>
    );
  }

  const recent = [...requestLog].slice(-50).reverse();
  const okCount = recent.filter(r => r.status !== null && r.status < 300).length;
  const errCount = recent.filter(r => r.status === null || r.status >= 400).length;

  return (
    <>
      {/* 遮罩(点击关闭) */}
      <div onClick={() => setOpen(false)}
        className="fixed inset-0 bg-black/30 z-[55]" />
      {/* 右侧抽屉 */}
      <div className="fixed top-0 right-0 bottom-0 z-[56] w-[440px] max-w-[92vw]
        bg-sci-bg2 border-l border-sci-border shadow-2xl flex flex-col animate-slide-in-right">
        {/* 头 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-sci-border shrink-0">
          <div className="flex items-center gap-2 text-sci-text2 text-xs">
            <Bug size={14} className="text-sci-accent" />
            <span className="font-medium text-sci-text">调试日志</span>
            <span>{requestLog.length} 条</span>
            {okCount > 0 && <span className="text-green-400">✓{okCount}</span>}
            {errCount > 0 && <span className="text-red-400">✗{errCount}</span>}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={clearRequestLog} disabled={requestLog.length === 0}
              className="text-[10px] text-sci-text2 hover:text-red-400 disabled:opacity-30 transition-colors">
              清空
            </button>
            <button onClick={handleExport} disabled={requestLog.length === 0}
              className="flex items-center gap-1 px-2 py-1 rounded text-xs text-sci-text2
                hover:text-sci-accent transition-colors disabled:opacity-30">
              <Download size={12} />
              导出
            </button>
            <button onClick={() => setOpen(false)}
              className="text-sci-text2 hover:text-sci-text transition-colors">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 记录列表(可滚动) */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-1">
          {recent.length === 0 && (
            <div className="text-sci-text2/50 text-xs text-center py-8">暂无请求记录<br/>发一条消息即可看到</div>
          )}
          {recent.map(r => {
            const isExpanded = expanded === r.id;
            const isErr = r.status === null || (r.status >= 400);
            return (
              <div key={r.id}
                className={`rounded-lg border transition-colors
                  ${isExpanded ? 'border-sci-accent/40 bg-sci-bg3' : 'border-sci-border/60 hover:bg-sci-bg3/50'}`}>
                {/* 折叠态:一行 */}
                <button onClick={() => setExpanded(isExpanded ? null : r.id)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs">
                  {isExpanded ? <ChevronDown size={12} className="text-sci-text2 shrink-0" /> : <ChevronRight size={12} className="text-sci-text2 shrink-0" />}
                  <span className={`shrink-0 w-10 text-center px-1 py-0.5 rounded text-white text-[10px] font-mono
                    ${r.status === null ? 'bg-gray-500/60' : isErr ? 'bg-red-500/60' : 'bg-green-500/60'}`}>
                    {r.status ?? 'NET'}
                  </span>
                  <span className="text-sci-text2/60 shrink-0 w-14 font-mono">{r.duration}ms</span>
                  {r.ttft !== null && <span className="text-sci-accent/80 shrink-0 text-[10px] font-mono">TTFT{r.ttft}ms</span>}
                  <span className="font-mono text-sci-text2 truncate flex-1 text-[10px]">{r.method} {r.url}</span>
                  {r.toolCalls.length > 0 && <span className="shrink-0 text-[10px] text-purple-400">🔧{r.toolCalls.length}</span>}
                  {r.loopCount > 0 && <span className="shrink-0 text-[10px] text-yellow-400/70">↻{r.loopCount}</span>}
                </button>

                {/* 展开态:分块详情 */}
                {isExpanded && (
                  <div className="px-2.5 pb-2.5 space-y-2 text-[11px]">
                    {/* 指标行 */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sci-text2 font-mono">
                      <span>时间: <span className="text-sci-text">{r.time}</span></span>
                      <span>状态: <span className={isErr ? 'text-red-400' : 'text-green-400'}>{r.status ?? '网络失败'}</span></span>
                      <span>总时长: <span className="text-sci-text">{r.duration}ms</span></span>
                      {r.ttft !== null && <span>TTFT: <span className="text-sci-accent">{r.ttft}ms</span></span>}
                      <span>Tokens: <span className="text-sci-text">{r.tokenCount}</span></span>
                      {r.thinkingLength > 0 && <span>思考: <span className="text-sci-text2">{r.thinkingLength}字</span></span>}
                      {r.loopCount > 0 && <span>循环轮数: <span className="text-yellow-400">{r.loopCount}</span></span>}
                    </div>

                    {/* 错误 */}
                    {r.error && (
                      <div className="text-red-400 bg-red-500/5 border border-red-500/20 rounded p-1.5 break-all">
                        ⚠ {r.error}
                      </div>
                    )}

                    {/* 请求体 */}
                    <div>
                      <div className="text-sci-text2/60 mb-0.5">请求体:</div>
                      <pre className="text-sci-text font-mono bg-sci-bg/60 border border-sci-border/40 rounded p-1.5 overflow-x-auto whitespace-pre-wrap break-all max-h-40">
{JSON.stringify(r.requestBody, null, 2)}
                      </pre>
                    </div>

                    {/* 响应摘要 */}
                    {r.responsePreview && (
                      <div>
                        <div className="text-sci-text2/60 mb-0.5">响应摘要:</div>
                        <pre className="text-sci-text font-mono bg-sci-bg/60 border border-sci-border/40 rounded p-1.5 overflow-x-auto whitespace-pre-wrap break-all max-h-40">
{r.responsePreview.slice(0, 500)}
                        </pre>
                      </div>
                    )}

                    {/* 工具调用 */}
                    {r.toolCalls.length > 0 && (
                      <div>
                        <div className="text-sci-text2/60 mb-0.5">工具调用:</div>
                        <div className="space-y-1">
                          {r.toolCalls.map((tc, i) => (
                            <div key={i} className="bg-sci-bg/60 border border-sci-border/40 rounded p-1.5">
                              <div className="text-purple-400 font-mono">🔧 {tc.name}</div>
                              <pre className="text-sci-text2 font-mono text-[10px] whitespace-pre-wrap break-all">{tc.args}</pre>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
