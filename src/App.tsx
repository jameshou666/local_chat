// App.tsx - 根布局组件

import React from 'react';

export default function App() {
  return (
    <div className="min-h-screen bg-sci-bg text-sci-text flex">
      {/* Sidebar */}
      <aside className="w-64 bg-sci-bg2 border-r border-sci-border flex-shrink-0">
        <div className="p-4">
          <h1 className="text-xl font-bold text-sci-accent">Local Chat UI</h1>
          <p className="text-xs text-sci-text2 mt-1">科技感 AI 对话界面</p>
        </div>
        
        {/* Conversation list placeholder */}
        <div className="px-4 py-2">
          <button className="w-full py-2 px-4 bg-sci-accent/20 hover:bg-sci-accent/30 text-sci-accent rounded border border-sci-accent/50 transition-colors">
            + 新建对话
          </button>
        </div>
        
        <nav className="mt-4 px-2">
          <p className="text-sm text-sci-text2 px-2">对话列表（开发中）...</p>
        </nav>
      </aside>
      
      {/* Main chat area */}
      <main className="flex-1 flex flex-col">
        {/* Messages area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="text-center text-sci-text2 py-20">
              <h2 className="text-2xl font-bold mb-2">欢迎使用 Local Chat UI</h2>
              <p>纯前端本地 AI 对话界面，支持深度思考模式和多模态输入</p>
              <p className="mt-4 text-sm">请配置模型后开始对话</p>
            </div>
          </div>
        </div>
        
        {/* Input area placeholder */}
        <div className="border-t border-sci-border p-4 bg-sci-bg2">
          <div className="max-w-3xl mx-auto">
            <textarea
              className="w-full bg-sci-bg3 border border-sci-border rounded-lg p-3 text-sci-text placeholder-sci-text2 focus:outline-none focus:border-sci-accent resize-none"
              placeholder="输入消息... (Enter 发送，Shift+Enter 换行)"
              rows={3}
              disabled
            />
            <p className="text-xs text-sci-text2 mt-2 text-center">
              功能开发中... 请先查看文档了解完整设计
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
