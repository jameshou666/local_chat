import { MessageList } from './MessageList';
import { InputArea } from './InputArea';
import { useConversationContext } from '../../contexts/ConversationContext';
import { MessageSquare } from 'lucide-react';

export function ChatArea() {
  const { activeConversationId, currentMessages } = useConversationContext();

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <div className="bg-grid absolute inset-0" />
      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {!activeConversationId ? (
          <div className="flex-1 flex flex-col items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-sci-accent2/20 border border-sci-accent2/40 flex items-center justify-center">
              <MessageSquare size={28} className="text-sci-accent2" />
            </div>
            <h2 className="text-sci-text text-xl font-medium mt-4">Local Chat</h2>
            <p className="text-sci-text2 text-sm">输入消息即可开始聊天</p>
          </div>
        ) : (
          <MessageList messages={currentMessages} />
        )}
        <InputArea />
      </div>
    </div>
  );
}
