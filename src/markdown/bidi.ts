export type TextDirection = 'rtl' | 'ltr';
export type DirectionMode = 'auto' | 'rtl' | 'ltr';

// Strong RTL letters and directional marks (excludes Arabic-Indic digits and punctuation).
const STRONG_RTL_RE =
  /[\u0590-\u05FF\u061C\u0620-\u064A\u066E-\u066F\u0671-\u06D3\u06D5\u06EE-\u06EF\u06FA-\u06FC\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u07C0-\u07FF\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u200F]/;

// Strong LTR characters (Latin, Greek, Cyrillic, Armenian, Georgian, CJK, LRM).
const STRONG_LTR_RE =
  /[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u0370-\u03FF\u0400-\u04FF\u0530-\u058F\u10A0-\u10FF\u1E00-\u1EFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u200E]/;

/**
 * Determine base text direction using the Unicode Bidirectional Algorithm
 * first-strong-character rule. Defaults to 'ltr' when no strong character exists.
 */
export function detectDirectionFromText(
  text: string,
  fallback: TextDirection = 'ltr',
): TextDirection {
  for (const ch of text) {
    if (STRONG_RTL_RE.test(ch)) {
      return 'rtl';
    }
    if (STRONG_LTR_RE.test(ch)) {
      return 'ltr';
    }
  }
  return fallback;
}

/**
 * Strip YAML frontmatter and Markdown syntax markers so auto-detection examines
 * the first real readable content rather than metadata or formatting syntax.
 */
export function detectDocumentDirection(markdownSource: string): TextDirection {
  let text = markdownSource;

  // Strip UTF-8 BOM if present
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // Strip leading YAML frontmatter block if present
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');

  // Strip HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');

  // Strip fenced code blocks at the start so a leading badge/code doesn't shadow prose
  // only if prose exists; if only code exists, fallback still checks whole source.
  const withoutCode = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    // Replace markdown images/links with their visible alt/label text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Strip inline code and formatting markers
    .replace(/`[^`]*`/g, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, ' ');

  const trimmed = withoutCode.trim();
  if (trimmed.length > 0) {
    for (const ch of trimmed) {
      if (STRONG_RTL_RE.test(ch)) return 'rtl';
      if (STRONG_LTR_RE.test(ch)) return 'ltr';
    }
  }

  return detectDirectionFromText(text);
}

/**
 * Generate a URL-safe heading slug that preserves Persian/Arabic and Latin letters,
 * digits, and hyphens while deduplicating collisions.
 */
export function createHeadingSlugger(): (headingText: string) => string {
  const counts = new Map<string, number>();

  return (headingText: string): string => {
    const normalized = headingText
      .trim()
      .toLowerCase()
      // Replace whitespace and ZWNJ with hyphens for predictable anchor links
      .replace(/[\s\u200c]+/g, '-')
      // Remove punctuation except hyphens, underscores, Latin/Unicode letters & digits
      .replace(/[^\p{L}\p{N}\-_]/gu, '')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');

    const base = normalized || 'section';
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen}`;
  };
}

export interface BidiSegment {
  text: string;
  isLtr: boolean;
}

// Candidate LTR technical/English/URL/path/math spans inside RTL text.
// Trailing sentence punctuation is trimmed afterward unless balanced/internal.
const LTR_RUN_CANDIDATE_RE =
  /(?:https?:\/\/[^\s<>"'\u0600-\u06FF\u061B\u061F]+|[A-Za-z]:\\[^\s<>"'\u0600-\u06FF]+|(?<![A-Za-z0-9\u0600-\u06FF])(?:\.\.?\/|\/)[A-Za-z0-9._\-\/]+|\([A-Za-z0-9][A-Za-z0-9\s.,+\-/#&:*]*\)|(?<![A-Za-z0-9])\.[A-Za-z][A-Za-z0-9+#]*|(?<![A-Za-z0-9])--?[A-Za-z][A-Za-z0-9\-]*|[A-Za-z][A-Za-z0-9]*(?:(?:[._+\-#/:=@*^&<>]|,\s+|\s+)[A-Za-z0-9+#*]+|\([^()\u0600-\u06FF]*\)|\[[^\[\]\u0600-\u06FF]*\])*(?:\+\+|#|%)?|\d+(?:\.\d+)?\s*(?:[=+\-×÷<>≤≥]|\/(?=\s*\d))(?:\s*\d+(?:\.\d+)?|[A-Za-z0-9\s.+\-×÷*/^()=<>≤≥])+)/g;

const TRAILING_SENTENCE_PUNCT_RE = /[.,;:!?'"،؛؟]+$/;

/**
 * Trim sentence-ending punctuation that should stay in the surrounding RTL flow
 * (e.g., a trailing period after an inline English word), while keeping balanced
 * delimiters and `C++` / `C#` suffixes intact.
 */
function trimTrailingNeutral(raw: string): { core: string; trailing: string } {
  let core = raw;
  let trailing = '';

  // Peel trailing sentence punctuation
  const punctMatch = core.match(TRAILING_SENTENCE_PUNCT_RE);
  if (punctMatch) {
    const suffix = punctMatch[0];
    core = core.slice(0, core.length - suffix.length);
    trailing = suffix;
  }

  // Peel unmatched closing parens/brackets if they weren't opened inside `core`
  while (core.endsWith(')') || core.endsWith(']')) {
    const close = core[core.length - 1];
    const open = close === ')' ? '(' : '[';
    const opens = (core.match(new RegExp(`\\${open}`, 'g')) || []).length;
    const closes = (core.match(new RegExp(`\\${close}`, 'g')) || []).length;
    if (closes > opens) {
      core = core.slice(0, -1);
      trailing = close + trailing;
    } else {
      break;
    }
  }

  return { core, trailing };
}

/**
 * Split an RTL text node into segments so embedded English words, paths, URLs,
 * and math-like expressions can be isolated with `<bdi dir="ltr" lang="en">`.
 */
export function splitLtrRunsForRtl(text: string): BidiSegment[] {
  if (!text) return [];
  // Fast exit: no ASCII letters or math operators -> nothing to isolate
  if (!/[A-Za-z=+\-×÷<>≤≥]/.test(text)) {
    return [{ text, isLtr: false }];
  }

  const segments: BidiSegment[] = [];
  let cursor = 0;

  LTR_RUN_CANDIDATE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LTR_RUN_CANDIDATE_RE.exec(text)) !== null) {
    const start = match.index;
    const raw = match[0];
    const { core, trailing } = trimTrailingNeutral(raw);
    if (!core) continue;

    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), isLtr: false });
    }
    segments.push({ text: core, isLtr: true });
    if (trailing) {
      segments.push({ text: trailing, isLtr: false });
    }
    cursor = start + raw.length;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), isLtr: false });
  }

  return segments;
}

/**
 * Determine whether visible link text should render strictly LTR (e.g., URLs, paths,
 * email addresses, or purely technical Latin tokens).
 */
export function isTechnicallyLtrLinkText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^(?:https?:\/\/|mailto:|www\.|[A-Za-z]:\\|\.\.?\/|\/)/i.test(trimmed)) {
    return true;
  }
  return !STRONG_RTL_RE.test(trimmed) && STRONG_LTR_RE.test(trimmed);
}
