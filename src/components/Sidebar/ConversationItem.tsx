import { useState } from 'react';
import { Trash2, Pencil, Check, X } from 'lucide-react';
import { Conversation } from '../../types';
import { useConversationContext } from '../../contexts/ConversationContext';

interface Props {
  conversation: Conversation;
  isActive: boolean;
  onSelect: () => void;
}

export function ConversationItem({ conversation, isActive, onSelect }: Props) {
  const { deleteConversation, renameConversation } = useConversationContext();
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(conversation.title);

  const handleRename = () => {
    renameConversation(conversation.id, editTitle.trim() || conversation.title);
    setEditing(false);
  };

  const formatDate = (ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    if (diff < 172800000) return '昨天';
    return new Date(ts).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  };

  return (
    <div
      onClick={onSelect}
      className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all text-sm
        ${isActive
          ? 'bg-sci-bg3 border border-sci-accent/30 text-sci-text'
          : 'hover:bg-sci-bg3 text-sci-text2 hover:text-sci-text'
        }`}
    >
      {/* Title */}
      {editing ? (
        <div className="flex-1 flex items-center gap-1">
          <input
            value={editTitle}
            onChange={e => setEditTitle(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setEditing(false); }}
            className="flex-1 bg-sci-bg px-2 py-1 rounded text-sci-text text-sm border border-sci-border focus:border-sci-accent outline-none"
            autoFocus
          />
          <button onClick={handleRename} className="p-1 text-green-400 hover:text-green-300"><Check size={14} /></button>
          <button onClick={() => setEditing(false)} className="p-1 text-red-400 hover:text-red-300"><X size={14} /></button>
        </div>
      ) : (
        <div className="flex-1 min-w-0">
          <div className="truncate">{conversation.title}</div>
          <div className="text-xs text-sci-text2/60">{formatDate(conversation.updatedAt)}</div>
        </div>
      )}

      {/* Action buttons (show on hover, hide when editing) */}
      {!editing && (
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => { e.stopPropagation(); setEditing(true); setEditTitle(conversation.title); }}
            className="p-1 rounded hover:bg-sci-bg text-sci-text2 hover:text-sci-accent transition-colors"
            title="重命名"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); deleteConversation(conversation.id); }}
            className="p-1 rounded hover:bg-sci-bg text-sci-text2 hover:text-red-400 transition-colors"
            title="删除"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
