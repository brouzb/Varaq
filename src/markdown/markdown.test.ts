import { describe, expect, it } from 'vitest';
import {
  createHeadingSlugger,
  detectDirectionFromText,
  detectDocumentDirection,
  splitLtrRunsForRtl,
} from './bidi';
import { classifyHref, joinAndNormalizePath } from './paths';
import { renderMarkdown } from './renderer';

const defaultOpts = {
  directionOverride: 'auto' as const,
  documentDir: 'D:\\docs\\project',
  convertAssetUrl: (absPath: string) => `asset://localhost/${encodeURIComponent(absPath)}`,
  copyLabel: 'Copy',
  imageFailedLabel: 'Image unavailable',
};

describe('BiDi detection and inline isolation', () => {
  it('detects RTL and LTR from first strong character ignoring syntax and YAML frontmatter', () => {
    expect(detectDirectionFromText('123 — سلام دنیا')).toBe('rtl');
    expect(detectDirectionFromText('123 — Hello World')).toBe('ltr');

    const withFrontmatter = `---
title: Sample
author: Ali
---

# مستندات فارسی
این متن فارسی است.`;
    expect(detectDocumentDirection(withFrontmatter)).toBe('rtl');

    const englishDoc = `---
title: Guide
---
# English Guide
Welcome to MDView.`;
    expect(detectDocumentDirection(englishDoc)).toBe('ltr');
  });

  it('preserves ZWNJ and isolates inline English, paths, URLs, and shortcuts in RTL', () => {
    const line = 'فایل C:\\docs\\guide.md یا ./fa.md را با Ctrl+O در Node.js و C++ باز کنید.';
    const segs = splitLtrRunsForRtl(line);
    const ltrTexts = segs.filter((s) => s.isLtr).map((s) => s.text);
    expect(ltrTexts).toContain('C:\\docs\\guide.md');
    expect(ltrTexts).toContain('./fa.md');
    expect(ltrTexts).toContain('Ctrl+O');
    expect(ltrTexts).toContain('Node.js');
    expect(ltrTexts).toContain('C++');
    expect(segs.map((s) => s.text).join('')).toBe(line);
  });

  it('creates Unicode-friendly heading slugs with collision deduplication', () => {
    const slug = createHeadingSlugger();
    expect(slug('معرفی و نصب')).toBe('معرفی-و-نصب');
    expect(slug('برنامه‌نویسی شیءگرا')).toBe('برنامه-نویسی-شیءگرا');
    expect(slug('معرفی و نصب')).toBe('معرفی-و-نصب-1');
  });
});

