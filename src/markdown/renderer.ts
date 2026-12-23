import MarkdownIt from 'markdown-it';
import markdownItFootnote from 'markdown-it-footnote';
import markdownItTaskLists from 'markdown-it-task-lists';
import DOMPurify from 'dompurify';

import {
  createHeadingSlugger,
  detectDirectionFromText,
  detectDocumentDirection,
  isTechnicallyLtrLinkText,
  splitLtrRunsForRtl,
  type DirectionMode,
  type TextDirection,
} from './bidi';
import { highlightCode } from './highlight';
import { classifyHref, resolveImageSrc } from './paths';

export interface HeadingItem {
  id: string;
  level: number;
  text: string;
  dir: TextDirection;
  sectionMarkdown: string;
}

export interface RenderOptions {
  directionOverride: DirectionMode;
  documentDir: string | null;
  convertAssetUrl: (absPath: string) => string;
  copyLabel: string;
  imageFailedLabel: string;
}

export interface RenderResult {
  html: string;
  headings: HeadingItem[];
  autoDirection: TextDirection;
  effectiveDirection: TextDirection;
}

const BLOCK_SELECTORS =
  'p, h1, h2, h3, h4, h5, h6, li, blockquote, td, th, dt, dd, figcaption';

const CODE_LIKE_TAGS = new Set(['PRE', 'CODE', 'KBD', 'SAMP', 'VAR']);

const FORBIDDEN_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'textarea',
  'select',
  'button',
  'svg',
  'math',
  'base',
  'link',
  'meta',
];

const FORBIDDEN_ATTRS = [
  'style',
  'onerror',
  'onload',
  'onclick',
  'onmouseover',
  'onfocus',
  'onblur',
  'srcdoc',
  'formaction',
];

let purifyHookInstalled = false;

function ensurePurifyHook(): void {
  if (purifyHookInstalled) return;
  purifyHookInstalled = true;

  // Only permit read-only task-list checkboxes as <input>; strip all other inputs.
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'input') {
      const el = node as Element;
      const type = (el.getAttribute('type') || '').toLowerCase();
      const cls = el.getAttribute('class') || '';
      if (type !== 'checkbox' || !cls.split(/\s+/).includes('task-list-item-checkbox')) {
        el.parentNode?.removeChild(el);
      }
    }
  });

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'INPUT') {
      node.setAttribute('disabled', '');
      node.setAttribute('aria-label', 'Task item');
    }
    if (node.tagName === 'A') {
      const href = node.getAttribute('href');
      if (href && !/^(https?:|mailto:|#|\.|\/|[A-Za-z]:[\\/])/i.test(href.trim())) {
        // Keep relative markdown filenames like "guide.md" that have no scheme
        if (/^[a-z][a-z0-9+.-]*:/i.test(href.trim())) {
          node.removeAttribute('href');
        }
      }
    }
  });
}

function stripFrontmatter(source: string): string {
  const clean = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const fmMatch = clean.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!fmMatch) return clean;
  // Verify the block looks like YAML metadata (contains at least one key: value line)
  if (/^[A-Za-z0-9_-]+\s*:/m.test(fmMatch[1])) {
    return clean.slice(fmMatch[0].length);
  }
  return clean;
}

