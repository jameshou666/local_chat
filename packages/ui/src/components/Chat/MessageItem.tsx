import { Message } from '../../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ThinkingBlock } from './ThinkingBlock';
import { ToolCallCard } from './ToolCallCard';
import { User, RefreshCw } from 'lucide-react';
import { useChatContext } from '../../contexts/ChatContext';

interface Props {
  message: Message;
}

export function MessageItem({ message }: Props) {
  const isUser = message.role === 'user';
  const isAssistant = message.role === 'assistant';
  const { retryLastMessage } = useChatContext();

  return (
    <div
      className={`flex gap-3 ${
        isUser ? 'justify-end animate-slide-in-right' : 'justify-start animate-slide-in-left'
      }`}
    >
      {/* Assistant avatar (left) */}
      {isAssistant && (
        <div className="w-8 h-8 rounded-full bg-sci-accent2/20 border border-sci-accent2/40 flex items-center justify-center shrink-0 mt-1">
          <span className="text-sci-accent2 text-sm font-medium">AI</span>
        </div>
      )}

      {/* Message body */}
      <div className={`max-w-[80%] rounded-2xl ${
        isUser
          ? 'bg-sci-bg3 px-4 py-2.5 rounded-tr-sm'
          : message.isError
            ? 'bg-red-500/10 border border-red-500/30 px-4 py-3 rounded-tl-sm'
            : 'px-1 py-1 rounded-tl-sm'
      }`}>
        {/* Thinking block — only rendered when there is thinking content.
            When deep thinking is OFF, models return no reasoning_content, so this
            block never appears. */}
        {message.thinkingContent && (
          <ThinkingBlock content={message.thinkingContent} isStreaming={message.isStreaming && !message.content} />
        )}

        {/* Attachments preview for user messages */}
        {message.attachments?.map(att => (
          <div key={att.id} className="mb-2">
            {att.type === 'image' ? (
              <img src={att.thumbnailUrl || att.base64Data} alt={att.name}
                className="max-h-48 rounded-lg border border-sci-border" />
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 bg-sci-bg3 rounded-lg border border-sci-border">
                <span className="text-sci-accent">🎬</span>
                <span className="text-sci-text2 text-sm">{att.name}</span>
              </div>
            )}
          </div>
        ))}

        {/* Content */}
        {message.content && (
          <div
            className="text-sm leading-relaxed"
            style={{ color: isUser ? '#e8e8f0' : '#e8e8f0' }}
          >
            {isUser ? (
              <span className="whitespace-pre-wrap break-words">{message.content}</span>
            ) : (
              <MarkdownRenderer content={message.content} />
            )}
            {message.isStreaming && !message.isError && (
              <span className="inline-block w-1.5 h-4 bg-sci-accent animate-pulse ml-0.5 rounded align-middle" />
            )}
          </div>
        )}

        {/* Tool calls — rendered for assistant messages with toolCalls */}
        {isAssistant && message.toolCalls && message.toolCalls.length > 0 && (
          <div className="mt-2">
            <ToolCallCard
              toolCalls={message.toolCalls}
              toolResults={message.toolResults}
              isStreaming={!!message.isStreaming}
            />
          </div>
        )}

        {/* Show streaming cursor even when content is empty (assistant still thinking/searching) */}
        {isAssistant && message.isStreaming && !message.content && !message.thinkingContent && (
          <div className="flex items-center gap-2 text-sci-text2 text-sm py-1">
            <span className="inline-block w-1.5 h-4 bg-sci-accent animate-pulse rounded" />
            <span className="animate-pulse">等待回复...</span>
          </div>
        )}

        {/* Retry button for error messages */}
        {message.isError && (
          <button
            onClick={retryLastMessage}
            className="mt-2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg
              bg-sci-bg3 border border-sci-border text-sci-text2
              hover:text-sci-accent hover:border-sci-accent/50 transition-all text-xs"
          >
            <RefreshCw size={14} />
            重试
          </button>
        )}
      </div>

      {/* User avatar (right) */}
      {isUser && (
        <div className="w-8 h-8 rounded-full bg-sci-accent/20 border border-sci-accent/40 flex items-center justify-center shrink-0 mt-1">
          <User size={16} className="text-sci-accent" />
        </div>
      )}
    </div>
  );
}
