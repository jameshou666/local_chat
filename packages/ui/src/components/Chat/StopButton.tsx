import { Square } from 'lucide-react';

interface Props {
  onClick: () => void;
}

export function StopButton({ onClick }: Props) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
        bg-red-500/20 border border-red-500/40 text-red-400
        hover:bg-red-500/30 hover:border-red-500/60
        hover:scale-105 transition-all text-xs font-medium"
      title="停止生成"
    >
      <Square size={14} />
      停止
    </button>
  );
}
