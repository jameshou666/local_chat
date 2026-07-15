import { X, Film } from 'lucide-react';
import { FileAttachment } from '../../types';

interface Props {
  attachments: FileAttachment[];
  onRemove: (id: string) => void;
}

export function FilePreview({ attachments, onRemove }: Props) {
  return (
    <div className="px-4 py-2 flex gap-2 overflow-x-auto">
      {attachments.map(att => (
        <div key={att.id} className="relative group shrink-0">
          {att.type === 'image' ? (
            <img src={att.thumbnailUrl || att.base64Data} alt={att.name}
              className="w-24 h-24 object-cover rounded-lg border border-sci-border" />
          ) : (
            <div className="w-24 h-24 bg-sci-bg3 rounded-lg border border-sci-border flex flex-col items-center justify-center gap-1">
              <Film size={20} className="text-sci-accent" />
              <span className="text-sci-text2 text-xs truncate max-w-20 px-1">{att.name}</span>
            </div>
          )}
          <button
            onClick={() => onRemove(att.id)}
            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white
              flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-xs"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
