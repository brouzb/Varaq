import type { UiStrings } from '../i18n/strings';

function normalizeForSearch(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .toLowerCase();
}

export class FindController {
  private ranges: Range[] = [];
  private activeIndex = -1;

  public getMatchCount(): number {
    return this.ranges.length;
  }

  public search(container: HTMLElement, query: string): { current: number; total: number } {
    this.clear();
    const needle = normalizeForSearch(query.trim());
    if (!needle) {
      return { current: 0, total: 0 };
    }

    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('.copy-code-btn, .heading-anchor, .code-block-bar')) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.textContent && node.textContent.length > 0
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });

    let currentNode: Node | null;
    while ((currentNode = walker.nextNode()) !== null) {
      const text = currentNode.textContent ?? '';
      const haystack = normalizeForSearch(text);
      let start = 0;
      while (start <= haystack.length - needle.length) {
        const idx = haystack.indexOf(needle, start);
        if (idx === -1) break;
        const range = document.createRange();
        range.setStart(currentNode, idx);
        range.setEnd(currentNode, idx + needle.length);
        this.ranges.push(range);
        start = idx + Math.max(1, needle.length);
      }
    }

    if (this.ranges.length > 0) {
      this.activeIndex = 0;
      this.syncHighlights(true);
      return { current: 1, total: this.ranges.length };
    }

    return { current: 0, total: 0 };
  }

  public step(delta: 1 | -1): { current: number; total: number } {
    if (this.ranges.length === 0) {
      return { current: 0, total: 0 };
    }
    const len = this.ranges.length;
    this.activeIndex = (this.activeIndex + delta + len) % len;
    this.syncHighlights(true);
    return { current: this.activeIndex + 1, total: len };
  }

  public clear(): void {
    this.ranges = [];
    this.activeIndex = -1;
    if (typeof CSS !== 'undefined' && 'highlights' in CSS) {
      CSS.highlights.delete('mdview-find');
      CSS.highlights.delete('mdview-find-active');
    }
  }

  private syncHighlights(scrollIntoView: boolean): void {
    if (typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined') {
      const allHighlight = new Highlight(...this.ranges);
      CSS.highlights.set('mdview-find', allHighlight);

      if (this.activeIndex >= 0 && this.activeIndex < this.ranges.length) {
        const activeRange = this.ranges[this.activeIndex];
        CSS.highlights.set('mdview-find-active', new Highlight(activeRange));
        if (scrollIntoView) {
          this.scrollRangeIntoView(activeRange);
        }
      } else {
        CSS.highlights.delete('mdview-find-active');
      }
    } else if (scrollIntoView && this.activeIndex >= 0) {
      this.scrollRangeIntoView(this.ranges[this.activeIndex]);
    }
  }

  private scrollRangeIntoView(range: Range): void {
    const el = range.startContainer.parentElement;
    if (!el || typeof el.scrollIntoView !== 'function') return;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: reduced ? 'auto' : 'smooth',
    });
  }
}

export function formatFindStatus(
  strings: UiStrings,
  query: string,
  state: { current: number; total: number },
): string {
  if (!query.trim()) return '';
  if (state.total === 0) return strings.findNoMatches;
  return strings.findMatchOf(state.current, state.total);
}
