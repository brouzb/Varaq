import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow, type DragDropEvent } from '@tauri-apps/api/webviewWindow';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { DirectionMode } from '../markdown/bidi';

export interface RecentFileEntry {
  path: string;
  name: string;
}

export interface PersistedState {
  recentFiles: RecentFileEntry[];
  perFileDirection: Record<string, string>;
  perFileScroll?: Record<string, number>;
  theme: 'auto' | 'light' | 'dark';
  zoom: number;
  sidebarOpen: boolean;
  sidebarWidth?: number;
  overwriteExisting?: boolean;
}

export interface StartupContext {
  initialFile: string | null;
  systemLocale: string;
  persisted: PersistedState;
  vibrancyMode: 'mica' | 'solid';
  appName: string;
}

export interface OpenedDocument {
  path: string;
  fileName: string;
  dirPath: string;
  content: string;
}

export interface FileErrorPayload {
  code?: string;
  message?: string;
}

export interface EditorImageRef {
  alt: string;
  markdownPath: string;
}

export interface ConvertProgressEvent {
  current: number;
  total: number;
  queued?: number;
  file: string;
}

export interface ConvertItemEvent {
  status: 'ok' | 'exists' | 'skip' | 'error';
  file: string;
  folder: string;
  target: string;
  detail: string;
  canEdit: boolean;
}

export interface ConvertDoneEvent {
  ok: number;
  exists: number;
  skip: number;
  err: number;
  total?: number;
  cancelled: boolean;
}

export interface EnqueueResult {
  added: number;
  ignored: number;
  duplicates: number;
  totalInRun: number;
  wasAlreadyRunning: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function assetUrlForPath(absPath: string): string {
  if (!isTauriRuntime()) {
    return absPath;
  }
  return convertFileSrc(absPath);
}

export async function getStartupContext(): Promise<StartupContext> {
  return invoke<StartupContext>('get_startup_context');
}

export async function openMarkdownFile(path: string): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('open_markdown_file', { path });
}

export async function saveMarkdownFile(path: string, content: string): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('save_markdown_file', { path, content });
}

export async function exportHtmlFile(path: string, html: string): Promise<string> {
  return invoke<string>('export_html_file', { path, html });
}

export async function resolveEditorImagePath(
  docPath: string | null,
  imagePath: string,
): Promise<EditorImageRef> {
  return invoke<EditorImageRef>('resolve_editor_image_path', { docPath, imagePath });
}

export async function startConversion(
  paths: string[],
  overwrite: boolean,
): Promise<EnqueueResult> {
  return invoke<EnqueueResult>('start_conversion', { paths, overwrite });
}

export async function cancelConversion(): Promise<void> {
  return invoke<void>('cancel_conversion');
}

export async function revealInExplorer(path: string): Promise<void> {
  return invoke<void>('reveal_in_explorer', { path });
}

export async function resolveAndOpenRelative(
  baseFile: string,
  relativePath: string,
): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('resolve_and_open_relative', {
    baseFile,
    relativePath,
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  return invoke<void>('open_external_url', { url });
}

export async function openDefaultAppsSettings(): Promise<void> {
  return invoke<void>('open_default_apps_settings');
}

export async function setWindowAppearance(isDark: boolean): Promise<'mica' | 'solid'> {
  return invoke<'mica' | 'solid'>('set_window_appearance', { isDark });
}

export async function updatePreferences(patch: {
  theme?: 'auto' | 'light' | 'dark';
  zoom?: number;
  sidebarOpen?: boolean;
  sidebarWidth?: number;
  overwriteExisting?: boolean;
}): Promise<PersistedState> {
  return invoke<PersistedState>('update_preferences', { patch });
}

export async function setFileScroll(path: string, scrollTop: number): Promise<void> {
  return invoke<void>('set_file_scroll', { path, scrollTop });
}

export async function setFileDirection(
  path: string,
  direction: DirectionMode,
): Promise<PersistedState> {
  return invoke<PersistedState>('set_file_direction', { path, direction });
}

export async function removeRecentFile(path: string): Promise<PersistedState> {
  return invoke<PersistedState>('remove_recent_file', { path });
}

export async function clearRecentFiles(): Promise<PersistedState> {
  return invoke<PersistedState>('clear_recent_files');
}

export async function pickMarkdownFileDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: 'Markdown, PDF & EPUB',
        extensions: ['md', 'markdown', 'mdown', 'pdf', 'epub'],
      },
      {
        name: 'Markdown',
        extensions: ['md', 'markdown', 'mdown'],
      },
    ],
  });
  return typeof result === 'string' ? result : null;
}

export async function pickSaveMarkdownDialog(defaultName: string): Promise<string | null> {
  const result = await save({
    defaultPath: defaultName,
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown'] }],
  });
  return typeof result === 'string' ? result : null;
}

export async function pickSaveHtmlDialog(defaultName: string): Promise<string | null> {
  const result = await save({
    defaultPath: defaultName,
    filters: [{ name: 'HTML Document', extensions: ['html', 'htm'] }],
  });
  return typeof result === 'string' ? result : null;
}

export async function pickConvertFilesDialog(): Promise<string[]> {
  const result = await open({
    multiple: true,
    directory: false,
    filters: [
      { name: 'PDF & EPUB', extensions: ['pdf', 'epub'] },
      { name: 'PDF Documents', extensions: ['pdf'] },
      { name: 'EPUB Books', extensions: ['epub'] },
    ],
  });
  if (Array.isArray(result)) return result;
  if (typeof result === 'string') return [result];
  return [];
}

export async function pickConvertFolderDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    directory: true,
  });
  return typeof result === 'string' ? result : null;
}

export async function pickImageFileDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }],
  });
  return typeof result === 'string' ? result : null;
}

export async function showCurrentWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWebviewWindow().show();
}

export async function setWindowTitle(title: string): Promise<void> {
  if (!isTauriRuntime()) {
    document.title = title;
    return;
  }
  await getCurrentWebviewWindow().setTitle(title);
}

export async function onFileChanged(
  handler: (doc: OpenedDocument) => void,
): Promise<UnlistenFn> {
  return listen<OpenedDocument>('file-changed', (event) => {
    handler(event.payload);
  });
}

export async function onConvertProgress(
  handler: (evt: ConvertProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertProgressEvent>('convert-progress', (event) => {
    handler(event.payload);
  });
}

export async function onConvertItem(
  handler: (evt: ConvertItemEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertItemEvent>('convert-item', (event) => {
    handler(event.payload);
  });
}

export async function onConvertDone(
  handler: (evt: ConvertDoneEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertDoneEvent>('convert-done', (event) => {
    handler(event.payload);
  });
}

export async function onWindowDragDrop(
  handler: (payload: DragDropEvent) => void,
): Promise<UnlistenFn> {
  return getCurrentWebviewWindow().onDragDropEvent((event) => {
    handler(event.payload);
  });
}
