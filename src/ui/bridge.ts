import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow, type DragDropEvent } from '@tauri-apps/api/webviewWindow';
import { open } from '@tauri-apps/plugin-dialog';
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
        name: 'Markdown',
        extensions: ['md', 'markdown', 'mdown'],
      },
    ],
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

export async function onWindowDragDrop(
  handler: (payload: DragDropEvent) => void,
): Promise<UnlistenFn> {
  return getCurrentWebviewWindow().onDragDropEvent((event) => {
    handler(event.payload);
  });
}