function createMarkdownParser(
  headingsOut: HeadingItem[],
  sourceLines: string[],
): InstanceType<typeof MarkdownIt> {
  const slugify = createHeadingSlugger();

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    breaks: false,
    highlight(str: string, lang: string): string {
      const safeLang = lang.trim().toLowerCase().replace(/[^a-z0-9_+-]/g, '');
      const highlighted = highlightCode(str, safeLang);
      const langClass = safeLang ? ` class="language-${safeLang}"` : '';
      const langAttr = safeLang ? ` data-lang="${safeLang}"` : '';
      return `<pre dir="ltr" lang="en"${langAttr}><code dir="ltr" lang="en"${langClass}>${highlighted}</code></pre>`;
    },
  });

  md.use(markdownItTaskLists, { enabled: false, label: false });
  md.use(markdownItFootnote);

  // Convert table cell inline style="text-align:..." into classes so CSP can forbid inline style attrs.
  for (const tag of ['th_open', 'td_open'] as const) {
    const prev = md.renderer.rules[tag];
    md.renderer.rules[tag] = (tokens, idx, opts, env, self) => {
      const token = tokens[idx];
      const styleVal = token.attrGet('style');
      if (typeof styleVal === 'string') {
        const alignMatch = styleVal.match(/text-align:\s*(left|center|right)/i);
        if (alignMatch) {
          token.attrJoin('class', `md-align-${alignMatch[1].toLowerCase()}`);
        }
        token.attrs = token.attrs?.filter(([name]) => name !== 'style') ?? null;
      }
      return prev ? prev(tokens, idx, opts, env, self) : self.renderToken(tokens, idx, opts);
    };
  }

  // Assign deterministic Unicode slugs, collect outline headings with exact section ranges, and add heading anchors.
  md.core.ruler.after('inline', 'mdview_headings', (state) => {
    const tokens = state.tokens;
    const rawHeadings: Array<{
      id: string;
      level: number;
      text: string;
      startLine: number;
    }> = [];

    for (let i = 0; i < tokens.length; i++) {
      const open = tokens[i];
      if (open.type !== 'heading_open') continue;

      const level = Number.parseInt(open.tag.slice(1), 10);
      const inlineToken = tokens[i + 1];
      const text = inlineToken?.children
        ? inlineToken.children
            .filter((t) => t.type === 'text' || t.type === 'code_inline')
            .map((t) => t.content)
            .join('')
        : inlineToken?.content ?? '';

      const id = slugify(text);
      open.attrSet('id', id);

      const startLine = open.map?.[0] ?? 0;
      rawHeadings.push({
        id,
        level,
        text: text.trim(),
        startLine,
      });
    }

    for (let i = 0; i < rawHeadings.length; i++) {
      const h = rawHeadings[i];
      if (h.level < 1 || h.level > 4 || !h.text) continue;

      // Section extends until the next heading of the same or higher level (or EOF)
      let endLine = sourceLines.length;
      for (let j = i + 1; j < rawHeadings.length; j++) {
        if (rawHeadings[j].level <= h.level) {
          endLine = rawHeadings[j].startLine;
          break;
        }
      }

      const sectionMarkdown = sourceLines
        .slice(h.startLine, endLine)
        .join('\n')
        .replace(/\n+$/, '');

      headingsOut.push({
        id: h.id,
        level: h.level,
        text: h.text,
        dir: detectDirectionFromText(h.text),
        sectionMarkdown,
      });
    }
  });

  const defaultHeadingOpen = md.renderer.rules.heading_open;
  md.renderer.rules.heading_open = (tokens, idx, opts, env, self) => {
    const rendered = defaultHeadingOpen
      ? defaultHeadingOpen(tokens, idx, opts, env, self)
      : self.renderToken(tokens, idx, opts);
    const id = String(tokens[idx].attrGet('id') || '');
    if (!id) return rendered;
    return `${rendered}<a class="heading-anchor" href="#${encodeURI(id)}" tabindex="-1" aria-hidden="true">#</a>`;
  };

  return md;
}

/**
 * Extract readable text inside an element excluding code/anchor descendants so a bullet
 * starting with `` `Ctrl+O` باز کردن `` detects Persian direction accurately.
 */
function getProseTextExcludingCode(el: Element): string {
  let out = '';
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      out += node.textContent ?? '';
      return;
    }
    if (node.nodeType !== 1) return;
    const child = node as Element;
    if (
      CODE_LIKE_TAGS.has(child.tagName) ||
      child.classList.contains('heading-anchor') ||
      child.classList.contains('footnote-ref')
    ) {
      return;
    }
    for (const grand of Array.from(child.childNodes)) {
      walk(grand);
    }
  };
  walk(el);
  return out.trim() ? out : el.textContent ?? '';
}

function shouldSkipInlineIsolation(el: Element): boolean {
  if (CODE_LIKE_TAGS.has(el.tagName)) return true;
  if (el.classList.contains('bidi-ltr')) return true;
  if (el.classList.contains('heading-anchor')) return true;
  if (el.classList.contains('footnote-ref')) return true;
  if (el.classList.contains('footnote-backref')) return true;
  if (el.tagName === 'A' && el.getAttribute('dir') === 'ltr') return true;
  return false;
}