describe('Markdown rendering, GFM features, and security sanitization', () => {
  it('renders GFM tables, strikethrough, task lists, footnotes, and Persian headings', () => {
    const md = `# راهنمای شروع

این قابلیت ~~قدیمی~~ جدید است[^1] و خیلی خوب کار می‌کند.

- [x] پشتیبانی از نیم‌فاصله
- [ ] تست کردن \`Ctrl+O\` برای باز کردن فایل

| نام | وضعیت | امتیاز |
| :--- | :---: | ---: |
| ابزار | آماده | 100 |

[^1]: پاورقی فارسی در انتهای سند.
`;
    const res = renderMarkdown(md, defaultOpts);
    expect(res.autoDirection).toBe('rtl');
    expect(res.effectiveDirection).toBe('rtl');
    expect(res.headings).toHaveLength(1);
    expect(res.headings[0].id).toBe('راهنمای-شروع');

    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    // Check task list checkbox preserved & disabled
    const checkboxes = doc.querySelectorAll('input.task-list-item-checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].hasAttribute('disabled')).toBe(true);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);

    // Check RTL bullet starting with inline code detects lang="fa"
    const lis = doc.querySelectorAll('li');
    expect(lis[1].getAttribute('dir')).toBe('auto');
    expect(lis[1].getAttribute('lang')).toBe('fa');

    // Check inline code is forced LTR
    const inlineCode = doc.querySelector('code');
    expect(inlineCode?.getAttribute('dir')).toBe('ltr');
    expect(inlineCode?.getAttribute('lang')).toBe('en');

    // Check numeric cell in RTL table inherits Persian lang for numeral rendering
    const tds = Array.from(doc.querySelectorAll('td'));
    expect(tds[2].textContent).toBe('100');
    expect(tds[2].getAttribute('lang')).toBe('fa');

    // Check table alignment converted to classes without style attribute
    const ths = doc.querySelectorAll('th');
    expect(ths[1].classList.contains('md-align-center')).toBe(true);
    expect(ths[1].hasAttribute('style')).toBe(false);

    // Check strikethrough and footnotes
    expect(doc.querySelector('s')?.textContent).toBe('قدیمی');
    expect(doc.querySelector('section.footnotes')?.getAttribute('dir')).toBe('rtl');
  });

  it('strips dangerous XSS payloads and arbitrary inputs', () => {
    const xss = `
# Safe Title

<script>alert('xss')</script>
<img src="x" onerror="alert(1)" />
<iframe src="https://evil.test"></iframe>
<svg onload="alert(2)"></svg>
<input type="text" value="phish" />
[click](javascript:alert(3))
<a href="javascript:alert(4)">raw</a>
`;
    const res = renderMarkdown(xss, defaultOpts);
    expect(res.html).not.toContain('<script');
    expect(res.html).not.toContain('onerror');
    expect(res.html).not.toContain('<iframe');
    expect(res.html).not.toContain('<svg');
    expect(res.html).not.toContain('type="text"');
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    for (const a of Array.from(doc.querySelectorAll('a'))) {
      expect(a.getAttribute('href') || '').not.toMatch(/^javascript:/i);
    }
  });

  it('resolves relative images and classifies markdown vs external links', () => {
    expect(joinAndNormalizePath('D:\\docs\\project', './assets/diagram.png')).toBe(
      'D:\\docs\\project\\assets\\diagram.png',
    );
    expect(classifyHref('./other.md#sec')).toEqual({
      kind: 'markdown',
      relativePath: './other.md',
      hash: 'sec',
    });
    expect(classifyHref('https://example.com')).toEqual({
      kind: 'external',
      url: 'https://example.com',
    });
    expect(classifyHref('javascript:alert(1)')).toEqual({ kind: 'blocked' });

    const res = renderMarkdown('![نمودار](./assets/diagram.png)\n\n[بعدی](./next.md#top)', defaultOpts);
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    const img = doc.querySelector('img');
    expect(img?.getAttribute('src')).toContain('diagram.png');
    const link = doc.querySelector('a[data-link-kind="markdown"]');
    expect(link?.getAttribute('data-md-target')).toBe('./next.md');
    expect(link?.getAttribute('data-md-hash')).toBe('top');
  });

  it('forces code blocks LTR with highlight.js and copy button even in RTL documents', () => {
    const md = `# نمونه کد

\`\`\`ts
const count: number = 42;
\`\`\`
`;
    const res = renderMarkdown(md, defaultOpts);
    const doc = new DOMParser().parseFromString(res.html, 'text/html');
    const wrapper = doc.querySelector('.code-block-wrapper');
    expect(wrapper?.getAttribute('dir')).toBe('ltr');
    expect(wrapper?.querySelector('.copy-code-btn')).not.toBeNull();
    expect(wrapper?.querySelector('pre')?.getAttribute('dir')).toBe('ltr');
    expect(wrapper?.querySelector('code')?.innerHTML).toContain('hljs-keyword');
  });

  it('extracts heading sectionMarkdown accurately including subheadings and ignoring code # comments', () => {
    const md = `---
title: Test
---

# مستند اصلی
مقدمه فایل.

## بخش اول
متن بخش اول.

\`\`\`bash
# این کامنت داخل کد است و نباید بخش را قطع کند
echo "hello"
\`\`\`

### زیربخش اول
توضیح زیربخش.

## بخش دوم
پایان سند.`;

    const res = renderMarkdown(md, defaultOpts);
    expect(res.headings.map((h) => h.text)).toEqual([
      'مستند اصلی',
      'بخش اول',
      'زیربخش اول',
      'بخش دوم',
    ]);

    const sec1 = res.headings[1];
    expect(sec1.sectionMarkdown).toContain('## بخش اول');
    expect(sec1.sectionMarkdown).toContain('# این کامنت داخل کد است');
    expect(sec1.sectionMarkdown).toContain('### زیربخش اول');
    expect(sec1.sectionMarkdown).toContain('توضیح زیربخش.');
    expect(sec1.sectionMarkdown).not.toContain('## بخش دوم');

    const sec2 = res.headings[3];
    expect(sec2.sectionMarkdown).toBe('## بخش دوم\nپایان سند.');
  });
});
