import { Message } from '../../types';
import { MessageItem } from './MessageItem';
import { useAutoScroll } from '../../hooks/useAutoScroll';
import { useChatContext } from '../../contexts/ChatContext';

interface Props {
  messages: Message[];
}

export function MessageList({ messages }: Props) {
  const { streamState } = useChatContext();
  const scrollRef = useAutoScroll(streamState.isStreaming ? Date.now() : messages.length);

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
      {messages.map(msg => (
        <MessageItem key={msg.id} message={msg} />
      ))}
    </div>
  );
}
