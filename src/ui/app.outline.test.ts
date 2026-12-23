import { describe, expect, it, vi } from 'vitest';
import { MdViewApp } from './app';

describe('MdViewApp outline placement, section copy, char count, and last-copied state', () => {
  it('keeps outline on the left, shows char counts, and highlights the last copied section distinctly', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const app = new MdViewApp(mount);
    await app.init();

    app.renderOpenedDocument({
      path: 'D:\\docs\\fa-sample.md',
      fileName: 'fa-sample.md',
      dirPath: 'D:\\docs',
      content: `# مقدمه
متن اول.

## فصل دوم
توضیح فصل دوم.

### بخش فرعی
متن فرعی.

## فصل سوم
متن فصل سوم.`,
    });

    const workspace = mount.querySelector<HTMLElement>('.reader-workspace');
    const scroller = mount.querySelector<HTMLElement>('.doc-scroller');
    const sidebar = mount.querySelector<HTMLElement>('.outline-sidebar');
    expect(workspace?.dir).toBe('ltr');
    expect(workspace?.firstElementChild).toBe(sidebar);
    expect(scroller?.dir).toBe('rtl');
    expect(sidebar?.dataset.collapsed).toBe('false');

    const items = Array.from(mount.querySelectorAll<HTMLLIElement>('.outline-item'));
    expect(items).toHaveLength(4);
    for (const item of items) {
      expect(item.querySelector('.outline-copy-btn')).not.toBeNull();
      const countEl = item.querySelector<HTMLElement>('.outline-char-count');
      expect(countEl).not.toBeNull();
      expect(Number(countEl?.dataset.charCount)).toBeGreaterThan(0);
      expect(item.dataset.copied).toBe('false');
      expect(item.dataset.lastCopied).toBe('false');
    }

    // Copy "## فصل دوم"
    const copyBtn2 = items[1].querySelector<HTMLButtonElement>('.outline-copy-btn');
    copyBtn2?.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0];
    expect(copied).toContain('## فصل دوم');
    expect(copied).toContain('### بخش فرعی');
    expect(copied).toContain('متن فرعی.');
    expect(copied).not.toContain('## فصل سوم');

    const countEl2 = items[1].querySelector<HTMLElement>('.outline-char-count');
    expect(Number(countEl2?.dataset.charCount)).toBe(copied.length);
    expect(items[1].dataset.copied).toBe('true');
    expect(items[1].dataset.lastCopied).toBe('true');
    expect(items[0].dataset.copied).toBe('false');
    expect(items[2].dataset.copied).toBe('false');

    // Copy "### بخش فرعی" -> becomes the new last-copied while previous stays green copied
    const copyBtn3 = items[2].querySelector<HTMLButtonElement>('.outline-copy-btn');
    copyBtn3?.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(items[1].dataset.copied).toBe('true');
    expect(items[1].dataset.lastCopied).toBe('false');
    expect(items[2].dataset.copied).toBe('true');
    expect(items[2].dataset.lastCopied).toBe('true');

    // Switching to another document resets copied and last-copied state
    app.renderOpenedDocument({
      path: 'D:\\docs\\other.md',
      fileName: 'other.md',
      dirPath: 'D:\\docs',
      content: '# فصل جدید\nمتن جدید',
    });
    const newItems = Array.from(mount.querySelectorAll<HTMLLIElement>('.outline-item'));
    expect(newItems).toHaveLength(1);
    expect(newItems[0].dataset.copied).toBe('false');
    expect(newItems[0].dataset.lastCopied).toBe('false');

    mount.remove();
  });
});