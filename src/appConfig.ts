/** Central frontend branding and file-support constants derived from tauri.conf.json. */
export const APP_NAME: string =
  typeof __APP_NAME__ !== 'undefined' ? __APP_NAME__ : 'MDView';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.0';

export const MARKDOWN_EXTENSIONS = ['.md', '.markdown', '.mdown'] as const;

export function isMarkdownFileName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return MARKDOWN_EXTENSIONS.some((ext) => lower.endsWith(ext));
}
