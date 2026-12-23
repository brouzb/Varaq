export type InlineFormatKind = 'Bold' | 'Italic' | 'Strike' | 'Code';
export type LinePrefixKind =
  | 'H1'
  | 'H2'
  | 'H3'
  | 'Bullet'
  | 'Number'
  | 'Check'
  | 'Quote'
  | 'ClearFormat';

export interface EditOp {
  changed: boolean;
  replaceStart: number;
  replaceLength: number;
  replacement: string;
  newSelectionStart: number;
  newSelectionLength: number;
}

export interface LinkTarget {
  replaceStart: number;
  replaceLength: number;
  displayText: string;
}

export interface FormatState {
  h1: boolean;
  h2: boolean;
  h3: boolean;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  bullet: boolean;
  number: boolean;
  check: boolean;
  quote: boolean;
}

const RX_WORD_CHAR = /[\p{L}\p{N}_\u200c]/u;
const RX_HEADING = /^(\s*)(#{1,6})\s+(.*)$/;
const RX_CHECK = /^(\s*)[-*+]\s+\x5B([ xX])\x5D\s*(.*)$/;
const RX_BULLET = /^(\s*)[-*+]\s+(.*)$/;
const RX_NUMBER = /^(\s*)(\d+)\.\s+(.*)$/;
const RX_QUOTE = /^(\s*)>\s?(.*)$/;
const RX_LINE_PREFIX_KEEP =
  /^(\s*(?:>\s?)*(?:#{1,6}\s+|[-*+]\s+\x5B[ xX]\x5D\s*|[-*+]\s+|\d+\.\s+)?)(.*)$/;

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && RX_WORD_CHAR.test(ch));
}

function isWhitespace(ch: string | undefined): boolean {
  return Boolean(ch && /\s/.test(ch));
}

function detectEol(text: string): string {
  if (text && text.includes('\n') && !text.includes('\r\n')) {
    return '\n';
  }
  return '\r\n';
}

function clampSelection(text: string, start: number, len: number): [number, number] {
  const s = Math.max(0, Math.min(text.length, start));
  const l = Math.max(0, Math.min(text.length - s, len));
  return [s, l];
}

function getLineBounds(text: string, pos: number): [number, number] {
  let lineStart = pos;
  while (lineStart > 0 && text[lineStart - 1] !== '\n') {
    lineStart--;
  }
  let lineEnd = pos;
  while (lineEnd < text.length && text[lineEnd] !== '\r' && text[lineEnd] !== '\n') {
    lineEnd++;
  }
  return [lineStart, lineEnd];
}

function getBlockLineBounds(text: string, selStart: number, selLen: number): [number, number] {
  let blockStart = selStart;
  while (blockStart > 0 && text[blockStart - 1] !== '\n') {
    blockStart--;
  }

  let endPos = selStart + selLen;
  if (selLen > 0 && endPos > blockStart && text[endPos - 1] === '\n') {
    endPos--;
    if (endPos > blockStart && text[endPos - 1] === '\r') {
      endPos--;
    }
  }

  let blockEnd = endPos;
  while (blockEnd < text.length && text[blockEnd] !== '\r' && text[blockEnd] !== '\n') {
    blockEnd++;
  }
  return [blockStart, blockEnd];
}

function wrapPreservingOuterSpaces(s: string, marker: string): string {
  if (!s.trim()) return s;
  let a = 0;
  while (a < s.length && isWhitespace(s[a])) a++;
  let b = s.length;
  while (b > a && isWhitespace(s[b - 1])) b--;
  return s.slice(0, a) + marker + s.slice(a, b) + marker + s.slice(b);
}

function findEnclosingPair(
  line: string,
  relStart: number,
  relEnd: number,
  token: string,
): { openIdx: number; closeIdx: number } | null {
  const step = token.length;
  const positions: number[] = [];
  let idx = 0;
  while (idx <= line.length - step) {
    if (line.startsWith(token, idx)) {
      if (token === '**') {
        let run = 0;
        while (idx + run < line.length && line[idx + run] === '*') run++;
        if (run >= 2) {
          positions.push(idx);
          idx += run;
          continue;
        }
      } else {
        positions.push(idx);
        idx += step;
        continue;
      }
    }
    idx++;
  }

  for (let i = 0; i + 1 < positions.length; i += 2) {
    const o = positions[i];
    const c = positions[i + 1];
    let innerStart = o + step;
    if (token === '**') {
      while (innerStart < line.length && line[innerStart] === '*') innerStart++;
    }
    if (o <= relStart && relEnd <= c + step && innerStart <= relEnd && relStart <= c) {
      return { openIdx: o, closeIdx: c };
    }
  }
  return null;
}

export function applyEditOpToString(text: string, op: EditOp): string {
  if (!op.changed) return text;
  return (
    text.slice(0, op.replaceStart) +
    op.replacement +
    text.slice(op.replaceStart + op.replaceLength)
  );
}

export function getLinkTarget(text: string, rawStart: number, rawLen: number): LinkTarget {
  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  if (selLen > 0) {
    let a = selStart;
    let b = selStart + selLen;
    while (a < b && isWhitespace(text[a])) a++;
    while (b > a && isWhitespace(text[b - 1])) b--;
    if (b > a) {
      return { replaceStart: a, replaceLength: b - a, displayText: text.slice(a, b) };
    }
  }

  if (isWordChar(text[selStart - 1]) || isWordChar(text[selStart])) {
    let a = selStart;
    while (a > 0 && isWordChar(text[a - 1])) a--;
    let b = selStart;
    while (b < text.length && isWordChar(text[b])) b++;
    return { replaceStart: a, replaceLength: b - a, displayText: text.slice(a, b) };
  }

  return { replaceStart: selStart, replaceLength: 0, displayText: '' };
}

export function applyInline(
  text: string,
  rawStart: number,
  rawLen: number,
  kind: InlineFormatKind,
): EditOp {
  let [selStart, selLen] = clampSelection(text, rawStart, rawLen);

  let marker = '**';
  let placeholder = 'bold text';
  if (kind === 'Italic') {
    marker = '*';
    placeholder = 'italic text';
  } else if (kind === 'Strike') {
    marker = '~~';
    placeholder = 'strikethrough';
  } else if (kind === 'Code') {
    marker = '`';
    placeholder = 'code';
  }

  if (selLen === 0) {
    if (isWordChar(text[selStart - 1]) || isWordChar(text[selStart])) {
      let a = selStart;
      while (a > 0 && isWordChar(text[a - 1])) a--;
      let b = selStart;
      while (b < text.length && isWordChar(text[b])) b++;
      selStart = a;
      selLen = b - a;
    } else {
      const mLen = marker.length;
      if (
        selStart >= mLen &&
        selStart + mLen <= text.length &&
        text.startsWith(marker, selStart - mLen) &&
        text.startsWith(marker, selStart)
      ) {
        return {
          changed: true,
          replaceStart: selStart - mLen,
          replaceLength: mLen * 2,
          replacement: '',
          newSelectionStart: selStart - mLen,
          newSelectionLength: 0,
        };
      }
      const ins = marker + placeholder + marker;
      return {
        changed: true,
        replaceStart: selStart,
        replaceLength: 0,
        replacement: ins,
        newSelectionStart: selStart + mLen,
        newSelectionLength: placeholder.length,
      };
    }
  }

  let s = selStart;
  let e = selStart + selLen;
  while (s < e && isWhitespace(text[s])) s++;
  while (e > s && isWhitespace(text[e - 1])) e--;

  if (s >= e) {
    const ins = marker + placeholder + marker;
    return {
      changed: true,
      replaceStart: selStart,
      replaceLength: 0,
      replacement: ins,
      newSelectionStart: selStart + marker.length,
      newSelectionLength: placeholder.length,
    };
  }

  const selected = text.slice(s, e);
  if (selected.includes('\n')) {
    const eol = detectEol(text);
    const lines = selected.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln.trim()) continue;
      const pm = RX_LINE_PREFIX_KEEP.exec(ln);
      const pref = pm ? pm[1] : '';
      const body = pm ? pm[2] : ln;
      if (!body.trim()) continue;
      const subOp = applyInline(body, 0, body.length, kind);
      if (subOp.changed) {
        lines[i] = pref + applyEditOpToString(body, subOp);
      }
    }
    const merged = lines.join(eol);
    return {
      changed: true,
      replaceStart: s,
      replaceLength: e - s,
      replacement: merged,
      newSelectionStart: s,
      newSelectionLength: merged.length,
    };
  }

  if (kind === 'Bold' || kind === 'Italic') {
    let coreS = s;
    let coreE = e;
    while (coreS < coreE && text[coreS] === '*') coreS++;
    while (coreE > coreS && text[coreE - 1] === '*') coreE--;
    while (coreS < coreE && isWhitespace(text[coreS])) coreS++;
    while (coreE > coreS && isWhitespace(text[coreE - 1])) coreE--;

    if (coreS >= coreE) {
      return {
        changed: false,
        replaceStart: s,
        replaceLength: 0,
        replacement: '',
        newSelectionStart: selStart,
        newSelectionLength: selLen,
      };
    }

    let leftStars = 0;
    while (coreS - leftStars > 0 && text[coreS - leftStars - 1] === '*' && leftStars < 3) {
      leftStars++;
    }
    let rightStars = 0;
    while (coreE + rightStars < text.length && text[coreE + rightStars] === '*' && rightStars < 3) {
      rightStars++;
    }

    const outerS = coreS - leftStars;
    const outerE = coreE + rightStars;
    const coreText = text.slice(coreS, coreE);

    if (kind === 'Bold') {
      if (leftStars >= 2 && rightStars >= 2) {
        const nl = leftStars - 2;
        const nr = rightStars - 2;
        const rep = '*'.repeat(nl) + coreText + '*'.repeat(nr);
        return {
          changed: true,
          replaceStart: outerS,
          replaceLength: outerE - outerS,
          replacement: rep,
          newSelectionStart: outerS + nl,
          newSelectionLength: coreText.length,
        };
      }

      const [lineS, lineE] = getLineBounds(text, coreS);
      const lineStr = text.slice(lineS, lineE);
      const pair = findEnclosingPair(lineStr, coreS - lineS, coreE - lineS, '**');
      if (pair) {
        const absOpen = lineS + pair.openIdx;
        const absClose = lineS + pair.closeIdx;
        let innerStart = absOpen + 2;
        let extraLeftStars = 0;
        while (innerStart < absClose && text[innerStart] === '*') {
          innerStart++;
          extraLeftStars++;
        }
        let innerEnd = absClose;
        let extraRightStars = 0;
        while (innerEnd > innerStart && text[innerEnd - 1] === '*') {
          innerEnd--;
          extraRightStars++;
        }
        if (coreS >= innerStart && coreE <= innerEnd) {
          const before = text.slice(innerStart, coreS);
          const after = text.slice(coreE, innerEnd);
          const leftWrap = wrapPreservingOuterSpaces(before, '**');
          const rightWrap = wrapPreservingOuterSpaces(after, '**');
          const rep =
            '*'.repeat(extraLeftStars) +
            leftWrap +
            coreText +
            rightWrap +
            '*'.repeat(extraRightStars);
          return {
            changed: true,
            replaceStart: absOpen,
            replaceLength: absClose + 2 - absOpen,
            replacement: rep,
            newSelectionStart: absOpen + extraLeftStars + leftWrap.length,
            newSelectionLength: coreText.length,
          };
        }
      }

      const wrapped = '*'.repeat(leftStars + 2) + coreText + '*'.repeat(rightStars + 2);
      return {
        changed: true,
        replaceStart: outerS,
        replaceLength: outerE - outerS,
        replacement: wrapped,
        newSelectionStart: outerS + leftStars + 2,
        newSelectionLength: coreText.length,
      };
    } else {
      const isItalicActive = leftStars % 2 === 1 && rightStars % 2 === 1;
      if (isItalicActive) {
        const nl = leftStars - 1;
        const nr = rightStars - 1;
        const rep = '*'.repeat(nl) + coreText + '*'.repeat(nr);
        return {
          changed: true,
          replaceStart: outerS,
          replaceLength: outerE - outerS,
          replacement: rep,
          newSelectionStart: outerS + nl,
          newSelectionLength: coreText.length,
        };
      }
      const wrapped = '*'.repeat(leftStars + 1) + coreText + '*'.repeat(rightStars + 1);
      return {
        changed: true,
        replaceStart: outerS,
        replaceLength: outerE - outerS,
        replacement: wrapped,
        newSelectionStart: outerS + leftStars + 1,
        newSelectionLength: coreText.length,
      };
    }
  }

  const mChar = marker[0];
  let cS = s;
  let cE = e;
  while (cS < cE && text[cS] === mChar) cS++;
  while (cE > cS && text[cE - 1] === mChar) cE--;
  if (kind === 'Strike') {
    while (cS < cE && isWhitespace(text[cS])) cS++;
    while (cE > cS && isWhitespace(text[cE - 1])) cE--;
  }
  if (cS >= cE) {
    return {
      changed: false,
      replaceStart: s,
      replaceLength: 0,
      replacement: '',
      newSelectionStart: selStart,
      newSelectionLength: selLen,
    };
  }

  let lCount = 0;
  while (cS - lCount > 0 && text[cS - lCount - 1] === mChar && lCount < 2) lCount++;
  let rCount = 0;
  while (cE + rCount < text.length && text[cE + rCount] === mChar && rCount < 2) rCount++;

  const mid = text.slice(cS, cE);
  const need = marker.length;
  if (lCount >= need && rCount >= need) {
    const remS = cS - need;
    const remE = cE + need;
    return {
      changed: true,
      replaceStart: remS,
      replaceLength: remE - remS,
      replacement: mid,
      newSelectionStart: remS,
      newSelectionLength: mid.length,
    };
  }

  if (kind === 'Strike') {
    const [lineS, lineE] = getLineBounds(text, cS);
    const lineStr = text.slice(lineS, lineE);
    const pair = findEnclosingPair(lineStr, cS - lineS, cE - lineS, '~~');
    if (pair) {
      const absOpen = lineS + pair.openIdx;
      const absClose = lineS + pair.closeIdx;
      if (cS >= absOpen + 2 && cE <= absClose) {
        const before = text.slice(absOpen + 2, cS);
        const after = text.slice(cE, absClose);
        const lw = wrapPreservingOuterSpaces(before, '~~');
        const rw = wrapPreservingOuterSpaces(after, '~~');
        const rep = lw + mid + rw;
        return {
          changed: true,
          replaceStart: absOpen,
          replaceLength: absClose + 2 - absOpen,
          replacement: rep,
          newSelectionStart: absOpen + lw.length,
          newSelectionLength: mid.length,
        };
      }
    }
  }

  if (kind === 'Code' && mid.includes('`')) {
    const rep = '`` ' + mid + ' ``';
    return {
      changed: true,
      replaceStart: cS,
      replaceLength: cE - cS,
      replacement: rep,
      newSelectionStart: cS + 3,
      newSelectionLength: mid.length,
    };
  }

  const wrappedNormal = marker + mid + marker;
  return {
    changed: true,
    replaceStart: cS,
    replaceLength: cE - cS,
    replacement: wrappedNormal,
    newSelectionStart: cS + marker.length,
    newSelectionLength: mid.length,
  };
}

