import { useConversationContext } from '../../contexts/ConversationContext';
import { useChatContext } from '../../contexts/ChatContext';
import { ConversationItem } from './ConversationItem';

export function ConversationList() {
  const { conversations, activeConversationId, switchConversation } = useConversationContext();
  const { stopGeneration, streamState } = useChatContext();

  const handleSwitch = (id: string) => {
    // Stop any ongoing generation before switching conversation
    if (streamState.isStreaming) {
      stopGeneration();
    }
    switchConversation(id);
  };

  if (conversations.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-sci-text2 text-sm px-4">
        暂无对话
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
      {conversations.map(conv => (
        <ConversationItem
          key={conv.id}
          conversation={conv}
          isActive={conv.id === activeConversationId}
          onSelect={() => handleSwitch(conv.id)}
        />
      ))}
    </div>
  );
}
