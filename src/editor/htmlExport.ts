import type { DirectionMode } from '../markdown/bidi';
import { renderMarkdown } from '../markdown/renderer';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildStandaloneHtml(
  markdown: string,
  title: string,
  directionOverride: DirectionMode,
  documentDir = '',
): string {
  const rendered = renderMarkdown(markdown, {
    directionOverride,
    documentDir,
    convertAssetUrl: (absPath: string) => absPath,
    copyLabel: '',
    imageFailedLabel: 'Image unavailable',
  });

  const cleanedBody = rendered.html.replace(
    /<button\b[^>]*data-copy-code="true"[^>]*>[\s\S]*?<\/button>/gi,
    '',
  );

  const dir = rendered.effectiveDirection;
  const lang = dir === 'rtl' ? 'fa' : 'en';
  const safeTitle = escapeHtml(title.trim() || 'Document');

  return [
    '<!DOCTYPE html>',
    '<html lang="' + lang + '" dir="' + dir + '">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<title>' + safeTitle + '</title>',
    '<style>',
    '  :root { color-scheme: light; }',
    '  body { font-family: Vazirmatn, "Segoe UI", Tahoma, -apple-system, sans-serif; background: #f5f5f7; color: #1d1d1f; line-height: 1.8; margin: 0; padding: 32px 16px; }',
    '  .page { max-width: 840px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e5ea; border-radius: 14px; padding: 40px 44px; }',
    '  :lang(fa) { letter-spacing: 0 !important; }',
    '  h1, h2, h3, h4 { color: #1d1d1f; margin-top: 1.5em; margin-bottom: 0.55em; line-height: 1.35; }',
    '  h1 { font-size: 2em; border-bottom: 1px solid #e5e5ea; padding-bottom: 0.3em; margin-top: 0; }',
    '  h2 { font-size: 1.45em; border-bottom: 1px solid #f0f0f5; padding-bottom: 0.25em; }',
    '  .heading-anchor { display: none; }',
    '  a { color: #0071e3; text-decoration: none; }',
    '  a:hover { text-decoration: underline; }',
    '  bdi.bidi-ltr { unicode-bidi: isolate; direction: ltr; }',
    '  code, pre, kbd { font-family: "JetBrains Mono", Consolas, monospace; direction: ltr; unicode-bidi: isolate; text-align: left; }',
    '  :not(pre) > code { background: #f2f2f7; color: #c41e3a; padding: 2px 6px; border-radius: 5px; font-size: 0.9em; }',
    '  .code-block-wrapper { position: relative; margin: 1.1em 0; }',
    '  .code-lang-badge { font-size: 11px; color: #6e6e73; text-transform: uppercase; margin-bottom: 4px; direction: ltr; text-align: left; }',
    '  pre { background: #f5f5f7; border: 1px solid #e5e5ea; border-radius: 10px; padding: 14px 16px; overflow-x: auto; margin: 0; }',
    '  pre code { background: transparent; color: #1d1d1f; padding: 0; font-size: 0.9em; }',
    '  blockquote { margin: 1.1em 0; padding: 10px 16px; background: #f5f7fa; border-inline-start: 4px solid #0071e3; border-radius: 6px; color: #424245; }',
    '  .table-scroll { overflow-x: auto; margin: 1.2em 0; }',
    '  table { border-collapse: collapse; width: 100%; }',
    '  th, td { border: 1px solid #e5e5ea; padding: 10px 12px; text-align: center; }',
    '  th { background: #f5f5f7; font-weight: 600; }',
    '  .md-align-center { text-align: center; }',
    '  .md-align-right { text-align: center; }',
    '  .md-align-left { text-align: center; }',
    '  hr { border: none; border-top: 1px solid #e5e5ea; margin: 1.8em 0; }',
    '  img { max-width: 100%; height: auto; border-radius: 8px; }',
    '  ul.contains-task-list { list-style: none; padding-inline-start: 0.4em; }',
    '  .task-list-item input[type="checkbox"] { margin-inline-end: 8px; }',
    '  @media print { body { background: #fff; padding: 0; } .page { border: none; padding: 0; max-width: none; } }',
    '</style>',
    '</head>',
    '<body>',
    '<article class="page" dir="' + dir + '" lang="' + lang + '">',
    cleanedBody,
    '</article>',
    '</body>',
    '</html>',
  ].join('\n');
}