function stripAnyBlockPrefix(line: string): { indent: string; body: string } {
  if (!line) return { indent: '', body: '' };
  let m = RX_CHECK.exec(line);
  if (m) return { indent: m[1], body: m[3] };
  m = RX_BULLET.exec(line);
  if (m) return { indent: m[1], body: m[2] };
  m = RX_NUMBER.exec(line);
  if (m) return { indent: m[1], body: m[3] };
  m = RX_HEADING.exec(line);
  if (m) return { indent: '', body: m[3] };

  let sp = 0;
  while (sp < line.length && (line[sp] === ' ' || line[sp] === '\t')) sp++;
  return { indent: line.slice(0, sp), body: line.slice(sp) };
}

function clearLineMarkdown(line: string): string {
  if (!line.trim()) return line;
  let s = line;
  while (RX_QUOTE.test(s)) {
    const qm = RX_QUOTE.exec(s);
    if (!qm) break;
    s = qm[2];
  }
  s = stripAnyBlockPrefix(s).body;
  s = s.replace(/!\x5B([^\x5D]*)\x5D\x28[^)]+\x29/g, (_m, g1: string) => g1);
  s = s.replace(/\x5B([^\x5D]+)\x5D\x28[^)]+\x29/g, (_m, g1: string) => g1);
  s = s.replace(/\x2A\x2A\x2A([^\x2A]+)\x2A\x2A\x2A/g, (_m, g1: string) => g1);
  s = s.replace(/\x2A\x2A([^\x2A]+)\x2A\x2A/g, (_m, g1: string) => g1);
  s = s.replace(/\x2A([^\x2A\s][^\x2A]*?)\x2A/g, (_m, g1: string) => g1);
  s = s.replace(/~~([^~]+)~~/g, (_m, g1: string) => g1);
  s = s.replace(/``\s*([^`]+?)\s*``/g, (_m, g1: string) => g1);
  s = s.replace(/`([^`]+)`/g, (_m, g1: string) => g1);
  return s;
}

export function applyLinePrefix(
  text: string,
  rawStart: number,
  rawLen: number,
  kind: LinePrefixKind,
): EditOp {
  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  const [blockStart, blockEnd] = getBlockLineBounds(text, selStart, selLen);
  const block = text.slice(blockStart, blockEnd);
  const eol = detectEol(text);
  const lines = block.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  let nonEmpty = 0;
  let allMatch = true;
  for (const ln of lines) {
    if (!ln.trim()) continue;
    nonEmpty++;
    let matched = false;
    if (kind === 'H1') matched = /^\s*#\s+/.test(ln);
    else if (kind === 'H2') matched = /^\s*##\s+/.test(ln);
    else if (kind === 'H3') matched = /^\s*###\s+/.test(ln);
    else if (kind === 'Check') matched = RX_CHECK.test(ln);
    else if (kind === 'Bullet') matched = RX_BULLET.test(ln) && !RX_CHECK.test(ln);
    else if (kind === 'Number') matched = RX_NUMBER.test(ln);
    else if (kind === 'Quote') matched = RX_QUOTE.test(ln);
    if (!matched) allMatch = false;
  }

  const toggleOff = nonEmpty > 0 && allMatch && kind !== 'ClearFormat';
  const singleEmptyLine = lines.length === 1 && nonEmpty === 0;
  let numCounter = 1;
  let placeholderOffset = -1;
  let placeholderLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (lines.length > 1 && !ln.trim()) {
      lines[i] = '';
      continue;
    }

    if (kind === 'ClearFormat') {
      lines[i] = clearLineMarkdown(ln);
      continue;
    }

    if (kind === 'Quote') {
      if (toggleOff) {
        const qm = RX_QUOTE.exec(ln);
        lines[i] = qm ? qm[1] + qm[2] : ln;
      } else if (singleEmptyLine) {
        lines[i] = '> Important note';
        placeholderOffset = 2;
        placeholderLen = 'Important note'.length;
      } else {
        lines[i] = '> ' + ln;
      }
      continue;
    }

    const { indent, body } = stripAnyBlockPrefix(ln);
    if (toggleOff) {
      lines[i] = kind === 'H1' || kind === 'H2' || kind === 'H3' ? body : indent + body;
      continue;
    }

    if (kind === 'H1' || kind === 'H2' || kind === 'H3') {
      const hPref = kind === 'H1' ? '# ' : kind === 'H2' ? '## ' : '### ';
      if (singleEmptyLine) {
        const ph =
          kind === 'H1' ? 'Heading 1' : kind === 'H2' ? 'Section Heading' : 'Sub-heading';
        lines[i] = hPref + ph;
        placeholderOffset = hPref.length;
        placeholderLen = ph.length;
      } else {
        lines[i] = hPref + body;
      }
    } else if (kind === 'Bullet') {
      if (singleEmptyLine) {
        lines[i] = '- List item';
        placeholderOffset = 2;
        placeholderLen = 'List item'.length;
      } else {
        lines[i] = indent + '- ' + body;
      }
    } else if (kind === 'Number') {
      const pref = String(numCounter) + '. ';
      numCounter++;
      if (singleEmptyLine) {
        lines[i] = pref + 'Step 1';
        placeholderOffset = pref.length;
        placeholderLen = 'Step 1'.length;
      } else {
        lines[i] = indent + pref + body;
      }
    } else if (kind === 'Check') {
      if (singleEmptyLine) {
        lines[i] = '- [ ] Task item';
        placeholderOffset = 6;
        placeholderLen = 'Task item'.length;
      } else {
        lines[i] = indent + '- [ ] ' + body;
      }
    }
  }

  const replacement = lines.join(eol);
  let newSelectionStart: number;
  let newSelectionLength: number;
  if (placeholderOffset >= 0) {
    newSelectionStart = blockStart + placeholderOffset;
    newSelectionLength = placeholderLen;
  } else if (lines.length === 1 && selLen === 0) {
    const delta = replacement.length - block.length;
    newSelectionStart = Math.max(
      blockStart,
      Math.min(blockStart + replacement.length, selStart + delta),
    );
    newSelectionLength = 0;
  } else {
    newSelectionStart = blockStart;
    newSelectionLength = replacement.length;
  }

  return {
    changed: true,
    replaceStart: blockStart,
    replaceLength: blockEnd - blockStart,
    replacement,
    newSelectionStart,
    newSelectionLength,
  };
}

export function applyCodeBlock(text: string, rawStart: number, rawLen: number): EditOp {
  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  const eol = detectEol(text);
  const fence = '```';

  if (selLen > 0) {
    let s = selStart;
    let e = selStart + selLen;
    while (s < e && (text[s] === '\r' || text[s] === '\n')) s++;
    while (e > s && (text[e - 1] === '\r' || text[e - 1] === '\n')) e--;
    if (s < e) {
      const chunk = text.slice(s, e);
      const cLines = chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
      if (
        cLines.length >= 2 &&
        cLines[0].trim().startsWith(fence) &&
        cLines[cLines.length - 1].trim() === fence
      ) {
        const unwrapped = cLines.slice(1, -1).join(eol);
        return {
          changed: true,
          replaceStart: s,
          replaceLength: e - s,
          replacement: unwrapped,
          newSelectionStart: s,
          newSelectionLength: unwrapped.length,
        };
      }
      const pre =
        s > 0 && text[s - 1] !== '\n' ? eol + eol : s > 1 && text[s - 2] !== '\n' ? eol : '';
      const post = e < text.length && text[e] !== '\r' && text[e] !== '\n' ? eol + eol : '';
      const rep = pre + fence + eol + chunk + eol + fence + post;
      return {
        changed: true,
        replaceStart: s,
        replaceLength: e - s,
        replacement: rep,
        newSelectionStart: s + pre.length + fence.length + eol.length,
        newSelectionLength: chunk.length,
      };
    }
  }

  let insPos = selStart;
  const [lineS, lineE] = getLineBounds(text, insPos);
  if (lineE > lineS && text.slice(lineS, lineE).trim()) {
    insPos = lineE;
  }
  let before = '';
  if (insPos > 0) {
    if (text[insPos - 1] !== '\n') before = eol + eol;
    else if (
      (insPos > 1 && text[insPos - 2] === '\n') ||
      (insPos > 2 && text[insPos - 2] === '\r' && text[insPos - 3] === '\n')
    ) {
      before = '';
    } else {
      before = eol;
    }
  }
  const after = insPos < text.length && text[insPos] !== '\r' && text[insPos] !== '\n' ? eol + eol : eol;
  const ph = '// code';
  const rep = before + fence + eol + ph + eol + fence + after;
  return {
    changed: true,
    replaceStart: insPos,
    replaceLength: 0,
    replacement: rep,
    newSelectionStart: insPos + before.length + fence.length + eol.length,
    newSelectionLength: ph.length,
  };
}

export function applyBlockInsert(
  text: string,
  rawStart: number,
  rawLen: number,
  snippet: string,
  selectToken = '',
): EditOp {
  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  const eol = detectEol(text);
  const normSnippet = snippet.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, eol);

  let repStart = selStart;
  const repLen = selLen;
  if (selLen === 0) {
    const [lineS, lineE] = getLineBounds(text, selStart);
    if (lineE > lineS && text.slice(lineS, lineE).trim()) {
      repStart = lineE;
    }
  }

  let before = '';
  if (repStart > 0) {
    if (text[repStart - 1] !== '\n') before = eol + eol;
    else if (repStart === 1) before = eol;
    else if (text[repStart - 2] === '\n') before = '';
    else if (repStart >= 3 && text[repStart - 2] === '\r' && text[repStart - 3] === '\n') {
      before = '';
    } else before = eol;
  }

  const afterPos = repStart + repLen;
  const after =
    afterPos < text.length && text[afterPos] !== '\r' && text[afterPos] !== '\n' ? eol + eol : eol;

  const full = before + normSnippet + after;
  let newSelectionStart = repStart + full.length;
  let newSelectionLength = 0;
  if (selectToken) {
    const tokIdx = normSnippet.indexOf(selectToken);
    if (tokIdx >= 0) {
      newSelectionStart = repStart + before.length + tokIdx;
      newSelectionLength = selectToken.length;
    }
  }

  return {
    changed: true,
    replaceStart: repStart,
    replaceLength: repLen,
    replacement: full,
    newSelectionStart,
    newSelectionLength,
  };
}

export function applyCheckboxToggleByIndex(
  text: string,
  checkboxOrdinal: number,
  isChecked: boolean,
): EditOp {
  if (!text || checkboxOrdinal < 0) {
    return {
      changed: false,
      replaceStart: 0,
      replaceLength: 0,
      replacement: '',
      newSelectionStart: 0,
      newSelectionLength: 0,
    };
  }

  let pos = 0;
  let seen = 0;
  let inCode = false;
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos);
    const rawEnd = nl < 0 ? text.length : nl;
    const lineEnd = rawEnd > pos && text[rawEnd - 1] === '\r' ? rawEnd - 1 : rawEnd;
    const line = text.slice(pos, lineEnd);

    if (line.trim().startsWith('```')) {
      inCode = !inCode;
    } else if (!inCode && RX_CHECK.test(line)) {
      if (seen === checkboxOrdinal) {
        const updated = line.replace(
          /^(\s*[-*+]\s+)\x5B[ xX]\x5D/,
          (_m, g1: string) => g1 + (isChecked ? '[x]' : '[ ]'),
        );
        return {
          changed: true,
          replaceStart: pos,
          replaceLength: lineEnd - pos,
          replacement: updated,
          newSelectionStart: pos + updated.length,
          newSelectionLength: 0,
        };
      }
      seen++;
    }

    if (nl < 0) break;
    pos = nl + 1;
  }

  return {
    changed: false,
    replaceStart: 0,
    replaceLength: 0,
    replacement: '',
    newSelectionStart: 0,
    newSelectionLength: 0,
  };
}

