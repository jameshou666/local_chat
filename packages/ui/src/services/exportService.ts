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
      return `## ${m.role === 'user' ? '用户' : '助手'}\n\n${content}`;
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

/**
 * Export all data (settings + conversations + messages) as a single JSON file.
 * Works with both FSA and localStorage storage backends.
 */
export async function exportAllData(): Promise<void> {
  const { loadSettings, loadConvList, loadMessages } = await import('../utils/fs-storage');
  const settings = await loadSettings();
  const convs = (await loadConvList()) || [];
  const conversationsData = await Promise.all(
    convs.map(async (c: any) => ({
      ...c,
      messages: (await loadMessages(c.id)) || [],
    }))
  );
  const exportData = {
    settings,
    conversations: conversationsData,
    exportedAt: new Date().toISOString(),
    version: '1.0',
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `verve-gant-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Import all data from a JSON file. Restores settings, conversations, and messages.
 */
export async function importAllData(file: File): Promise<{ success: boolean; message: string }> {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data.settings) {
      return { success: false, message: '无效的备份文件：缺少 settings' };
    }

    const { saveSettings, saveConvList, saveMessages } = await import('../utils/fs-storage');
    await saveSettings(data.settings);

    if (data.conversations && Array.isArray(data.conversations)) {
      const convs = data.conversations.map((c: any) => ({
        id: c.id,
        title: c.title || '导入对话',
        createdAt: c.createdAt || Date.now(),
        updatedAt: c.updatedAt || Date.now(),
        messageCount: c.messages?.length || 0,
        modelUsed: c.modelUsed || '',
      }));
      await saveConvList(convs);

      for (const c of data.conversations) {
        if (c.messages?.length) {
          await saveMessages(c.id, c.messages, true);
        }
      }
    }

    return { success: true, message: `导入完成: ${data.conversations?.length || 0} 个对话` };
  } catch (e) {
    return { success: false, message: `导入失败: ${(e as Error).message}` };
  }
}
