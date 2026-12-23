import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getUiStrings, resolveUiLocale } from '../i18n/strings';
import { renderMarkdown } from './renderer';

const samplesDir = resolve(process.cwd(), 'samples');

function readSample(name: string): string {
  return readFileSync(resolve(samplesDir, name), 'utf-8');
}

const baseOpts = {
  directionOverride: 'auto' as const,
  documentDir: samplesDir,
  convertAssetUrl: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
  copyLabel: 'Copy',
  imageFailedLabel: 'Image unavailable',
};

describe('Test corpus /samples RTL/BiDi rendering', () => {
  it('renders fa.md as RTL with ZWNJ preserved, Persian headings, footnotes, and relative image', () => {
    const res = renderMarkdown(readSample('fa.md'), baseOpts);
    expect(res.effectiveDirection).toBe('rtl');
    expect(res.headings.length).toBeGreaterThanOrEqual(4);
    expect(res.html).toContain('می‌شود');
    expect(res.html).toContain('نمی‌تواند');
    expect(res.html).toContain('diagram.png');
    expect(res.html).toContain('data-md-target="./en.md"');
    expect(res.html).toContain('footnotes');
  });

  it('renders en.md as LTR with GFM task lists, table, Rust highlighting, and footnotes', () => {
    const res = renderMarkdown(readSample('en.md'), baseOpts);
    expect(res.effectiveDirection).toBe('ltr');
    expect(res.html).toContain('task-list-item-checkbox');
    expect(res.html).toContain('hljs-keyword');
    expect(res.html).toContain('data-md-target="./fa.md"');
  });

  it('renders mixed.md with RTL doc direction and LTR English paragraphs via dir="auto"', () => {
    const res = renderMarkdown(readSample('mixed.md'), baseOpts);
    expect(res.effectiveDirection).toBe('rtl');
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    const englishPara = Array.from(doc.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('This paragraph is written purely in English'),
    );
    expect(englishPara?.getAttribute('dir')).toBe('auto');
    expect(englishPara?.getAttribute('lang')).toBe('en');

    const persianPara = Array.from(doc.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('Node.js'),
    );
    expect(persianPara?.getAttribute('lang')).toBe('fa');
    const bdis = Array.from(persianPara?.querySelectorAll('bdi[dir="ltr"]') ?? []).map(
      (b) => b.textContent,
    );
    expect(bdis).toContain('Node.js');
    expect(bdis).toContain('C++');
  });

  it('renders tables-rtl.md with scroll wrappers and alignment classes', () => {
    const res = renderMarkdown(readSample('tables-rtl.md'), baseOpts);
    expect(res.effectiveDirection).toBe('rtl');
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    expect(doc.querySelectorAll('.table-scroll')).toHaveLength(3);
    expect(doc.querySelector('th.md-align-center')).not.toBeNull();
    expect(doc.querySelector('th.md-align-right')).not.toBeNull();
  });

  it('renders code-in-rtl.md with all code blocks, inline code, paths, and URLs forced LTR', () => {
    const res = renderMarkdown(readSample('code-in-rtl.md'), baseOpts);
    expect(res.effectiveDirection).toBe('rtl');
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    const pres = Array.from(doc.querySelectorAll('pre'));
    expect(pres.length).toBeGreaterThanOrEqual(3);
    for (const pre of pres) {
      expect(pre.getAttribute('dir')).toBe('ltr');
      expect(pre.getAttribute('lang')).toBe('en');
    }
    const bulletWithCode = Array.from(doc.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('Ctrl+O'),
    );
    expect(bulletWithCode?.getAttribute('lang')).toBe('fa');
  });

  it('renders nested-lists-rtl.md with nested lists and task checkboxes', () => {
    const res = renderMarkdown(readSample('nested-lists-rtl.md'), baseOpts);
    expect(res.effectiveDirection).toBe('rtl');
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    expect(doc.querySelectorAll('ul ul, ul ol').length).toBeGreaterThanOrEqual(3);
    expect(doc.querySelectorAll('input.task-list-item-checkbox').length).toBeGreaterThanOrEqual(4);
  });

  it('resolves UI localization chrome direction cleanly for Persian and English', () => {
    expect(resolveUiLocale('fa-IR')).toBe('fa');
    expect(resolveUiLocale('en-US')).toBe('en');
    expect(getUiStrings('fa').chromeDir).toBe('rtl');
    expect(getUiStrings('en').chromeDir).toBe('ltr');
  });
});