export function handleEnterKey(text: string, rawStart: number, rawLen: number): EditOp {
  const noOp: EditOp = {
    changed: false,
    replaceStart: rawStart,
    replaceLength: 0,
    replacement: '',
    newSelectionStart: rawStart,
    newSelectionLength: rawLen,
  };
  if (rawLen > 0) return noOp;
  const [selStart] = clampSelection(text, rawStart, rawLen);
  const [lineS, lineE] = getLineBounds(text, selStart);
  const line = text.slice(lineS, lineE);
  const eol = detectEol(text);

  const cm = RX_CHECK.exec(line);
  if (cm) {
    const indent = cm[1];
    const body = cm[3];
    if (!body.trim() && selStart === lineE) {
      return {
        changed: true,
        replaceStart: lineS,
        replaceLength: lineE - lineS,
        replacement: '',
        newSelectionStart: lineS,
        newSelectionLength: 0,
      };
    }
    if (selStart >= lineS + indent.length + 6) {
      const ins = eol + indent + '- [ ] ';
      return {
        changed: true,
        replaceStart: selStart,
        replaceLength: 0,
        replacement: ins,
        newSelectionStart: selStart + ins.length,
        newSelectionLength: 0,
      };
    }
    return noOp;
  }

  const bm = RX_BULLET.exec(line);
  if (bm) {
    const indent = bm[1];
    const body = bm[2];
    if (!body.trim() && selStart === lineE) {
      return {
        changed: true,
        replaceStart: lineS,
        replaceLength: lineE - lineS,
        replacement: '',
        newSelectionStart: lineS,
        newSelectionLength: 0,
      };
    }
    if (selStart >= lineS + indent.length + 2) {
      const ins = eol + indent + '- ';
      return {
        changed: true,
        replaceStart: selStart,
        replaceLength: 0,
        replacement: ins,
        newSelectionStart: selStart + ins.length,
        newSelectionLength: 0,
      };
    }
    return noOp;
  }

  const nm = RX_NUMBER.exec(line);
  if (nm) {
    const indent = nm[1];
    const numStr = nm[2];
    const body = nm[3];
    if (!body.trim() && selStart === lineE) {
      return {
        changed: true,
        replaceStart: lineS,
        replaceLength: lineE - lineS,
        replacement: '',
        newSelectionStart: lineS,
        newSelectionLength: 0,
      };
    }
    const nVal = Number.parseInt(numStr, 10);
    if (Number.isFinite(nVal) && selStart >= lineS + indent.length + numStr.length + 2) {
      const ins = eol + indent + String(nVal + 1) + '. ';
      return {
        changed: true,
        replaceStart: selStart,
        replaceLength: 0,
        replacement: ins,
        newSelectionStart: selStart + ins.length,
        newSelectionLength: 0,
      };
    }
  }

  return noOp;
}

