import { isMarkdownFileName } from '../appConfig';

export type LinkClassification =
  | { kind: 'anchor'; hash: string }
  | { kind: 'external'; url: string }
  | { kind: 'markdown'; relativePath: string; hash: string }
  | { kind: 'blocked' };

const EXTERNAL_SCHEME_RE = /^(https?:|mailto:)/i;
const ANY_SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i;
const WINDOWS_ABS_RE = /^[A-Za-z]:[\\/]/;

/**
 * Resolve a relative POSIX/Windows subpath against a base directory path without Node `path`.
 * Handles `.` and `..` segments cleanly while preserving Windows drive or UNC prefix.
 */
export function joinAndNormalizePath(baseDir: string, relativeRef: string): string {
  const cleanRef = decodeSafe(relativeRef.split('#')[0].split('?')[0]).replace(/\//g, '\\');

  if (WINDOWS_ABS_RE.test(cleanRef) || cleanRef.startsWith('\\\\')) {
    return normalizeWindowsSegments(cleanRef);
  }

  const normalizedBase = baseDir.replace(/\//g, '\\').replace(/\\+$/, '');
  const combined = cleanRef.startsWith('\\')
    ? `${extractDriveRoot(normalizedBase)}${cleanRef}`
    : `${normalizedBase}\\${cleanRef}`;

  return normalizeWindowsSegments(combined);
}

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extractDriveRoot(winPath: string): string {
  const drive = winPath.match(/^[A-Za-z]:/);
  return drive ? drive[0] : '';
}

function normalizeWindowsSegments(fullPath: string): string {
  let prefix = '';
  let rest = fullPath;

  const driveMatch = fullPath.match(/^([A-Za-z]:)(.*)$/);
  if (driveMatch) {
    prefix = driveMatch[1];
    rest = driveMatch[2];
  } else if (fullPath.startsWith('\\\\')) {
    prefix = '\\\\';
    rest = fullPath.slice(2);
  }

  const parts = rest.split(/[\\/]+/).filter(Boolean);
  const stack: string[] = [];

  for (const part of parts) {
    if (part === '.') continue;
    if (part === '..') {
      // Prevent popping past UNC server/share or drive root
      if (stack.length > 0 && !(prefix === '\\\\' && stack.length <= 2)) {
        stack.pop();
      }
      continue;
    }
    stack.push(part);
  }

  if (prefix === '\\\\') {
    return `\\\\${stack.join('\\')}`;
  }
  if (prefix) {
    return `${prefix}\\${stack.join('\\')}`;
  }
  return stack.join('/');
}

export function classifyHref(href: string): LinkClassification {
  const trimmed = href.trim();
  if (!trimmed) return { kind: 'blocked' };

  if (trimmed.startsWith('#')) {
    return { kind: 'anchor', hash: trimmed.slice(1) };
  }

  if (EXTERNAL_SCHEME_RE.test(trimmed)) {
    return { kind: 'external', url: trimmed };
  }

  // Block dangerous schemes (javascript:, data:, vbscript:, file:, etc.)
  // Allow single-letter Windows drive prefixes like C:\ only if explicitly markdown.
  const schemeMatch = trimmed.match(ANY_SCHEME_RE);
  if (schemeMatch && !(WINDOWS_ABS_RE.test(trimmed))) {
    return { kind: 'blocked' };
  }

  const hashIdx = trimmed.indexOf('#');
  const pathOnly = (hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed).split('?')[0];
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '';

  if (isMarkdownFileName(pathOnly)) {
    return { kind: 'markdown', relativePath: pathOnly, hash };
  }

  return { kind: 'blocked' };
}

export function resolveImageSrc(
  rawSrc: string,
  documentDir: string | null,
  convertAssetUrl: (absPath: string) => string,
): string | null {
  const trimmed = rawSrc.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }

  // Reject svg data URIs or executable schemes
  const schemeMatch = trimmed.match(ANY_SCHEME_RE);
  if (schemeMatch && !WINDOWS_ABS_RE.test(trimmed)) {
    return null;
  }

  if (!documentDir) {
    return null;
  }

  const resolvedPath = joinAndNormalizePath(documentDir, trimmed);
  return convertAssetUrl(resolvedPath);
}
