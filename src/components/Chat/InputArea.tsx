import { useState, useRef } from 'react';
import { Send, Paperclip, Brain, Search } from 'lucide-react';
import { useChatContext } from '../../contexts/ChatContext';
import { useFileUpload } from '../../hooks/useFileUpload';
import { ToggleSwitch } from './ToggleSwitch';
import { StopButton } from './StopButton';
import { FilePreview } from './FilePreview';

export function InputArea() {
  const { sendMessage, stopGeneration, streamState, enableThinking, enableSearch, setEnableThinking, setEnableSearch } = useChatContext();
  const { attachments, error, addFiles, removeAttachment, clearAttachments } = useFileUpload();
  const [inputText, setInputText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSend = async () => {
    if (!inputText.trim() && attachments.length === 0) return;
    await sendMessage(inputText.trim(), attachments);
    setInputText('');
    clearAttachments();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
  };

  return (
    <div className="border-t border-sci-border bg-sci-bg2/80 backdrop-blur-md">
      {/* Search mode indicator */}
      {enableSearch && (
        <div className="px-4 pt-2 text-xs text-sci-accent flex items-center gap-1">
          🔍 搜索增强模式已开启
        </div>
      )}

      {/* File preview bar */}
      {attachments.length > 0 && (
        <FilePreview attachments={attachments} onRemove={removeAttachment} />
      )}

      {/* Error from file upload */}
      {error && (
        <div className="px-4 py-1 text-xs text-red-400">{error}</div>
      )}

      {/* Controls row */}
      <div className="px-4 py-2 flex items-center gap-2">
        <button onClick={() => fileInputRef.current?.click()}
          className="p-2 rounded-lg hover:bg-sci-bg3 text-sci-text2 hover:text-sci-accent transition-colors"
          title="上传文件">
          <Paperclip size={18} />
        </button>
        <input ref={fileInputRef} type="file" multiple accept="image/*,video/mp4,video/webm"
          onChange={handleFileSelect} className="hidden" />

        <ToggleSwitch label="深度思考" icon={<Brain size={16} />} active={enableThinking} onChange={setEnableThinking} color="accent2" />
        <ToggleSwitch label="搜索" icon={<Search size={16} />} active={enableSearch} onChange={setEnableSearch} color="accent" />

        {streamState.isStreaming ? (
          <StopButton onClick={stopGeneration} />
        ) : null}
      </div>

      {/* Input + send row */}
      <div className="px-4 pb-4 flex items-center gap-2"
        onDragOver={e => e.preventDefault()} onDrop={handleDrop}>
        <textarea
          value={inputText}
          onChange={e => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入消息... (Shift+Enter 换行)"
          rows={1}
          className="flex-1 bg-sci-bg3 border border-sci-border rounded-lg px-4 py-3
            text-sci-text text-sm resize-none outline-none
            focus:border-sci-accent transition-colors
            placeholder:text-sci-text2/50
            max-h-32 overflow-y-auto"
          style={{ minHeight: '44px' }}
          disabled={streamState.isStreaming}
        />
        {!streamState.isStreaming && (
          <button
            onClick={handleSend}
            disabled={!inputText.trim() && attachments.length === 0}
            className="p-3 rounded-lg bg-sci-accent text-white
              hover:bg-sci-accent/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed
              neon-glow"
            title="发送"
          >
            <Send size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