export function handleTabKey(
  text: string,
  rawStart: number,
  rawLen: number,
  isShift: boolean,
): EditOp {
  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  const [blockStart, blockEnd] = getBlockLineBounds(text, selStart, selLen);
  const block = text.slice(blockStart, blockEnd);
  const multiLine = block.includes('\n');

  if (!multiLine && !isShift && !(RX_CHECK.test(block) || RX_BULLET.test(block) || RX_NUMBER.test(block))) {
    return {
      changed: true,
      replaceStart: selStart,
      replaceLength: selLen,
      replacement: '  ',
      newSelectionStart: selStart + 2,
      newSelectionLength: 0,
    };
  }

  const eol = detectEol(text);
  const lines = block.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (isShift) {
      if (lines[i].startsWith('  ')) lines[i] = lines[i].slice(2);
      else if (lines[i].startsWith('\t') || lines[i].startsWith(' ')) lines[i] = lines[i].slice(1);
    } else if (lines[i].trim() || lines.length === 1) {
      lines[i] = '  ' + lines[i];
    }
  }

  const rep = lines.join(eol);
  const newS = multiLine
    ? blockStart
    : Math.max(blockStart, Math.min(blockStart + rep.length, selStart + (rep.length - block.length)));
  const newL = multiLine ? rep.length : 0;

  return {
    changed: true,
    replaceStart: blockStart,
    replaceLength: blockEnd - blockStart,
    replacement: rep,
    newSelectionStart: newS,
    newSelectionLength: newL,
  };
}

