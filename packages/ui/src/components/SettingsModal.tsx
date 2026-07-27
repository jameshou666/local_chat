import { useState, useEffect } from 'react';
import { X, Loader2, CheckCircle, AlertCircle, Plus, Trash2, Server, Folder, Database, Download, Upload, Zap, Eye, EyeOff } from 'lucide-react';
import { useSettingsContext } from '../contexts/SettingsContext';
import { useStorageContext } from '../contexts/StorageContext';
import { testOpenAIConnection, testAnthropicConnection, buildApiUrl } from '@verve-gant/core';
import { logRequest } from './DebugDrawer';
import { ModelProfile } from '../types';

interface Props {
  onClose: () => void;
}

export function SettingsModal({ onClose }: Props) {
  const { profiles, activeProfile, addProfile, updateProfile, deleteProfile, switchProfile } = useSettingsContext();

  // The profile currently being edited in the modal (defaults to active, but user can click
  // any profile in the list to edit it without switching the "active" one used for chat).
  const [editingId, setEditingId] = useState<string | null>(activeProfile?.id || profiles[0]?.id || null);
  const [draft, setDraft] = useState<ModelProfile | null>(activeProfile);

  // Keep draft in sync when the editingId changes
  useEffect(() => {
    const target = profiles.find(p => p.id === editingId) || null;
    setDraft(target ? { ...target } : null);
  }, [editingId, profiles]);

  // Initialize editingId once
  useEffect(() => {
    if (!editingId && activeProfile) setEditingId(activeProfile.id);
  }, [activeProfile, editingId]);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  // API Key 按住查看:松开恢复隐藏
  const [showApiKey, setShowApiKey] = useState(false);

  const handleSave = () => {
    if (!draft || !editingId) return;
    updateProfile(editingId, draft);
    onClose();
  };

  const handleAdd = () => {
    const newId = addProfile();
    setEditingId(newId);
    setTestResult(null);
  };

  const handleDelete = (id: string) => {
    if (profiles.length <= 1) return;
    deleteProfile(id);
    if (editingId === id) {
      const remaining = profiles.filter(p => p.id !== id);
      setEditingId(remaining[0]?.id || null);
    }
    setTestResult(null);
  };

  const handleTest = async () => {
    if (!draft) return;
    setTesting(true);
    setTestResult(null);
    const testFn = draft.protocol === 'anthropic' ? testAnthropicConnection : testOpenAIConnection;
    const start = performance.now();
    const result = await testFn(draft);
    const duration = Math.round(performance.now() - start);
    setTestResult(result);
    // 也记到调试面板:成功显示真实 status,失败显示错误(CORS/网络可见)
    const endpoint = buildApiUrl(draft.baseUrl, draft.protocol === 'openai' ? 'chat/completions' : 'messages');
    logRequest({
      url: endpoint,
      method: 'TEST',
      status: result.success ? 200 : null,
      duration,
      error: result.success ? null : result.message,
      requestBody: { kind: 'connection-test', protocol: draft.protocol, model: draft.modelName, baseUrl: draft.baseUrl },
      responsePreview: result.message,
    });
    setTesting(false);
  };

  // 列表项 hover 内的"设为当前":切到指定 profile,并保存该 profile 的草稿(若正在编辑它)
  const handleSetActiveFor = (id: string) => {
    switchProfile(id);
    if (editingId === id && draft) {
      updateProfile(id, draft);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-sci-bg2 border border-sci-border rounded-xl w-full max-w-2xl p-6 shadow-2xl flex flex-col" style={{ maxHeight: '85vh' }}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sci-text text-lg font-medium">模型配置</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-sci-bg3 text-sci-text2 hover:text-sci-text transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="flex gap-4 flex-1 min-h-0">
          {/* Left: profile list */}
          <div className="w-48 flex flex-col border-r border-sci-border pr-4">
            <div className="text-sci-text2 text-xs mb-2">配置列表</div>
            <div className="flex-1 overflow-y-auto space-y-1">
              {profiles.map(p => {
                const isEditing = p.id === editingId;
                const isActive = p.id === activeProfile?.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => setEditingId(p.id)}
                    className={`group flex items-center gap-1.5 px-2.5 py-2 rounded-lg cursor-pointer text-sm transition-colors
                      ${isEditing ? 'bg-sci-bg3 border border-sci-accent/30' : 'hover:bg-sci-bg3 border border-transparent'}`}
                  >
                    <Server size={14} className="text-sci-text2 shrink-0" />
                    <span className={`flex-1 truncate ${isEditing ? 'text-sci-text' : 'text-sci-text2'}`}>{p.name || '未命名'}</span>
                    {isActive ? (
                      <span className="text-[10px] text-sci-accent bg-sci-accent/15 px-1.5 py-0.5 rounded shrink-0">当前</span>
                    ) : (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleSetActiveFor(p.id); }}
                        className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] text-sci-text2
                          hover:text-sci-accent hover:bg-sci-accent/10 transition-all shrink-0"
                        title="设为当前使用"
                      >
                        设为当前
                      </button>
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-sci-text2 hover:text-red-400 transition-opacity shrink-0"
                      title="删除"
                      disabled={profiles.length <= 1}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
            <button onClick={handleAdd}
              className="mt-2 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg
                border border-dashed border-sci-border text-sci-text2 text-xs
                hover:border-sci-accent/50 hover:text-sci-accent transition-colors"
            >
              <Plus size={14} />
              新增配置
            </button>
            <button onClick={() => {
              const id = addProfile({
                name: 'Mock(本地模拟)',
                protocol: 'openai',
                modelName: 'mock-gpt',
                baseUrl: 'http://localhost:8787/v1',
                maxTokens: 512,
                temperature: 0.7,
                topP: 1.0,
              });
              setEditingId(id);
              setTestResult(null);
            }}
              className="mt-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg
                border border-sci-border bg-sci-accent/5 text-sci-text2 text-xs
                hover:border-sci-accent/50 hover:text-sci-accent transition-colors"
            >
              <Zap size={14} />
              + Mock 预设
            </button>
          </div>

          {/* Right: edit form */}
          <div className="flex-1 overflow-y-auto">
            {draft ? (
              <div className="space-y-4">
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">配置名称</label>
                  <input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}
                    placeholder="如：本地 DeepSeek-R1"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-sm outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">模型名称</label>
                  <input value={draft.modelName} onChange={e => setDraft({ ...draft, modelName: e.target.value })}
                    placeholder="如 deepseek-r1, qwen2.5-72b"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-sm outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1.5">协议</label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="radio" name="protocol" value="openai"
                        checked={draft.protocol === 'openai'}
                        onChange={() => setDraft({ ...draft, protocol: 'openai' })}
                        className="accent-sci-accent" />
                      <span className="text-sci-text text-sm">OpenAI</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="radio" name="protocol" value="anthropic"
                        checked={draft.protocol === 'anthropic'}
                        onChange={() => setDraft({ ...draft, protocol: 'anthropic' })}
                        className="accent-sci-accent" />
                      <span className="text-sci-text text-sm">Anthropic</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">Base URL</label>
                  <input value={draft.baseUrl} onChange={e => setDraft({ ...draft, baseUrl: e.target.value })}
                    placeholder="http://localhost:8000/v1"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-sm outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">
                    API Key（{draft.protocol === 'anthropic' ? 'x-api-key, 以 sk-ant- 开头' : 'Bearer Token, 可选'}）
                  </label>
                  <div className="relative">
                    <input value={draft.apiKey} onChange={e => setDraft({ ...draft, apiKey: e.target.value })}
                      type={showApiKey ? 'text' : 'password'}
                      placeholder={draft.protocol === 'anthropic' ? 'sk-ant-...' : '留空表示不需要'}
                      className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 pr-9 text-sci-text text-sm outline-none focus:border-sci-accent font-mono" />
                    {/* 按住显示真实值,松开恢复黑点 */}
                    <button
                      type="button"
                      onMouseDown={() => setShowApiKey(true)}
                      onMouseUp={() => setShowApiKey(false)}
                      onMouseLeave={() => setShowApiKey(false)}
                      onTouchStart={() => setShowApiKey(true)}
                      onTouchEnd={() => setShowApiKey(false)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-sci-text2 hover:text-sci-accent transition-colors"
                      title="按住查看真实值"
                      tabIndex={-1}
                    >
                      {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <div className="text-[10px] text-sci-text2/50 mt-0.5">按住右侧眼睛图标可查看真实值,松开恢复隐藏</div>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-sci-text2 text-xs block mb-1">Max Tokens: {draft.useMaxTokens ? '跟随默认' : draft.maxTokens}</label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input type="checkbox" checked={draft.useMaxTokens}
                        onChange={e => setDraft({ ...draft, useMaxTokens: e.target.checked })}
                        className="accent-sci-accent w-3 h-3" />
                      <span className="text-[10px] text-sci-text2/60">跟随默认</span>
                    </label>
                  </div>
                  {!draft.useMaxTokens && (
                    <input type="range" min={256} max={8192} step={256} value={draft.maxTokens}
                      onChange={e => setDraft({ ...draft, maxTokens: Number(e.target.value) })}
                      className="w-full accent-sci-accent" />
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-sci-text2 text-xs block mb-1">Temperature: {draft.useTemperature ? '跟随默认' : draft.temperature.toFixed(1)}</label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input type="checkbox" checked={draft.useTemperature}
                        onChange={e => setDraft({ ...draft, useTemperature: e.target.checked })}
                        className="accent-sci-accent w-3 h-3" />
                      <span className="text-[10px] text-sci-text2/60">跟随默认</span>
                    </label>
                  </div>
                  {!draft.useTemperature && (
                    <input type="range" min={0} max={2} step={0.1} value={draft.temperature}
                      onChange={e => setDraft({ ...draft, temperature: Number(e.target.value) })}
                      className="w-full accent-sci-accent" />
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-sci-text2 text-xs block mb-1">Top P: {draft.useTopP ? '跟随默认' : draft.topP.toFixed(2)}</label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input type="checkbox" checked={draft.useTopP}
                        onChange={e => setDraft({ ...draft, useTopP: e.target.checked })}
                        className="accent-sci-accent w-3 h-3" />
                      <span className="text-[10px] text-sci-text2/60">跟随默认</span>
                    </label>
                  </div>
                  {!draft.useTopP && (
                    <input type="range" min={0} max={1} step={0.05} value={draft.topP}
                      onChange={e => setDraft({ ...draft, topP: Number(e.target.value) })}
                      className="w-full accent-sci-accent" />
                  )}
                </div>

                {/* Mock 预设 + Test Connection */}
                <div className="flex gap-2">
                  <button onClick={() => {
                    setDraft({
                      ...draft,
                      name: 'Mock(本地模拟)',
                      protocol: 'openai',
                      modelName: 'mock-gpt',
                      baseUrl: 'http://localhost:8787/v1',
                      apiKey: '',
                      maxTokens: 512,
                      temperature: 0.7,
                      topP: 1.0,
                    });
                  }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg
                      border border-sci-border bg-sci-bg3 text-sci-text2 text-xs
                      hover:border-sci-accent/50 hover:text-sci-accent transition-colors">
                    <Zap size={14} />
                    Mock 预设
                  </button>
                </div>

                {/* Test Connection */}
                <div>
                  <button onClick={handleTest} disabled={testing || !draft.modelName || !draft.baseUrl}
                    className="w-full py-2 rounded-lg bg-sci-bg3 border border-sci-border text-sci-text2 text-sm
                      hover:bg-sci-bg hover:border-sci-accent hover:text-sci-accent transition-all
                      disabled:opacity-30 disabled:cursor-not-allowed">
                    {testing ? <Loader2 size={16} className="animate-spin mx-auto" /> : '测试连接'}
                  </button>
                  {testResult && (
                    <div className={`mt-2 text-sm flex items-center gap-2 ${testResult.success ? 'text-green-400' : 'text-red-400'}`}>
                      {testResult.success ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
                      <span className="break-all">{testResult.message}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full text-sci-text2 text-sm">请选择或新增一个配置</div>
            )}
          </div>
        </div>

        {/* Mock 服务配置 */}
        <div className="border-t border-sci-border pt-4 mt-2">
          <MockConfigSection />
        </div>

        {/* Storage section */}
        <div className="border-t border-sci-border pt-4 mt-2">
          <StorageSection />
        </div>

        {/* Actions */}
        <div className="mt-4 flex gap-3">
          <button onClick={onClose}
            className="px-4 py-2 rounded-lg border border-sci-border text-sci-text2 text-sm hover:bg-sci-bg3 transition-colors">
            取消
          </button>
          <div className="flex-1" />
          <button onClick={handleSave} disabled={!draft}
            className="px-4 py-2 rounded-lg bg-sci-accent text-white text-sm hover:bg-sci-accent/80 neon-glow transition-colors disabled:opacity-30">
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Mock 服务配置 section ─────────────────────────────

function MockConfigSection() {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('local_verve_mock_models');
      return raw ? JSON.parse(raw) : ['mock-gpt', 'mock-gpt-4', 'mock-claude', 'mock-claude-opus', 'mock-claude-sonnet'];
    } catch { return ['mock-gpt', 'mock-gpt-4', 'mock-claude', 'mock-claude-opus', 'mock-claude-sonnet']; }
  });
  const [editModels, setEditModels] = useState('');
  const [ttft, setTtft] = useState(() => localStorage.getItem('local_verve_mock_ttft') || '200-800');
  const [tpt, setTpt] = useState(() => localStorage.getItem('local_verve_mock_tpt') || '20-60');
  const [toolProb, setToolProb] = useState(() => localStorage.getItem('local_verve_mock_tool_prob') || '0.3');
  const [thinkProb, setThinkProb] = useState(() => localStorage.getItem('local_verve_mock_think_prob') || '0.2');
  // Mock 进程当前生效配置(从 GET /v1/mock-config 拉取)
  const [effective, setEffective] = useState<{ ttft?: string; tokenMs?: string; toolProb?: number; thinkProb?: number; maxTokens?: number; seed?: number } | null>(null);
  const [effectiveEnv, setEffectiveEnv] = useState<Record<string, boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // 推断 Mock 服务地址(取首个 openai 协议且 baseUrl 含 localhost:8787 的 profile,否则默认)
  const mockBaseUrl = () => 'http://localhost:8787/v1';

  const refreshEffective = async () => {
    try {
      const res = await fetch(`${mockBaseUrl()}/mock-config`);
      if (!res.ok) { setEffective(null); return; }
      const data = await res.json();
      setEffective(data.effective);
      setEffectiveEnv(data.envApplied);
    } catch {
      setEffective(null); // Mock 未启动
    }
  };

  const handleSaveAll = async () => {
    const list = editModels.split('\n').map(s => s.trim()).filter(Boolean);
    // 1) 存 localStorage(本地建议值)
    localStorage.setItem('local_verve_mock_models', JSON.stringify(list));
    localStorage.setItem('local_verve_mock_ttft', ttft);
    localStorage.setItem('local_verve_mock_tpt', tpt);
    localStorage.setItem('local_verve_mock_tool_prob', toolProb);
    localStorage.setItem('local_verve_mock_think_prob', thinkProb);
    setModels(list);
    setSaving(true);
    setSaveMsg(null);
    try {
      // 2) POST 到 Mock 写 mock-config.json(下次启动生效)
      const res = await fetch(`${mockBaseUrl()}/mock-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ttft, tokenMs: tpt, toolProb: parseFloat(toolProb), thinkProb: parseFloat(thinkProb),
          models: list,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSaveMsg('已写入 mock-config.json。重启 Mock(pnpm dev / pnpm mock)后生效。');
      // 3) 拉取当前生效值确认
      await refreshEffective();
    } catch (e) {
      setSaveMsg(`写入失败(Mock 未启动?):${(e as Error).message}。仅存到 localStorage,请启动 Mock 后再保存。`);
    } finally {
      setSaving(false);
    }
  };

  const openDrawer = () => {
    setEditModels(models.join('\n'));
    setSaveMsg(null);
    refreshEffective();
    setOpen(true);
  };

  return (
    <div className="space-y-3">
      {/* 触发按钮:点击后从右侧滑出抽屉,不再撑大主面板 */}
      <button onClick={openDrawer}
        className="flex items-center gap-1.5 text-sci-text2 text-xs font-medium hover:text-sci-accent transition-colors">
        <Server size={14} />
        Mock 服务配置
        <span className="text-[10px] text-sci-text2/60">(点开侧边抽屉)</span>
      </button>

      {/* 侧边抽屉:fixed 覆盖,从右滑入,不挤压主面板内容 */}
      {open && (
        <>
          {/* 遮罩(点击关闭) */}
          <div onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/40 z-[60]" />
          {/* 抽屉本体 */}
          <div className="fixed top-0 right-0 bottom-0 z-[61] w-[380px] max-w-[92vw]
            bg-sci-bg2 border-l border-sci-border shadow-2xl flex flex-col
            animate-slide-in-right">
            {/* 抽屉头 */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-sci-border shrink-0">
              <div className="flex items-center gap-1.5 text-sci-text text-sm font-medium">
                <Server size={14} className="text-sci-text2" />
                Mock 服务配置
              </div>
              <button onClick={() => setOpen(false)}
                className="p-1 rounded hover:bg-sci-bg3 text-sci-text2 hover:text-sci-text transition-colors">
                <X size={16} />
              </button>
            </div>

            {/* 抽屉内容(可滚动) */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="text-sci-text2/60 text-[10px] leading-relaxed">
                Mock 是流式输出的假模型服务。保存时配置会<b className="text-sci-text2">写入 mock-config.json 文件</b>(下次启动 Mock 生效),同时也存 localStorage 备份。<b className="text-yellow-400/80">环境变量优先级高于文件</b>——若用 <code className="bg-sci-bg3 px-1 rounded">MOCK_TTFT_MS=... pnpm mock</code> 启动则文件被覆盖。下方「当前生效配置」显示 Mock 进程实际读到的值。
              </div>

              <div className="bg-sci-bg3 rounded px-3 py-2 text-sci-text text-xs font-mono">
                pnpm dev &nbsp;<span className="text-sci-text2/60"># 启动后改配置需重启此命令</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">TTFT 区间 (ms)</label>
                  <input value={ttft} onChange={e => setTtft(e.target.value)}
                    placeholder="200-800"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-xs font-mono outline-none focus:border-sci-accent" />
                  <div className="text-[10px] text-sci-text2/50 mt-0.5">首 token 延迟区间或固定值</div>
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">TPT 区间 (ms)</label>
                  <input value={tpt} onChange={e => setTpt(e.target.value)}
                    placeholder="20-60"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-xs font-mono outline-none focus:border-sci-accent" />
                  <div className="text-[10px] text-sci-text2/50 mt-0.5">每 token 输出间隔(模拟流式速度)</div>
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">工具触发概率</label>
                  <input value={toolProb} onChange={e => setToolProb(e.target.value)}
                    placeholder="0.3"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-xs font-mono outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">思考触发概率</label>
                  <input value={thinkProb} onChange={e => setThinkProb(e.target.value)}
                    placeholder="0.2"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-xs font-mono outline-none focus:border-sci-accent" />
                  <div className="text-[10px] text-sci-text2/50 mt-0.5">仅当请求无显式思考标志时</div>
                </div>
              </div>

              <div>
                <label className="text-sci-text2 text-xs block mb-1">模型列表（每行一个，重启 Mock 后生效）</label>
                <textarea value={editModels} onChange={e => setEditModels(e.target.value)}
                  rows={4}
                  className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-xs font-mono outline-none focus:border-sci-accent resize-none" />
              </div>

              {/* Mock 进程当前生效配置(实测值,确认配置是否真的传过去了) */}
              <div className="bg-sci-bg/50 border border-sci-border rounded-lg p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-sci-text2 text-[11px] font-medium">
                  <Database size={12} />
                  Mock 进程当前生效配置
                  <button onClick={refreshEffective} className="ml-auto text-[10px] text-sci-accent hover:underline">
                    刷新
                  </button>
                </div>
                {effective ? (
                  <div className="text-[11px] font-mono text-sci-text space-y-0.5">
                    <div>TTFT: <span className="text-sci-accent">{effective.ttft}</span> {effectiveEnv?.ttft && <span className="text-yellow-400/70">(env覆盖)</span>}</div>
                    <div>Token: <span className="text-sci-accent">{effective.tokenMs}</span> {effectiveEnv?.tokenMs && <span className="text-yellow-400/70">(env覆盖)</span>}</div>
                    <div>工具概率: <span className="text-sci-accent">{effective.toolProb}</span> {effectiveEnv?.toolProb && <span className="text-yellow-400/70">(env覆盖)</span>}</div>
                    <div>思考概率: <span className="text-sci-accent">{effective.thinkProb}</span> {effectiveEnv?.thinkProb && <span className="text-yellow-400/70">(env覆盖)</span>}</div>
                    <div>MaxTokens: <span className="text-sci-accent">{effective.maxTokens}</span></div>
                    <div>Seed: <span className="text-sci-accent">{effective.seed}</span></div>
                  </div>
                ) : (
                  <div className="text-[10px] text-sci-text2/50">Mock 服务未启动,无法读取生效配置。启动后点「刷新」。</div>
                )}
              </div>

              {saveMsg && (
                <div className="text-[11px] text-amber-400 bg-amber-400/10 rounded px-2 py-1.5">
                  {saveMsg}
                </div>
              )}
            </div>

            {/* 抽屉底:固定操作 */}
            <div className="px-4 py-3 border-t border-sci-border shrink-0 flex gap-2">
              <button onClick={() => setOpen(false)}
                className="flex-1 py-2 rounded-lg border border-sci-border text-sci-text2 text-xs hover:bg-sci-bg3 transition-colors">
                取消
              </button>
              <button onClick={handleSaveAll} disabled={saving}
                className="flex-1 py-2 rounded-lg bg-sci-accent text-white text-xs hover:bg-sci-accent/80 transition-colors disabled:opacity-40">
                {saving ? '保存中...' : '保存 Mock 配置'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Storage section sub-component ──────────────────

function StorageSection() {
  const { storageMode, dataDirName, isFsaAvailable, chooseDataDir, disconnectDataDir } = useStorageContext();
  const [importing, setImporting] = useState(false);

  const handleChooseDir = async () => {
    await chooseDataDir();
  };

  const handleDisconnectDir = async () => {
    if (confirm('断开目录后，数据将保存到浏览器存储（localStorage）。目录中的文件不会被删除。确定断开？')) {
      await disconnectDataDir();
    }
  };

  const handleExportAll = async () => {
    const { loadSettings, loadConvList, loadMessages } = await import('../utils/fs-storage');
    const settings = await loadSettings();
    const convs = (await loadConvList()) || [];
    const conversationsData = await Promise.all(
      convs.map(async (c: any) => ({
        ...c,
        messages: (await loadMessages(c.id)) || [],
      }))
    );
    const exportData = { settings, conversations: conversationsData, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verve-gant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportAll = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.zip';
    input.onchange = async (e: any) => {
      const file = e.target?.files?.[0];
      if (!file) return;
      setImporting(true);
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (data.settings) {
          const { saveSettings, saveConvList } = await import('../utils/fs-storage');
          await saveSettings(data.settings);
          if (data.conversations) {
            const convs = data.conversations.map((c: any) => ({
              id: c.id,
              title: c.title || '导入对话',
              createdAt: c.createdAt || Date.now(),
              updatedAt: c.updatedAt || Date.now(),
              messageCount: c.messages?.length || 0,
              modelUsed: c.modelUsed || '',
            }));
            await saveConvList(convs);
            const { saveMessages } = await import('../utils/fs-storage');
            for (const c of data.conversations) {
              if (c.messages?.length) {
                await saveMessages(c.id, c.messages, true);
              }
            }
          }
        }
        alert('数据导入完成，请刷新页面以应用更改。');
      } catch (err) {
        alert(`导入失败: ${(err as Error).message}`);
      } finally {
        setImporting(false);
      }
    };
    input.click();
  };

  const modeLabel = storageMode === 'fs'
    ? (dataDirName ? `本地目录: ${dataDirName}` : '本地目录')
    : '浏览器存储(回退)';

  return (
    <div className="space-y-3">
      <div className="text-sci-text2 text-xs font-medium flex items-center gap-1.5">
        <Database size={14} />
        数据存储
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sci-text2 text-xs">当前模式:</span>
        <span className={`text-xs px-2 py-0.5 rounded ${
          storageMode === 'fs'
            ? 'text-green-400 bg-green-400/10'
            : 'text-yellow-400 bg-yellow-400/10'
        }`}>
          {modeLabel}
        </span>
      </div>

      {isFsaAvailable && (
        <div className="flex items-center gap-2">
          <button onClick={handleChooseDir}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
              bg-sci-bg3 border border-sci-border text-sci-text2 text-xs
              hover:border-sci-accent/50 hover:text-sci-accent transition-colors">
            <Folder size={14} />
            {storageMode === 'fs' ? '切换数据目录' : '选择数据目录'}
          </button>
          {storageMode === 'fs' && (
            <button onClick={handleDisconnectDir}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                bg-red-500/10 border border-red-500/30 text-red-400 text-xs
                hover:bg-red-500/20 transition-colors">
              断开目录（切回浏览器）
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button onClick={handleExportAll}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
            bg-sci-bg3 border border-sci-border text-sci-text2 text-xs
            hover:border-sci-accent/50 hover:text-sci-accent transition-colors">
          <Download size={14} />
          导出全部数据
        </button>
        <button onClick={handleImportAll} disabled={importing}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
            bg-sci-bg3 border border-sci-border text-sci-text2 text-xs
            hover:border-sci-accent/50 hover:text-sci-accent transition-colors
            disabled:opacity-30 disabled:cursor-not-allowed">
          <Upload size={14} />
          {importing ? '导入中...' : '导入数据'}
        </button>
      </div>
    </div>
  );
}

