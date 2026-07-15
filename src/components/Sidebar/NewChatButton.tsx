import { Plus } from 'lucide-react';
import { useConversationContext } from '../../contexts/ConversationContext';
import { useChatContext } from '../../contexts/ChatContext';

export function NewChatButton() {
  const { createConversation } = useConversationContext();
  const { stopGeneration, streamState } = useChatContext();

  const handleNewChat = () => {
    // Stop any ongoing generation before creating a new conversation
    if (streamState.isStreaming) {
      stopGeneration();
    }
    createConversation();
  };

  return (
    <div className="px-3 pt-3">
      <button
        onClick={handleNewChat}
        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg
          bg-sci-accent2/20 border border-sci-accent2/40 text-sci-accent2
          hover:bg-sci-accent2/30 hover:border-sci-accent2/60 transition-all
          text-sm font-medium"
      >
        <Plus size={16} />
        新对话
      </button>
    </div>
  );
}
