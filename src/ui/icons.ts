function svgIcon(paths: string): string {
  return (
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    paths +
    '</svg>'
  );
}

export const ICONS = {
  home: svgIcon(
    '<path d="M3.2 9.4 10 3.6l6.8 5.8"/><path d="M5.2 8.2V16a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V8.2"/>',
  ),
  folderOpen: svgIcon(
    '<path d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.6 1.8H16A1.5 1.5 0 0 1 17.5 7.3v7.2A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5V5.5Z"/>',
  ),
  sidebar: svgIcon(
    '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M7.5 3.5v13"/>',
  ),
  sun: svgIcon(
    '<circle cx="10" cy="10" r="3.4"/><path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M15.3 4.7l-1.1 1.1M5.8 14.2l-1.1 1.1"/>',
  ),
  moon: svgIcon(
    '<path d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z"/>',
  ),
  themeAuto: svgIcon(
    '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5a6.5 6.5 0 0 0 0 13V3.5Z" fill="currentColor" stroke="none"/>',
  ),
  search: svgIcon(
    '<circle cx="8.8" cy="8.8" r="5.3"/><path d="m13 13 3.8 3.8"/>',
  ),
  chevronUp: svgIcon('<path d="m5.5 12 4.5-4.5 4.5 4.5"/>'),
  chevronDown: svgIcon('<path d="m5.5 8 4.5 4.5L14.5 8"/>'),
  close: svgIcon('<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>'),
  minus: svgIcon('<path d="M4.5 10h11"/>'),
  plus: svgIcon('<path d="M10 4.5v11M4.5 10h11"/>'),
  document: svgIcon(
    '<path d="M5.5 2.8h6l3.5 3.5v10.9A1.3 1.3 0 0 1 13.7 18.5H5.5a1.3 1.3 0 0 1-1.3-1.3V4.1a1.3 1.3 0 0 1 1.3-1.3Z"/><path d="M11.5 2.8v3.5H15M7 10h6M7 13h4.5"/>',
  ),
  trash: svgIcon('<path d="M6 6l8 8M14 6l-8 8"/>'),
  copy: svgIcon(
    '<rect x="6.5" y="6.5" width="9.5" height="10.5" rx="1.8"/><path d="M13.5 6.5V4.8A1.8 1.8 0 0 0 11.7 3H5.8A1.8 1.8 0 0 0 4 4.8v8.4A1.8 1.8 0 0 0 5.8 15h.7"/>',
  ),
  check: svgIcon('<path d="m4.5 10.5 3.6 3.6 7.4-8.2"/>'),
  arrowLeft: svgIcon('<path d="M12.5 5 7.5 10l5 5"/>'),
  arrowRight: svgIcon('<path d="m7.5 5 5 5-5 5"/>'),
  save: svgIcon(
    '<path d="M4 3.5h9.5L16.5 6.5v10a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Z"/><path d="M6.5 3.5v4.5h6V3.5M6.5 17.5v-5h7v5"/>',
  ),
  convert: svgIcon(
    '<path d="M4.5 7.5h11l-2.8-2.8M15.5 12.5h-11l2.8 2.8"/>',
  ),
  newDoc: svgIcon(
    '<path d="M5.5 2.8h6l3.5 3.5v10.9A1.3 1.3 0 0 1 13.7 18.5H5.5a1.3 1.3 0 0 1-1.3-1.3V4.1a1.3 1.3 0 0 1 1.3-1.3Z"/><path d="M10 9v5M7.5 11.5h5"/>',
  ),
  undo: svgIcon('<path d="M5.5 8.5H13a3.5 3.5 0 1 1 0 7H9M5.5 8.5l3-3M5.5 8.5l3 3"/>'),
  redo: svgIcon('<path d="M14.5 8.5H7a3.5 3.5 0 1 0 0 7h4M14.5 8.5l-3-3M14.5 8.5l-3 3"/>'),
  exportHtml: svgIcon(
    '<path d="M10 3.5v8.5M6.5 7l3.5-3.5L13.5 7M4 13.5v2a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-2"/>',
  ),
  help: svgIcon(
    '<circle cx="10" cy="10" r="7"/><path d="M7.9 7.8a2.2 2.2 0 0 1 4.2.7c0 1.4-2.1 1.7-2.1 3"/><circle cx="10" cy="14.2" r="0.6" fill="currentColor" stroke="none"/>',
  ),
};