export function inspectFormatState(text: string, rawStart: number, rawLen: number): FormatState {
  const st: FormatState = {
    h1: false,
    h2: false,
    h3: false,
    bold: false,
    italic: false,
    strike: false,
    code: false,
    bullet: false,
    number: false,
    check: false,
    quote: false,
  };
  if (!text) return st;

  const [selStart, selLen] = clampSelection(text, rawStart, rawLen);
  const [lineS, lineE] = getLineBounds(text, selStart);
  const line = text.slice(lineS, lineE);

  st.h1 = /^\s*#\s+/.test(line);
  st.h2 = /^\s*##\s+/.test(line);
  st.h3 = /^\s*###\s+/.test(line);
  st.check = RX_CHECK.test(line);
  st.bullet = !st.check && RX_BULLET.test(line);
  st.number = RX_NUMBER.test(line);
  st.quote = RX_QUOTE.test(line);

  const relS = Math.max(0, Math.min(line.length, selStart - lineS));
  const relE = Math.max(relS, Math.min(line.length, selStart + selLen - lineS));

  st.bold = Boolean(findEnclosingPair(line, relS, relE, '**'));
  st.strike = Boolean(findEnclosingPair(line, relS, relE, '~~'));
  st.code = Boolean(findEnclosingPair(line, relS, relE, '`'));

  let wS = relS;
  let wE = relE;
  if (wS === wE) {
    while (wS > 0 && isWordChar(line[wS - 1])) wS--;
    while (wE < line.length && isWordChar(line[wE])) wE++;
  }
  let ls = 0;
  while (wS - ls > 0 && line[wS - ls - 1] === '*' && ls < 3) ls++;
  let rs = 0;
  while (wE + rs < line.length && line[wE + rs] === '*' && rs < 3) rs++;
  if (ls % 2 === 1 && rs % 2 === 1) st.italic = true;

  return st;
}

export function buildTableMarkdown(rows: number, cols: number): string {
  const rCount = Math.max(1, Math.min(20, Math.round(rows)));
  const cCount = Math.max(1, Math.min(10, Math.round(cols)));
  const headers: string[] = [];
  const seps: string[] = [];
  for (let c = 1; c <= cCount; c++) {
    headers.push('Column ' + String(c));
    seps.push(':---:');
  }
  const out: string[] = [
    '| ' + headers.join(' | ') + ' |',
    '| ' + seps.join(' | ') + ' |',
  ];
  for (let r = 1; r <= rCount; r++) {
    const cells: string[] = [];
    for (let c = 1; c <= cCount; c++) cells.push('Value');
    out.push('| ' + cells.join(' | ') + ' |');
  }
  return out.join('\n');
}
