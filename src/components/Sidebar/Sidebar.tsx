import { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { ConversationList } from './ConversationList';
import { NewChatButton } from './NewChatButton';
import { SettingsButton } from './SettingsButton';

interface SidebarProps {
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenSettings }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Collapsed state: just show a thin strip with the expand button
  if (collapsed) {
    return (
      <div className="flex flex-col items-center py-3 h-full bg-sci-bg2/80 backdrop-blur-md border-r border-sci-border">
        <button
          onClick={() => setCollapsed(false)}
          className="p-2 rounded-lg hover:bg-sci-bg3 text-sci-text2 hover:text-sci-accent transition-colors"
          title="展开侧边栏"
        >
          <PanelLeftOpen size={18} />
        </button>
      </div>
    );
  }

  // Expanded state: full sidebar with collapse button in header
  return (
    <div className="glass flex flex-col h-full w-64 transition-all duration-300">
      {/* Header with toggle */}
      <div className="flex items-center justify-between p-3 border-b border-sci-border">
        <span className="text-sci-text2 text-sm font-medium">对话历史</span>
        <button
          onClick={() => setCollapsed(true)}
          className="p-1.5 rounded hover:bg-sci-bg3 text-sci-text2 hover:text-sci-accent transition-colors"
          title="收起侧边栏"
        >
          <PanelLeftClose size={18} />
        </button>
      </div>

      <NewChatButton />
      <ConversationList />
      <SettingsButton onOpenSettings={onOpenSettings} />
    </div>
  );
}
