import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { ChatStreamState, FileAttachment, Message } from '../types';
import { generateId } from '../utils/storage';
import { buildRequestBody, parseSSEStream } from '../utils/api';
import { useSettingsContext } from './SettingsContext';
import { useConversationContext } from './ConversationContext';

interface ChatContextValue {
  streamState: ChatStreamState;
  enableThinking: boolean;
  enableSearch: boolean;
  setEnableThinking: (v: boolean) => void;
  setEnableSearch: (v: boolean) => void;
  sendMessage: (content: string, attachments?: FileAttachment[]) => Promise<void>;
  stopGeneration: () => void;
  retryLastMessage: () => Promise<void>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useSettingsContext();
  const { addMessageTo, updateMessageIn, currentMessages, activeConversationId, createConversation } = useConversationContext();

  // Use ref for currentMessages to avoid closure stale-value issues
  const messagesRef = useRef(currentMessages);
  messagesRef.current = currentMessages;

  const [streamState, setStreamState] = useState<ChatStreamState>({
    isStreaming: false, abortController: null, currentMessageId: null, error: null,
  });
  const [enableThinking, setEnableThinking] = useState(settings.enableThinkingByDefault);
  const [enableSearch, setEnableSearch] = useState(settings.enableSearchByDefault);

  const sendMessage = useCallback(async (
    content: string,
    attachments: FileAttachment[] = []
  ) => {
    if (streamState.isStreaming) return;

    // Auto-create a conversation if none is active
    let convId = activeConversationId;
    if (!convId) {
      convId = createConversation();
    }

    if (!convId) return; // Safety check

    // Create user message
    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content,
      attachments: attachments.length ? attachments : undefined,
      createdAt: Date.now(),
    };
    addMessageTo(convId, userMsg);

    // Create empty assistant message placeholder
    const assistantMsg: Message = {
      id: generateId(),
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      isStreaming: true,
    };
    addMessageTo(convId, assistantMsg);

    const abortController = new AbortController();
    setStreamState({
      isStreaming: true,
      abortController,
      currentMessageId: assistantMsg.id,
      error: null,
    });

    // Build request with latest messages (from ref) + the new user message
    // Note: assistantMsg should NOT be sent to API (it's empty and still streaming)
    const allKnownMessages = [...messagesRef.current, userMsg];
    const body = buildRequestBody(settings, allKnownMessages, {
      enableThinking,
      enableSearch,
    });

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

      const response = await fetch(`${settings.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: abortController.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }

      let mainContent = '';
      let thinkingContent = '';

      for await (const event of parseSSEStream(response)) {
        if (event.type === 'token') {
          mainContent += event.content;
          updateMessageIn(convId, assistantMsg.id, { content: mainContent });
        } else if (event.type === 'thinking') {
          thinkingContent += event.content;
          updateMessageIn(convId, assistantMsg.id, { thinkingContent });
        } else if (event.type === 'done') {
          break;
        }
      }

      // Post-process: detect <tool_call>/arbeitet tags for non-DeepSeek thinking content
      if (!thinkingContent && mainContent) {
        const thinkPattern = /^<lemma>(.*?)<\/lemma>/s;
        const match = mainContent.match(thinkPattern);
        if (match) {
          thinkingContent = match[1];
          mainContent = mainContent.slice(match[0].length).trim();
          updateMessageIn(convId, assistantMsg.id, { content: mainContent, thinkingContent });
        }
      }

      updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
      setStreamState({ isStreaming: false, abortController: null, currentMessageId: null, error: null });
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
      } else {
        updateMessageIn(convId, assistantMsg.id, { isError: true, content: `错误: ${(e as Error).message}` });
      }
      setStreamState({
        isStreaming: false,
        abortController: null,
        currentMessageId: null,
        error: (e as Error).message,
      });
    }
  }, [activeConversationId, streamState.isStreaming, settings, enableThinking, enableSearch, addMessageTo, updateMessageIn, createConversation]);

  const stopGeneration = useCallback(() => {
    streamState.abortController?.abort();
  }, [streamState.abortController]);

  // Retry: find the last user message in current conversation and resend it
  const retryLastMessage = useCallback(async () => {
    if (streamState.isStreaming) return;
    const msgs = messagesRef.current;
    // Find the last user message
    const lastUserMsg = [...msgs].reverse().find(m => m.role === 'user');
    if (!lastUserMsg) return;
    // Remove the last assistant message (which is the error message)
    const lastAssistantMsg = [...msgs].reverse().find(m => m.role === 'assistant' && m.isError);
    if (lastAssistantMsg && activeConversationId) {
      updateMessageIn(activeConversationId, lastAssistantMsg.id, { isError: false, content: '', isStreaming: true });
      // Re-send with just the user message content
      await sendMessage(lastUserMsg.content, lastUserMsg.attachments || []);
    } else {
      await sendMessage(lastUserMsg.content, lastUserMsg.attachments || []);
    }
  }, [streamState.isStreaming, activeConversationId, updateMessageIn, sendMessage]);

  return (
    <ChatContext.Provider value={{
      streamState,
      enableThinking,
      enableSearch,
      setEnableThinking,
      setEnableSearch,
      sendMessage,
      stopGeneration,
      retryLastMessage,
    }}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChatContext() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChatContext must be used within ChatProvider');
  return ctx;
}
