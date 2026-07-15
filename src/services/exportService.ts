import { Message } from '../types';
import { load } from '../utils/storage';

export interface ExportOptions {
  format: 'markdown' | 'json';
  conversationIds: string[];
  includeThinking: boolean;
}

export async function exportConversations(options: ExportOptions): Promise<void> {
  switch (options.format) {
    case 'markdown': return exportAsMarkdown(options);
    case 'json': return exportAsJSON(options);
  }
}

async function exportAsMarkdown(options: ExportOptions): Promise<void> {
  const allMessages = options.conversationIds.map(id =>
    load<Message[]>(`local_chat_messages_${id}`, [])
  );
  const md = allMessages.map(msgs =>
    msgs.map(m => {
      let content = m.content;
      if (options.includeThinking && m.thinkingContent) {
        content = `**思考过程:**\n${m.thinkingContent}\n\n---\n\n${content}`;
      }
      return `## ${m.role === 'user' ? '👤 用户' : '🤖 助手'}\n\n${content}`;
    }).join('\n\n---\n\n')
  ).join('\n\n---\n\n');

  const blob = new Blob([md], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'chat-export.md';
  a.click(); URL.revokeObjectURL(url);
}

async function exportAsJSON(options: ExportOptions): Promise<void> {
  const data = options.conversationIds.map(id => ({
    id,
    messages: load<Message[]>(`local_chat_messages_${id}`, []),
  }));
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'chat-export.json';
  a.click(); URL.revokeObjectURL(url);
}
