export const APP_NAME: string =
  typeof __APP_NAME__ !== 'undefined' && __APP_NAME__ ? __APP_NAME__ : 'Varaq';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '0.3.0';

export const SUPPORTED_EXTENSIONS = ['.md', '.markdown', '.mdown'] as const;
export const CONVERTIBLE_EXTENSIONS = ['.pdf', '.epub'] as const;
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'] as const;

export function isMarkdownFileName(pathOrName: string): boolean {
  const lower = pathOrName.trim().toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isConvertibleFileName(pathOrName: string): boolean {
  const lower = pathOrName.trim().toLowerCase();
  return CONVERTIBLE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isImageFileName(pathOrName: string): boolean {
  const lower = pathOrName.trim().toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}
