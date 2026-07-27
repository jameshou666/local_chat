import { useState, useEffect } from 'react';
import { SettingsProvider } from './contexts/SettingsContext';
import { ConversationProvider } from './contexts/ConversationContext';
import { ChatProvider } from './contexts/ChatContext';
import { StorageProvider } from './contexts/StorageContext';
import { Sidebar } from './components/Sidebar/Sidebar';
import { ChatArea } from './components/Chat/ChatArea';
import { SettingsModal } from './components/SettingsModal';
import { DebugDrawer } from './components/DebugDrawer';
import { useSettingsContext } from './contexts/SettingsContext';

function AppContent() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { settings } = useSettingsContext();

  useEffect(() => {
    if (!settings.modelName) setSettingsOpen(true);
  }, []);

  return (
    <div className="flex h-screen bg-sci-bg overflow-hidden">
      <Sidebar onOpenSettings={() => setSettingsOpen(true)} />
      <ChatArea />
      <DebugDrawer />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <StorageProvider>
      <SettingsProvider>
        <ConversationProvider>
          <ChatProvider>
            <AppContent />
          </ChatProvider>
        </ConversationProvider>
      </SettingsProvider>
    </StorageProvider>
  );
}