function isolateRtlInlineTextNodes(root: Element, doc: Document): void {
  const textNodes: Text[] = [];

  const collect = (node: Node): void => {
    if (node.nodeType === 3) {
      if (node.textContent && node.textContent.trim().length > 0) {
        textNodes.push(node as Text);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (shouldSkipInlineIsolation(el)) return;
    for (const child of Array.from(el.childNodes)) {
      collect(child);
    }
  };

  collect(root);

  for (const textNode of textNodes) {
    const raw = textNode.textContent ?? '';
    const segments = splitLtrRunsForRtl(raw);
    if (!segments.some((s) => s.isLtr)) continue;

    const frag = doc.createDocumentFragment();
    for (const seg of segments) {
      if (seg.isLtr) {
        const bdi = doc.createElement('bdi');
        bdi.setAttribute('dir', 'ltr');
        bdi.setAttribute('lang', 'en');
        bdi.className = 'bidi-ltr';
        bdi.textContent = seg.text;
        frag.appendChild(bdi);
      } else {
        frag.appendChild(doc.createTextNode(seg.text));
      }
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

export function renderMarkdown(markdownSource: string, options: RenderOptions): RenderResult {
  ensurePurifyHook();

  const bodySource = stripFrontmatter(markdownSource);
  const autoDirection = detectDocumentDirection(markdownSource);
  const effectiveDirection: TextDirection =
    options.directionOverride === 'auto' ? autoDirection : options.directionOverride;

  const headings: HeadingItem[] = [];
  const sourceLines = bodySource.split(/\r?\n/);
  const md = createMarkdownParser(headings, sourceLines);
  const rawHtml = md.render(bodySource);

  const sanitizedHtml = DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: FORBIDDEN_ATTRS,
    ADD_TAGS: ['input'],
    ADD_ATTR: ['dir', 'lang', 'data-lang', 'loading', 'decoding'],
  });

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(sanitizedHtml, 'text/html');
  const root = parsedDoc.body;

  // 1. Force LTR on all code-like elements first so dir="auto" ignores them.
  for (const codeEl of Array.from(root.querySelectorAll('pre, code, kbd, samp, var'))) {
    codeEl.setAttribute('dir', 'ltr');
    codeEl.setAttribute('lang', 'en');
  }

  // 2. Resolve and harden links.
  for (const anchor of Array.from(root.querySelectorAll('a'))) {
    if (anchor.classList.contains('heading-anchor')) continue;

    const rawHref = anchor.getAttribute('href') || '';
    const classified = classifyHref(rawHref);

    if (classified.kind === 'anchor') {
      anchor.setAttribute('data-link-kind', 'anchor');
      anchor.setAttribute('data-anchor-id', classified.hash);
    } else if (classified.kind === 'external') {
      anchor.setAttribute('data-link-kind', 'external');
      anchor.setAttribute('rel', 'noopener noreferrer');
    } else if (classified.kind === 'markdown') {
      anchor.setAttribute('data-link-kind', 'markdown');
      anchor.setAttribute('data-md-target', classified.relativePath);
      if (classified.hash) {
        anchor.setAttribute('data-md-hash', classified.hash);
      }
    } else {
      anchor.removeAttribute('href');
      anchor.setAttribute('data-link-kind', 'blocked');
    }

    if (isTechnicallyLtrLinkText(anchor.textContent ?? '')) {
      anchor.setAttribute('dir', 'ltr');
      anchor.setAttribute('lang', 'en');
      anchor.classList.add('bidi-ltr');
    }
  }

  // 3. Resolve local relative images and prepare offline fallback hooks.
  for (const img of Array.from(root.querySelectorAll('img'))) {
    const rawSrc = img.getAttribute('src') || '';
    const resolved = resolveImageSrc(rawSrc, options.documentDir, options.convertAssetUrl);
    if (resolved) {
      img.setAttribute('src', resolved);
      img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      img.setAttribute('data-original-src', rawSrc);
      img.setAttribute('data-fallback-label', options.imageFailedLabel);
    } else {
      img.removeAttribute('src');
      img.setAttribute('data-img-broken', 'true');
      img.setAttribute('data-fallback-label', options.imageFailedLabel);
    }
  }

  // 4. Apply per-block dir="auto", lang="fa"|"en", and inline LTR isolation inside RTL blocks.
  for (const block of Array.from(root.querySelectorAll(BLOCK_SELECTORS))) {
    if (block.closest('pre')) continue;

    block.setAttribute('dir', 'auto');
    const prose = getProseTextExcludingCode(block);
    const blockDir = detectDirectionFromText(prose, effectiveDirection);
    block.setAttribute('lang', blockDir === 'rtl' ? 'fa' : 'en');
  }

  // Wrap parenthesized inline code like (`inline code`) in RTL blocks so parentheses don't flip.
  for (const code of Array.from(root.querySelectorAll('code'))) {
    if (code.closest('pre')) continue;
    const parentBlock = code.closest('[lang="fa"]');
    if (!parentBlock) continue;
    const prev = code.previousSibling;
    const next = code.nextSibling;
    if (
      prev?.nodeType === 3 &&
      next?.nodeType === 3 &&
      prev.textContent?.endsWith('(') &&
      next.textContent?.startsWith(')')
    ) {
      prev.textContent = prev.textContent.slice(0, -1);
      next.textContent = next.textContent.slice(1);
      const bdi = parsedDoc.createElement('bdi');
      bdi.setAttribute('dir', 'ltr');
      bdi.setAttribute('lang', 'en');
      bdi.className = 'bidi-ltr';
      code.parentNode?.insertBefore(bdi, code);
      bdi.appendChild(parsedDoc.createTextNode('('));
      bdi.appendChild(code);
      bdi.appendChild(parsedDoc.createTextNode(')'));
    }
  }

  // Isolate inline English/paths/URLs/math inside RTL leaf blocks (avoid double-wrapping nested li/blockquote).
  for (const block of Array.from(root.querySelectorAll(BLOCK_SELECTORS))) {
    if (block.closest('pre')) continue;
    if (block.getAttribute('lang') !== 'fa') continue;
    isolateRtlInlineTextNodes(block, parsedDoc);
  }

  // 5. Wrap tables in horizontal scroll containers so wide tables never overflow viewport.
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const parent = table.parentElement;
    if (parent && parent.classList.contains('table-scroll')) continue;
    const wrapper = parsedDoc.createElement('div');
    wrapper.className = 'table-scroll';
    table.parentNode?.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  }

  // 6. Wrap <pre> blocks with clean header + copy button (inserted post-DOMPurify).
  for (const pre of Array.from(root.querySelectorAll('pre'))) {
    const wrapper = parsedDoc.createElement('div');
    wrapper.className = 'code-block-wrapper';
    wrapper.setAttribute('dir', 'ltr');
    wrapper.setAttribute('lang', 'en');

    const lang = pre.getAttribute('data-lang');
    const bar = parsedDoc.createElement('div');
    bar.className = 'code-block-bar';

    const langBadge = parsedDoc.createElement('span');
    langBadge.className = 'code-block-lang';
    langBadge.textContent = lang ? lang : 'code';

    const copyBtn = parsedDoc.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-code-btn';
    copyBtn.setAttribute('data-copy-code', 'true');
    copyBtn.textContent = options.copyLabel;

    bar.appendChild(langBadge);
    bar.appendChild(copyBtn);

    pre.parentNode?.insertBefore(wrapper, pre);
    wrapper.appendChild(bar);
    wrapper.appendChild(pre);
  }

  // 7. Footnotes section follows document direction.
  const footnotes = root.querySelector('section.footnotes');
  if (footnotes) {
    footnotes.setAttribute('dir', effectiveDirection);
    footnotes.setAttribute('lang', effectiveDirection === 'rtl' ? 'fa' : 'en');
  }

  return {
    html: root.innerHTML,
    headings,
    autoDirection,
    effectiveDirection,
  };
}
