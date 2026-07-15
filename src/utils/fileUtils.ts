import { FileAttachment } from '../types';
import { generateId } from './storage';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB
const MAX_ATTACHMENTS = 5;
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const SUPPORTED_VIDEO_TYPES = ['video/mp4', 'video/webm'];

export function validateFile(file: File): { valid: boolean; error?: string } {
  const isImage = SUPPORTED_IMAGE_TYPES.includes(file.type);
  const isVideo = SUPPORTED_VIDEO_TYPES.includes(file.type);

  if (!isImage && !isVideo) {
    return { valid: false, error: `不支持的文件类型: ${file.type}` };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { valid: false, error: `文件过大: ${(file.size / 1024 / 1024).toFixed(1)}MB (上限 20MB)` };
  }
  return { valid: true };
}

export async function fileToAttachment(file: File): Promise<FileAttachment> {
  const base64Data = await readFileAsDataURL(file);
  const type = SUPPORTED_IMAGE_TYPES.includes(file.type) ? 'image' : 'video';
  const thumbnailUrl = type === 'image' ? await generateThumbnail(base64Data) : undefined;

  return {
    id: generateId(),
    type,
    mimeType: file.type,
    name: file.name,
    size: file.size,
    base64Data,
    thumbnailUrl,
  };
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function generateThumbnail(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const size = 150;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;

      // Center crop
      const scale = Math.max(size / img.width, size / img.height);
      const x = (img.width * scale - size) / 2 / scale;
      const y = (img.height * scale - size) / 2 / scale;

      ctx.drawImage(img, x, y, size / scale, size / scale, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.src = dataUrl;
  });
}

export { MAX_ATTACHMENTS, SUPPORTED_IMAGE_TYPES, SUPPORTED_VIDEO_TYPES };
