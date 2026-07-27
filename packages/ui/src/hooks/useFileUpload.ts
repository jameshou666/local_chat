import { useState, useCallback } from 'react';
import { FileAttachment } from '../types';
import { validateFile, fileToAttachment, MAX_ATTACHMENTS } from '../utils/fileUtils';

export function useFileUpload() {
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
    const fileArray = Array.from(files);

    if (attachments.length + fileArray.length > MAX_ATTACHMENTS) {
      setError(`最多 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }

    for (const file of fileArray) {
      const validation = validateFile(file);
      if (!validation.valid) {
        setError(validation.error!);
        return;
      }
    }

    const newAttachments = await Promise.all(fileArray.map(fileToAttachment));
    setAttachments(prev => [...prev, ...newAttachments]);
  }, [attachments.length]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
  }, []);

  const clearAttachments = useCallback(() => {
    setAttachments([]);
    setError(null);
  }, []);

  return { attachments, error, addFiles, removeAttachment, clearAttachments };
}
