import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { ChatStreamState, FileAttachment, Message, ToolCall } from '../types';
import { generateId } from '../utils/storage';
import { executeToolCalls, MAX_TOOL_LOOP, TOOL_LOOP_LIMIT_MARKER } from '../utils/tool-loop';
import { streamChat, buildApiUrl } from '@verve-gant/core';
import { useSettingsContext } from './SettingsContext';
import { useConversationContext } from './ConversationContext';
import { logRequest } from '../components/DebugDrawer';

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

// ── Context Provider ─────────────────────────────────

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { settings, activeProfile } = useSettingsContext();
  const { addMessageTo, updateMessageIn, currentMessages, activeConversationId, createConversation } = useConversationContext();

  // Use ref for currentMessages to avoid closure stale-value issues
  const messagesRef = useRef(currentMessages);
  messagesRef.current = currentMessages;

  const [streamState, setStreamState] = useState<ChatStreamState>({
    isStreaming: false, abortController: null, currentMessageId: null, error: null,
  });
  const [enableThinking, setEnableThinking] = useState(settings.enableThinkingByDefault);
  const [enableSearch, setEnableSearch] = useState(settings.enableSearchByDefault);

  /**
   * Process a streaming response and collect tokens, thinking, and tool calls.
   * 支持实时回调:每收到 token/thinking/tool_call 即调用对应回调,UI 逐字/逐块刷新
   * (而非缓冲到流结束)。返回最终累积数据 + 流式指标(供调试面板)。
   */
  const processStream = useCallback(async (
    profile: Parameters<typeof streamChat>[0],
    messages: Message[],
    opts: Parameters<typeof streamChat>[2],
    onProgress?: (patch: { content?: string; thinking?: string; toolCalls?: ToolCall[] }) => void,
  ): Promise<{
    content: string;
    thinking: string;
    toolCalls: ToolCall[];
    metrics: { ttft: number | null; tokenCount: number };
    httpStatus: number | null;
  }> => {
    let mainContent = '';
    let thinkingContent = '';
    const tcMap = new Map<number, ToolCall>();
    const streamStart = performance.now();
    let firstTokenTime: number | null = null; // TTFT(首 token 到达)
    let tokenCount = 0;
    let httpStatus: number | null = null;

    for await (const event of streamChat(profile, messages, opts)) {
      if (event.type === 'token') {
        if (firstTokenTime === null) firstTokenTime = Math.round(performance.now() - streamStart);
        tokenCount++;
        mainContent += event.content;
        onProgress?.({ content: mainContent });
      } else if (event.type === 'thinking') {
        thinkingContent += event.content;
        onProgress?.({ thinking: thinkingContent });
      } else if (event.type === 'tool_call') {
        const tcd = event.toolCall;
        const existing = tcMap.get(tcd.index) || {
          id: tcd.id || '',
          name: tcd.name || '',
          rawArguments: '',
        };
        if (tcd.id) existing.id = tcd.id;
        if (tcd.name) existing.name = tcd.name;
        if (tcd.argumentsDelta !== undefined) {
          existing.rawArguments += tcd.argumentsDelta;
        }
        try {
          existing.parsedArguments = JSON.parse(existing.rawArguments);
        } catch {
          // Keep raw only
        }
        tcMap.set(tcd.index, existing);
        onProgress?.({ toolCalls: Array.from(tcMap.values()) });
      } else if (event.type === 'done') {
        break;
      } else if (event.type === 'error') {
        // 错误事件可能带 HTTP 状态(见 streamChat 的 'OpenAI HTTP xxx' 格式)
        const m = event.content.match(/HTTP (\d{3})/);
        if (m) httpStatus = parseInt(m[1], 10);
        throw new Error(event.content);
      }
    }

    // Final parse attempt for tool call arguments
    const finalToolCalls = Array.from(tcMap.values()).map(tc => {
      if (!tc.parsedArguments) {
        try { tc.parsedArguments = JSON.parse(tc.rawArguments); } catch { /* keep raw */ }
      }
      return tc;
    });

    return {
      content: mainContent,
      thinking: thinkingContent,
      toolCalls: finalToolCalls,
      metrics: { ttft: firstTokenTime, tokenCount },
      httpStatus,
    };
  }, []);

  const sendMessage = useCallback(async (
    content: string,
    attachments: FileAttachment[] = [],
  ) => {
    if (streamState.isStreaming) return;
    const profile = activeProfile;
    if (!profile) {
      alert('请先在设置中配置模型');
      return;
    }

    // Auto-create a conversation if none is active
    let convId = activeConversationId;
    if (!convId) {
      convId = createConversation();
    }
    if (!convId) return;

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
      usedThinking: enableThinking,
      usedSearch: enableSearch,
    };
    addMessageTo(convId, assistantMsg);

    const abortController = new AbortController();
    setStreamState({
      isStreaming: true,
      abortController,
      currentMessageId: assistantMsg.id,
      error: null,
    });

    // Build the message history to send (exclude the current empty assistant message;
    // messagesRef.current includes userMsg because addMessageTo was called above)
    let allMessages = [...messagesRef.current];
    // Remove the last (still-empty) assistant message from the API payload
    if (allMessages.length > 0 && allMessages[allMessages.length - 1].id === assistantMsg.id) {
      allMessages = allMessages.slice(0, -1);
    }

    try {
      // ── First stream ──────────────────────────────────
      const reqStart = performance.now();
      const endpoint = buildApiUrl(profile.baseUrl, profile.protocol === 'openai' ? 'chat/completions' : 'messages');
      // 记录用于调试的请求体摘要(完整 messages,脱敏 apiKey)
      const dbgRequestBody = {
        protocol: profile.protocol,
        model: profile.modelName,
        baseUrl: profile.baseUrl,
        enableThinking,
        enableSearch,
        messageCount: allMessages.length,
        messages: allMessages.map(m => ({ role: m.role, content: (m.content || '').slice(0, 200), hasAttachments: !!m.attachments?.length, toolCalls: m.toolCalls?.length || 0 })),
      };
      const firstResult = await processStream(profile, allMessages, {
        enableThinking,
        enableSearch,
        signal: abortController.signal,
      }, (patch) => {
        // 实时刷新 UI(逐 token/逐块),让流式可见
        updateMessageIn(convId, assistantMsg.id, patch);
      });
      const reqDuration = Math.round(performance.now() - reqStart);
      logRequest({
        url: endpoint,
        method: 'POST',
        status: firstResult.httpStatus ?? 200,
        duration: reqDuration,
        ttft: firstResult.metrics.ttft,
        tokenCount: firstResult.metrics.tokenCount,
        thinkingLength: firstResult.thinking.length,
        toolCalls: firstResult.toolCalls.map(tc => ({ name: tc.name, args: tc.parsedArguments ? JSON.stringify(tc.parsedArguments) : tc.rawArguments })),
        loopCount: 0, // 首流还未进循环,后续会在循环结束时更新(见下方 loopComplete log)
        error: null,
        requestBody: dbgRequestBody,
        responsePreview: firstResult.content.slice(0, 800) + (firstResult.thinking ? `\n[思考 ${firstResult.thinking.length}字]` : ''),
      });

      // Ensure the UI has the content even if the loop continues
      updateMessageIn(convId, assistantMsg.id, {
        content: firstResult.content,
        thinkingContent: firstResult.thinking,
        toolCalls: firstResult.toolCalls.length > 0 ? firstResult.toolCalls : undefined,
        isStreaming: firstResult.toolCalls.length === 0 ? false : true, // keep streaming if tool loop
      });

      // ── Tool loop ─────────────────────────────────────
      let currentToolCalls = firstResult.toolCalls;
      let loopCount = 0;
      // Track the latest assistant message ID for tool results attachment
      let currentAssistantId = assistantMsg.id;

      while (currentToolCalls.length > 0 && loopCount < MAX_TOOL_LOOP) {
        loopCount++;

        // Add the current assistant message to the history (it now has content + toolCalls)
        allMessages = [...messagesRef.current];
        // Remove the last (still-being-processed) assistant message from API payload
        // and replace with the final version that includes toolCalls
        const lastAssistant = allMessages[allMessages.length - 1];
        if (lastAssistant && lastAssistant.id === currentAssistantId) {
          allMessages = allMessages.slice(0, -1);
          allMessages.push({
            ...lastAssistant,
            toolCalls: currentToolCalls,
            isStreaming: false,
          });
        }

        // Separate skill__ tools (skip) and host tools (execute)
        const hostToolCalls = currentToolCalls.filter(tc => !tc.name.startsWith('skill__'));
        const skillToolCalls = currentToolCalls.filter(tc => tc.name.startsWith('skill__'));

        // Execute host tools (synchronous simulation, no network needed)
        const hostResults = await executeToolCalls(hostToolCalls);

        // Create skill tool results (placeholder)
        const skillResults = await executeToolCalls(skillToolCalls);

        const allResults = [...hostResults, ...skillResults];

        // Update the assistant message with tool results
        const executableResults = allResults.filter(r => !r.name.startsWith('skill__'));
        if (executableResults.length > 0) {
          updateMessageIn(convId, currentAssistantId, {
            toolResults: executableResults,
            isStreaming: false,
          });
        } else {
          // No executable tools — mark as done
          updateMessageIn(convId, currentAssistantId, {
            isStreaming: false,
          });
        }

        // If no host tools were executed (all were skill__), we're done
        if (executableResults.length === 0) {
          currentToolCalls = [];
          break;
        }

        // Create tool result messages and add to conversation
        const toolResultMessages: Message[] = allResults.map(r => ({
          id: generateId(),
          role: 'tool' as const,
          content: r.content,
          tool_call_id: r.toolCallId,
          createdAt: Date.now(),
          isError: r.isError,
        }));

        for (const trMsg of toolResultMessages) {
          addMessageTo(convId, trMsg);
        }

        // Build the new message array for the API (includes all history + tool results)
        allMessages = [...messagesRef.current];

        // Create a new assistant message for the continuation
        const nextAssistantMsg: Message = {
          id: generateId(),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          isStreaming: true,
        };
        addMessageTo(convId, nextAssistantMsg);
        currentAssistantId = nextAssistantMsg.id;

        // Remove the empty assistant message from API payload
        if (allMessages.length > 0 && allMessages[allMessages.length - 1].id === nextAssistantMsg.id) {
          allMessages = allMessages.slice(0, -1);
        }

        // Stream the continuation
        setStreamState(prev => ({
          ...prev,
          currentMessageId: nextAssistantMsg.id,
        }));

        let nextResult: { content: string; thinking: string; toolCalls: ToolCall[]; metrics: { ttft: number | null; tokenCount: number }; httpStatus: number | null };
        const contStart = performance.now();
        try {
          nextResult = await processStream(profile, allMessages, {
            enableThinking,
            enableSearch,
            signal: abortController.signal,
          }, (patch) => {
            // 续写阶段同样实时刷新
            updateMessageIn(convId, nextAssistantMsg.id, patch);
          });
        } catch (e) {
          if ((e as Error).name === 'AbortError') {
            updateMessageIn(convId, nextAssistantMsg.id, { isStreaming: false });
          } else {
            updateMessageIn(convId, nextAssistantMsg.id, {
              isError: true,
              content: `错误: ${(e as Error).message}`,
              isStreaming: false,
            });
            // 续写出错也记录调试
            logRequest({
              url: endpoint,
              method: 'POST',
              status: null,
              duration: Math.round(performance.now() - contStart),
              error: (e as Error).message,
              requestBody: { loop: loopCount, ...dbgRequestBody },
              responsePreview: '',
            });
          }
          throw e; // re-throw for outer catch
        }

        // Update the new assistant message with streamed content
        updateMessageIn(convId, nextAssistantMsg.id, {
          content: nextResult.content,
          thinkingContent: nextResult.thinking,
          toolCalls: nextResult.toolCalls.length > 0 ? nextResult.toolCalls : undefined,
          isStreaming: nextResult.toolCalls.length > 0, // keep streaming if more tools
        });

        // 记录本轮续写请求(标记 loop 轮数)
        logRequest({
          url: endpoint,
          method: 'POST',
          status: nextResult.httpStatus ?? 200,
          duration: Math.round(performance.now() - contStart),
          ttft: nextResult.metrics.ttft,
          tokenCount: nextResult.metrics.tokenCount,
          thinkingLength: nextResult.thinking.length,
          toolCalls: nextResult.toolCalls.map(tc => ({ name: tc.name, args: tc.parsedArguments ? JSON.stringify(tc.parsedArguments) : tc.rawArguments })),
          loopCount,
          error: null,
          requestBody: { loop: loopCount, ...dbgRequestBody },
          responsePreview: `[续写第${loopCount}轮] ` + nextResult.content.slice(0, 600),
        });

        currentToolCalls = nextResult.toolCalls;
      }

      // ── Loop complete — finalize ──
      // Mark the last assistant message as done if still streaming
      if (currentAssistantId) {
        updateMessageIn(convId, currentAssistantId, { isStreaming: false });
      } else {
        updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
      }

      // 若循环因达到上限而退出(此时仍有未消费的 tool_calls),附加可见标记。
      // 见 tool-loop.ts MAX_TOOL_LOOP / TOOL_LOOP_LIMIT_MARKER,TEST_CN TC2-01。
      if (currentToolCalls.length > 0) {
        const markerId = currentAssistantId || assistantMsg.id;
        const prev = messagesRef.current.find(m => m.id === markerId);
        const prevContent = prev?.content ?? '';
        // 避免重复追加(如重试场景)
        if (!prevContent.includes(TOOL_LOOP_LIMIT_MARKER)) {
          const sep = prevContent && !prevContent.endsWith('\n') ? '\n\n' : (prevContent ? '\n' : '');
          updateMessageIn(convId, markerId, {
            content: `${prevContent}${sep}⚠️ ${TOOL_LOOP_LIMIT_MARKER}`,
          });
        }
      }

      setStreamState({ isStreaming: false, abortController: null, currentMessageId: null, error: null });
    } catch (e) {
      const errMsg = (e as Error).message;
      // 记录失败的请求到调试面板(真实状态=null,显示错误)
      if ((e as Error).name !== 'AbortError') {
        logRequest({
          url: buildApiUrl(profile.baseUrl, profile.protocol === 'openai' ? 'chat/completions' : 'messages'),
          method: 'POST',
          status: null,
          duration: 0,
          error: errMsg,
          requestBody: { protocol: profile.protocol, model: profile.modelName, baseUrl: profile.baseUrl, enableThinking, enableSearch },
          responsePreview: '',
        });
      }
      if ((e as Error).name === 'AbortError') {
        updateMessageIn(convId, assistantMsg.id, { isStreaming: false });
      } else {
        updateMessageIn(convId, assistantMsg.id, { isError: true, content: `错误: ${errMsg}`, isStreaming: false });
      }
      setStreamState({
        isStreaming: false,
        abortController: null,
        currentMessageId: null,
        error: errMsg,
      });
    }
  }, [activeConversationId, streamState.isStreaming, activeProfile, enableThinking, enableSearch, addMessageTo, updateMessageIn, createConversation, processStream]);

  const stopGeneration = useCallback(() => {
    streamState.abortController?.abort();
  }, [streamState.abortController]);

  const retryLastMessage = useCallback(async () => {
    if (streamState.isStreaming) return;
    const msgs = messagesRef.current;
    const lastUserMsg = [...msgs].reverse().find(m => m.role === 'user');
    if (!lastUserMsg) return;
    const lastAssistantMsg = [...msgs].reverse().find(m => m.role === 'assistant' && m.isError);
    if (lastAssistantMsg && activeConversationId) {
      updateMessageIn(activeConversationId, lastAssistantMsg.id, { isError: false, content: '', isStreaming: true });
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
