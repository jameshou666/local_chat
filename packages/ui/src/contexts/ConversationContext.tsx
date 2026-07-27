import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { Conversation, Message } from '../types';
import {
  loadConversations, saveConversations,
  loadMessages, saveMessages,
  loadActiveConversationId, saveActiveConversationId,
  generateId, deleteConversation as deleteConvStorage,
} from '../utils/storage';

interface ConversationContextValue {
  conversations: Conversation[];
  activeConversationId: string | null;
  currentMessages: Message[];
  createConversation: () => string;
  switchConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  addMessageTo: (convId: string, message: Message) => void;
  updateMessageIn: (convId: string, messageId: string, partial: Partial<Message>) => void;
  setActiveConversationId: (id: string) => void;
  clearActive: () => void;
}

const ConversationContext = createContext<ConversationContextValue | null>(null);

export function ConversationProvider({ children }: { children: React.ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const loaded = loadConversations();
    return loaded;
  });
  const [activeId, setActiveIdState] = useState<string | null>(loadActiveConversationId);

  // On page load, clean up any messages stuck in isStreaming:true (from browser refresh during stream)
  const [currentMessages, setCurrentMessages] = useState<Message[]>(() => {
    if (!activeId) return [];
    const msgs = loadMessages(activeId);
    const needsCleanup = msgs.some(m => m.isStreaming);
    if (needsCleanup) {
      const cleaned = msgs.map(m => m.isStreaming ? { ...m, isStreaming: false } : m);
      saveMessages(activeId, cleaned);
      return cleaned;
    }
    return msgs;
  });

  // Also clean up all other conversations' stuck messages on load
  useState(() => {
    const allConvs = loadConversations();
    allConvs.forEach(conv => {
      if (conv.id === activeId) return; // already cleaned above
      const msgs = loadMessages(conv.id);
      if (msgs.some(m => m.isStreaming)) {
        const cleaned = msgs.map(m => m.isStreaming ? { ...m, isStreaming: false } : m);
        saveMessages(conv.id, cleaned);
      }
    });
    return null; // this useState is just for side-effect, value unused
  });

  // Use ref to always have latest currentMessages available (solves closure stale-value problem)
  const messagesRef = useRef(currentMessages);
  messagesRef.current = currentMessages;

  // Use ref for activeId so sendMessage can set it synchronously after createConversation.
  // CRITICAL: do NOT do `activeIdRef.current = activeId` in render body — that would overwrite
  // the synchronously-set ref value back to the (still-stale) state value during the render
  // that happens between setActiveId(id) and the state actually updating.
  const activeIdRef = useRef(activeId);
  // Keep ref in sync with state via effect (runs AFTER render commit, safe)
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const setActiveId = useCallback((id: string | null) => {
    activeIdRef.current = id; // sync immediately for synchronous callers
    setActiveIdState(id);
    if (id) {
      saveActiveConversationId(id);
    } else {
      saveActiveConversationId(null);
    }
  }, []);

  const refreshMessages = useCallback((convId: string | null) => {
    if (convId) {
      const msgs = loadMessages(convId);
      setCurrentMessages(msgs);
      messagesRef.current = msgs;
    } else {
      setCurrentMessages([]);
      messagesRef.current = [];
    }
  }, []);

  const createConversation = useCallback(() => {
    const id = generateId();
    const now = Date.now();
    const conv: Conversation = {
      id,
      title: '新对话',
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      modelUsed: '',
    };
    const updated = [conv, ...conversations];
    setConversations(updated);
    saveConversations(updated);
    saveMessages(id, []);
    setActiveId(id);
    setCurrentMessages([]);
    messagesRef.current = [];
    return id;
  }, [conversations, setActiveId]);

  const switchConversation = useCallback((id: string) => {
    setActiveId(id);
    refreshMessages(id);
  }, [refreshMessages, setActiveId]);

  const deleteConversationFn = useCallback((id: string) => {
    deleteConvStorage(id);
    const updated = conversations.filter(c => c.id !== id);
    setConversations(updated);
    if (activeIdRef.current === id) {
      const nextId = updated.length > 0 ? updated[0].id : null;
      setActiveId(nextId);
      refreshMessages(nextId);
    }
  }, [conversations, refreshMessages, setActiveId]);

  const renameConversation = useCallback((id: string, title: string) => {
    const updated = conversations.map(c => c.id === id ? { ...c, title } : c);
    setConversations(updated);
    saveConversations(updated);
  }, [conversations]);

  // addMessageTo: accepts explicit convId; checks activeIdRef.current (sync) not state
  const addMessageTo = useCallback((convId: string, message: Message) => {
    // Only update React state if this is the active conversation
    if (convId === activeIdRef.current) {
      const newMsgs = [...messagesRef.current, message];
      setCurrentMessages(newMsgs);
      messagesRef.current = newMsgs;
    }

    // Always persist to localStorage
    const storedMsgs = loadMessages(convId);
    const allMsgs = [...storedMsgs, message];
    saveMessages(convId, allMsgs);

    // Update conversation metadata (title auto-gen, updatedAt, messageCount)
    // Use functional update so we don't clobber a conversation just created in the same tick
    // (createConversation → setConversations, then addMessageTo → setConversations must merge, not overwrite)
    setConversations(prev => {
      const updatedConvs = prev.map(c => {
        if (c.id !== convId) return c;
        const title = c.title === '新对话' && message.role === 'user'
          ? message.content.slice(0, 20).replace(/\n/g, ' ')
          : c.title;
        return {
          ...c,
          title,
          updatedAt: Date.now(),
          messageCount: allMsgs.length,
        };
      });
      saveConversations(updatedConvs);
      return updatedConvs;
    });
  }, []);

  // updateMessageIn: accepts explicit convId; checks activeIdRef.current (sync) not state
  const updateMessageIn = useCallback((convId: string, messageId: string, partial: Partial<Message>) => {
    if (convId === activeIdRef.current) {
      const newMsgs = messagesRef.current.map(m => m.id === messageId ? { ...m, ...partial } : m);
      setCurrentMessages(newMsgs);
      messagesRef.current = newMsgs;
      // Save on completion (not during streaming to avoid excessive writes)
      if (partial.isStreaming === false || partial.isError) {
        saveMessages(convId, newMsgs);
      }
    } else {
      // For non-active conversations, just update localStorage
      const storedMsgs = loadMessages(convId);
      const newMsgs = storedMsgs.map(m => m.id === messageId ? { ...m, ...partial } : m);
      if (partial.isStreaming === false || partial.isError) {
        saveMessages(convId, newMsgs);
      }
    }
  }, []);

  const clearActive = useCallback(() => {
    setActiveId(null);
    setCurrentMessages([]);
    messagesRef.current = [];
  }, [setActiveId]);

  return (
    <ConversationContext.Provider value={{
      conversations,
      activeConversationId: activeId,
      currentMessages,
      createConversation,
      switchConversation,
      deleteConversation: deleteConversationFn,
      renameConversation,
      addMessageTo,
      updateMessageIn,
      setActiveConversationId: setActiveId,
      clearActive,
    }}>
      {children}
    </ConversationContext.Provider>
  );
}

export function useConversationContext() {
  const ctx = useContext(ConversationContext);
  if (!ctx) throw new Error('useConversationContext must be used within ConversationProvider');
  return ctx;
}
