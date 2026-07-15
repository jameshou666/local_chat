// utils/storage.ts - localStorage 工具

import type { Settings, Conversation, Message } from '../types';

const STORAGE_KEYS = {
  SETTINGS: 'local_chat_settings',
  CONVERSATIONS: 'local_chat_conversations',
  ACTIVE_CONVERSATION: 'local_chat_active_conversation',
  TTFT_HISTORY: 'local_chat_ttft_history',
};

export function getMessagesKey(convId: string): string {
  return `local_chat_messages_${convId}`;
}

// Settings
export function loadSettings(): Settings | null {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

// Conversations
export function loadConversations(): Conversation[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.CONVERSATIONS);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(conversations));
}

// Messages per conversation
export function loadMessages(convId: string): Message[] {
  try {
    const data = localStorage.getItem(getMessagesKey(convId));
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveMessages(convId: string, messages: Message[]): void {
  localStorage.setItem(getMessagesKey(convId), JSON.stringify(messages));
}

// Active conversation
export function loadActiveConversationId(): string | null {
  return localStorage.getItem(STORAGE_KEYS.ACTIVE_CONVERSATION);
}

export function saveActiveConversationId(convId: string): void {
  localStorage.setItem(STORAGE_KEYS.ACTIVE_CONVERSATION, convId);
}

// TTFT history for progress bar
export function loadTtftHistory(): number[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.TTFT_HISTORY);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveTtftHistory(ttft: number[]): void {
  // Keep only last 10 entries
  const trimmed = ttft.slice(-10);
  localStorage.setItem(STORAGE_KEYS.TTFT_HISTORY, JSON.stringify(trimmed));
}

// Cleanup stale streaming states on page load (评审 1.9)
export function cleanupStaleStreamingStates(): void {
  const THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
  const now = Date.now();
  const conversations = loadConversations();
  
  for (const conv of conversations) {
    const messages = loadMessages(conv.id);
    let hasChanges = false;
    
    for (const msg of messages) {
      if (msg.isStreaming && (now - msg.createdAt) > THRESHOLD_MS) {
        msg.isStreaming = false;
        hasChanges = true;
      }
    }
    
    if (hasChanges) {
      saveMessages(conv.id, messages);
    }
  }
}

// Clear all data
export function clearAllData(): void {
  Object.values(STORAGE_KEYS).forEach(key => {
    localStorage.removeItem(key);
  });
  
  // Also remove message keys
  const conversations = loadConversations();
  conversations.forEach(conv => {
    localStorage.removeItem(getMessagesKey(conv.id));
  });
}
