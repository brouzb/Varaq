import { describe, expect, it } from 'vitest';
import { getUiStrings } from '../i18n/strings';
import { FindController, formatFindStatus } from './find';

describe('FindController and numeral-normalized search', () => {
  it('matches ASCII and Persian digits interchangeably without mutating DOM', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<p lang="fa">نسخه 2026 و سال ۱۴۰۵ در سند آزمایشی و عدد 2026 مجدد.</p><button class="copy-code-btn">Copy 2026</button>';

    const ctrl = new FindController();
    // Searching with Persian digits matches ASCII "2026" in prose (and ignores copy button UI)
    const res1 = ctrl.search(container, '۲۰۲۶');
    expect(res1).toEqual({ current: 1, total: 2 });

    // Stepping wraps around
    expect(ctrl.step(1)).toEqual({ current: 2, total: 2 });
    expect(ctrl.step(1)).toEqual({ current: 1, total: 2 });
    expect(ctrl.step(-1)).toEqual({ current: 2, total: 2 });

    // Searching with ASCII digits matches Persian "۱۴۰۵"
    const res2 = ctrl.search(container, '1405');
    expect(res2).toEqual({ current: 1, total: 1 });

    // DOM text node remains completely intact (no <mark> splitting breaking cursive shaping)
    expect(container.querySelector('mark')).toBeNull();
  });

  it('formats match counts in English and Persian', () => {
    const en = getUiStrings('en');
    const fa = getUiStrings('fa');
    expect(formatFindStatus(en, 'test', { current: 2, total: 5 })).toBe('2 / 5');
    expect(formatFindStatus(en, 'missing', { current: 0, total: 0 })).toBe('No matches');
    expect(formatFindStatus(fa, 'آزمایش', { current: 2, total: 5 })).toBe('۲ / ۵');
    expect(formatFindStatus(fa, 'ناپیدا', { current: 0, total: 0 })).toBe('یافت نشد');
  });
});
