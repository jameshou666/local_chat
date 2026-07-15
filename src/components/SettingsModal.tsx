import { useState, useEffect } from 'react';
import { X, Loader2, CheckCircle, AlertCircle, Plus, Trash2, Server } from 'lucide-react';
import { useSettingsContext } from '../contexts/SettingsContext';
import { testConnection } from '../utils/api';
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
    // Build a throwaway settings-like object for testConnection
    const result = await testConnection({
      modelName: draft.modelName,
      baseUrl: draft.baseUrl,
      apiKey: draft.apiKey,
      maxTokens: draft.maxTokens,
      temperature: draft.temperature,
    } as any);
    setTestResult(result);
    setTesting(false);
  };

  const handleSetActive = () => {
    if (editingId) {
      switchProfile(editingId);
      // Save the draft first so the active profile has latest values
      if (draft) updateProfile(editingId, draft);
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
                    className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg cursor-pointer text-sm transition-colors
                      ${isEditing ? 'bg-sci-bg3 border border-sci-accent/30' : 'hover:bg-sci-bg3 border border-transparent'}`}
                  >
                    <Server size={14} className="text-sci-text2 shrink-0" />
                    <span className={`flex-1 truncate ${isEditing ? 'text-sci-text' : 'text-sci-text2'}`}>{p.name || '未命名'}</span>
                    {isActive && (
                      <span className="text-[10px] text-sci-accent bg-sci-accent/15 px-1.5 py-0.5 rounded shrink-0">当前</span>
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
            <button
              onClick={handleAdd}
              className="mt-2 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg
                border border-dashed border-sci-border text-sci-text2 text-xs
                hover:border-sci-accent/50 hover:text-sci-accent transition-colors"
            >
              <Plus size={14} />
              新增配置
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
                  <label className="text-sci-text2 text-xs block mb-1">Base URL</label>
                  <input value={draft.baseUrl} onChange={e => setDraft({ ...draft, baseUrl: e.target.value })}
                    placeholder="http://localhost:8000/v1"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-sm outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">API Key（可选）</label>
                  <input value={draft.apiKey} onChange={e => setDraft({ ...draft, apiKey: e.target.value })}
                    type="password" placeholder="留空表示不需要"
                    className="w-full bg-sci-bg3 border border-sci-border rounded-lg px-3 py-2 text-sci-text text-sm outline-none focus:border-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">Max Tokens: {draft.maxTokens}</label>
                  <input type="range" min={256} max={8192} step={256} value={draft.maxTokens}
                    onChange={e => setDraft({ ...draft, maxTokens: Number(e.target.value) })}
                    className="w-full accent-sci-accent" />
                </div>
                <div>
                  <label className="text-sci-text2 text-xs block mb-1">Temperature: {draft.temperature.toFixed(1)}</label>
                  <input type="range" min={0} max={2} step={0.1} value={draft.temperature}
                    onChange={e => setDraft({ ...draft, temperature: Number(e.target.value) })}
                    className="w-full accent-sci-accent" />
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

        {/* Actions */}
        <div className="mt-4 flex gap-3">
          {editingId !== activeProfile?.id && (
            <button onClick={handleSetActive}
              className="px-4 py-2 rounded-lg border border-sci-accent/50 text-sci-accent text-sm hover:bg-sci-accent/10 transition-colors">
              设为当前使用
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onClose}
            className="px-4 py-2 rounded-lg border border-sci-border text-sci-text2 text-sm hover:bg-sci-bg3 transition-colors">
            取消
          </button>
          <button onClick={handleSave} disabled={!draft}
            className="px-4 py-2 rounded-lg bg-sci-accent text-white text-sm hover:bg-sci-accent/80 neon-glow transition-colors disabled:opacity-30">
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
