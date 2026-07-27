
interface Props {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onChange: (v: boolean) => void;
  color: 'accent' | 'accent2';
}

export function ToggleSwitch({ label, icon, active, onChange, color }: Props) {
  const colorMap = {
    accent: { on: 'bg-sci-accent/20 border-sci-accent/50 text-sci-accent', off: 'text-sci-text2 hover:text-sci-text hover:bg-sci-bg3' },
    accent2: { on: 'bg-sci-accent2/20 border-sci-accent2/50 text-sci-accent2', off: 'text-sci-text2 hover:text-sci-text hover:bg-sci-bg3' },
  };
  const colors = active ? colorMap[color].on : colorMap[color].off;

  return (
    <button
      onClick={() => onChange(!active)}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all text-xs font-medium
        ${colors} ${active ? 'border' : 'border-transparent'}`}
    >
      {icon}
      {label}
    </button>
  );
}
