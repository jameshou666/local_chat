// utils/fileUtils.ts - 文件处理工具

import type { FileAttachment } from '../types';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];

export function isAllowedFileType(file: File, supportsVideo: boolean): boolean {
  if (file.type.startsWith('image/')) {
    return ALLOWED_IMAGE_TYPES.includes(file.type);
  }
  if (supportsVideo && file.type.startsWith('video/')) {
    return ALLOWED_VIDEO_TYPES.includes(file.type);
  }
  return false;
}

export function validateFile(file: File, supportsVideo: boolean): { valid: boolean; error?: string } {
  // Check size
  if (file.size > MAX_FILE_SIZE) {
    return { 
      valid: false, 
      error: `文件 "${file.name}" 超过 20MB 限制` 
    };
  }
  
  // Check type
  if (!isAllowedFileType(file, supportsVideo)) {
    const allowedDesc = supportsVideo 
      ? '仅支持图片（JPEG/PNG/GIF/WebP）和视频（MP4/WebM）'
      : '仅支持图片（JPEG/PNG/GIF/WebP）';
    return { 
      valid: false, 
      error: `不支持的文件类型：${file.name} (${allowedDesc})` 
    };
  }
  
  return { valid: true };
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Remove data:image/jpeg;base64, prefix
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function generateThumbnail(file: File): Promise<string> {
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }
        
        // Thumbnail size 150x150
        const maxSize = 150;
        let width = img.width;
        let height = img.height;
        
        if (width > height) {
          if (width > maxSize) {
            height *= maxSize / width;
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width *= maxSize / height;
            height = maxSize;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL(file.type, 0.8));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  } else if (file.type.startsWith('video/')) {
    // Video thumbnail: capture first frame
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        video.currentTime = 0; // First frame
      };
      video.onseeked = () => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }
        ctx.drawImage(video, 0, 0);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      video.onerror = reject;
      video.src = URL.createObjectURL(file);
    });
  }
  
  return '';
}

export async function convertFileToAttachment(
  file: File,
  supportsVideo: boolean
): Promise<{ attachment?: FileAttachment; error?: string }> {
  const validation = validateFile(file, supportsVideo);
  if (!validation.valid) {
    return { error: validation.error! };
  }
  
  try {
    const [base64Data, thumbnailUrl] = await Promise.all([
      fileToBase64(file),
      generateThumbnail(file)
    ]);
    
    const attachment: FileAttachment = {
      id: crypto.randomUUID(),
      type: file.type.startsWith('image/') ? 'image' : 'video',
      mimeType: file.type,
      name: file.name,
      size: file.size,
      base64Data,
      thumbnailUrl: thumbnailUrl || undefined,
    };
    
    return { attachment };
  } catch (e) {
    return { error: `文件处理失败：${(e as Error).message}` };
  }
}
