import { describe, expect, it } from 'vitest';
import {
  applyBlockInsert,
  applyCheckboxToggleByIndex,
  applyCodeBlock,
  applyEditOpToString,
  applyInline,
  applyLinePrefix,
  buildTableMarkdown,
  getLinkTarget,
  handleEnterKey,
  handleTabKey,
  inspectFormatState,
} from './ops';
import { buildStandaloneHtml } from './htmlExport';

describe('Studio Editor Operations', () => {
  it('expands caret inside English & Persian ZWNJ words for Bold and toggles off cleanly', () => {
    const r1 = applyEditOpToString('hello world', applyInline('hello world', 2, 0, 'Bold'));
    expect(r1).toBe('**hello** world');
    const r2 = applyEditOpToString(r1, applyInline(r1, 4, 0, 'Bold'));
    expect(r2).toBe('hello world');

    const fa = 'من می‌خواهم بنویسم';
    const faBold = applyEditOpToString(fa, applyInline(fa, 6, 0, 'Bold'));
    expect(faBold).toBe('من **می‌خواهم** بنویسم');
  });

  it('trims sloppy outer spaces and partial asterisks without stacking markers', () => {
    expect(applyEditOpToString('  hello  ', applyInline('  hello  ', 0, 9, 'Bold'))).toBe(
      '  **hello**  ',
    );
    expect(applyEditOpToString('**hello**', applyInline('**hello**', 1, 6, 'Bold'))).toBe('hello');
  });

  it('composes Bold + Italic cleanly and toggles each independently', () => {
    expect(applyEditOpToString('**hello**', applyInline('**hello**', 2, 5, 'Italic'))).toBe(
      '***hello***',
    );
    expect(applyEditOpToString('***hello***', applyInline('***hello***', 3, 5, 'Bold'))).toBe(
      '*hello*',
    );
    expect(applyEditOpToString('***hello***', applyInline('***hello***', 3, 5, 'Italic'))).toBe(
      '**hello**',
    );
  });

  it('splits enclosing bold span when unbolding a sub-selection', () => {
    expect(
      applyEditOpToString('**hello big world**', applyInline('**hello big world**', 8, 3, 'Bold')),
    ).toBe('**hello** big **world**');
    expect(
      applyEditOpToString('**hello world**', applyInline('**hello world**', 2, 5, 'Bold')),
    ).toBe('hello **world**');
  });

  it('preserves headings and list prefixes on multi-line inline formatting', () => {
    const ml = '# Title\n- item one\n\n- item two';
    expect(applyEditOpToString(ml, applyInline(ml, 0, ml.length, 'Bold'))).toBe(
      '# **Title**\n- **item one**\n\n- **item two**',
    );
  });

  it('converts between block prefixes cleanly without stacking and clears formatting', () => {
    expect(applyEditOpToString('- item', applyLinePrefix('- item', 2, 0, 'H2'))).toBe('## item');
    expect(applyEditOpToString('## item', applyLinePrefix('## item', 3, 0, 'Check'))).toBe(
      '- [ ] item',
    );
    expect(applyEditOpToString('- [ ] item', applyLinePrefix('- [ ] item', 6, 0, 'Number'))).toBe(
      '1. item',
    );
    expect(applyEditOpToString('1. item', applyLinePrefix('1. item', 3, 0, 'Number'))).toBe('item');
    expect(
      applyEditOpToString(
        '> ## **bold** [link](https://example.com)',
        applyLinePrefix('> ## **bold** [link](https://example.com)', 0, 40, 'ClearFormat'),
      ),
    ).toBe('bold link');
  });

  it('handles numbered lists across blank lines, block inserts, code blocks, Enter & Tab', () => {
    const bml = 'First\n\nSecond';
    expect(applyEditOpToString(bml, applyLinePrefix(bml, 0, bml.length, 'Number'))).toBe(
      '1. First\n\n2. Second',
    );
    expect(
      applyEditOpToString('Hello world', applyBlockInsert('Hello world', 3, 0, '---')),
    ).toBe('Hello world\r\n\r\n---\r\n');
    expect(applyEditOpToString('1. First', handleEnterKey('1. First', 8, 0))).toBe(
      '1. First\r\n2. ',
    );
    expect(applyEditOpToString('- ', handleEnterKey('- ', 2, 0))).toBe('');
    expect(applyEditOpToString('- item', handleTabKey('- item', 4, 0, false))).toBe('  - item');
    expect(applyEditOpToString('  - item', handleTabKey('  - item', 6, 0, true))).toBe('- item');

    const fenced = applyEditOpToString('const x = 1;', applyCodeBlock('const x = 1;', 0, 12));
    expect(fenced).toBe('```\r\nconst x = 1;\r\n```');
    expect(applyEditOpToString(fenced, applyCodeBlock(fenced, 0, fenced.length))).toBe(
      'const x = 1;',
    );
  });

  it('toggles checkboxes by ordinal while ignoring fenced code blocks', () => {
    const doc = '```\n- [ ] fake\n```\n- [ ] real one\n- [x] real two';
    const r1 = applyEditOpToString(doc, applyCheckboxToggleByIndex(doc, 0, true));
    expect(r1).toContain('- [ ] fake');
    expect(r1).toContain('- [x] real one');
    const r2 = applyEditOpToString(r1, applyCheckboxToggleByIndex(r1, 1, false));
    expect(r2).toContain('- [ ] real two');
  });

  it('inspects active format state, extracts link targets, builds tables, and exports BiDi HTML', () => {
    const st = inspectFormatState('## **hello** world', 6, 0);
    expect(st.h2).toBe(true);
    expect(st.bold).toBe(true);
    expect(st.italic).toBe(false);

    const lt = getLinkTarget('Visit Varaq today', 8, 0);
    expect(lt.displayText).toBe('Varaq');

    const tbl = buildTableMarkdown(2, 3);
    expect(tbl.split('\n').length).toBe(4);
    expect(tbl).toContain('| :---: | :---: | :---: |');

    const html = buildStandaloneHtml('# سلام دنیا\n\nکد `Ctrl+S` کار می‌کند.', 'تست', 'auto');
    expect(html).toContain('lang="fa" dir="rtl"');
    expect(html).toMatch(/<code[^>]*>Ctrl\+S<\/code>/);
    expect(html).not.toContain('data-copy-code="true"');
  });
});
