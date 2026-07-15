import { Settings } from 'lucide-react';

interface Props {
  onOpenSettings: () => void;
}

export function SettingsButton({ onOpenSettings }: Props) {
  return (
    <div className="px-3 py-2 border-t border-sci-border">
      <button
        onClick={onOpenSettings}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg
          text-sci-text2 hover:text-sci-accent hover:bg-sci-bg3 transition-all text-sm"
      >
        <Settings size={16} />
        设置
      </button>
    </div>
  );
}
