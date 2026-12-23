import { buildTableMarkdown } from '../editor/ops';
import { STUDIO_TEMPLATES, type StudioTemplate } from '../editor/templates';
import type { UiStrings } from '../i18n/strings';

function openModalShell(
  title: string,
  subtitle: string | null,
  dir: 'ltr' | 'rtl',
  onClose: () => void,
): { backdrop: HTMLElement; body: HTMLElement; footer: HTMLElement; close: () => void } {
  const backdrop = document.createElement('div');
  backdrop.className = 'varaq-modal-backdrop';
  backdrop.dir = dir;

  const dialog = document.createElement('div');
  dialog.className = 'varaq-modal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');

  const header = document.createElement('div');
  header.className = 'varaq-modal-header';
  const h2 = document.createElement('h2');
  h2.className = 'varaq-modal-title';
  h2.textContent = title;
  header.appendChild(h2);

  if (subtitle) {
    const sub = document.createElement('p');
    sub.className = 'varaq-modal-sub';
    sub.textContent = subtitle;
    header.appendChild(sub);
  }

  const body = document.createElement('div');
  body.className = 'varaq-modal-body';

  const footer = document.createElement('div');
  footer.className = 'varaq-modal-footer';

  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  const close = (): void => {
    window.removeEventListener('keydown', onKey);
    backdrop.remove();
    onClose();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  window.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);

  return { backdrop, body, footer, close };
}

export function showTemplatesModal(
  strings: UiStrings,
  onPick: (tpl: StudioTemplate) => void,
): void {
  const isFa = strings.locale === 'fa';
  const { body, footer, close } = openModalShell(
    strings.templatesModalTitle,
    strings.templatesModalSubtitle,
    strings.chromeDir,
    () => {},
  );

  const grid = document.createElement('div');
  grid.className = 'tpl-grid';

  for (const tpl of STUDIO_TEMPLATES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tpl-card';

    const tag = document.createElement('span');
    tag.className = 'tpl-tag';
    tag.textContent = isFa ? tpl.tagFa : tpl.tag;

    const title = document.createElement('span');
    title.className = 'tpl-title';
    title.textContent = isFa ? tpl.titleFa : tpl.title;

    const desc = document.createElement('span');
    desc.className = 'tpl-desc';
    desc.textContent = isFa ? tpl.descFa : tpl.desc;

    card.append(tag, title, desc);
    card.addEventListener('click', () => {
      close();
      onPick(tpl);
    });
    grid.appendChild(card);
  }

  body.appendChild(grid);

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pill-btn';
  cancelBtn.textContent = strings.modalCancel;
  cancelBtn.addEventListener('click', close);
  footer.appendChild(cancelBtn);
}

export function showTableBuilderModal(
  strings: UiStrings,
  onInsert: (markdownTable: string) => void,
): void {
  const { body, footer, close } = openModalShell(
    strings.tableModalTitle,
    null,
    strings.chromeDir,
    () => {},
  );

  let rows = 3;
  let cols = 3;

  const controls = document.createElement('div');
  controls.className = 'table-builder-controls';

  const mkStepper = (
    label: string,
    getVal: () => number,
    setVal: (v: number) => void,
    min: number,
    max: number,
  ): HTMLElement => {
    const wrap = document.createElement('div');
    wrap.className = 'table-stepper';

    const lbl = document.createElement('span');
    lbl.textContent = label;

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'icon-btn';
    minus.textContent = '−';

    const valEl = document.createElement('strong');
    valEl.className = 'table-stepper-val';
    valEl.textContent = String(getVal());

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'icon-btn';
    plus.textContent = '+';

    minus.addEventListener('click', () => {
      const next = Math.max(min, getVal() - 1);
      setVal(next);
      valEl.textContent = String(next);
      renderGrid();
    });
    plus.addEventListener('click', () => {
      const next = Math.min(max, getVal() + 1);
      setVal(next);
      valEl.textContent = String(next);
      renderGrid();
    });

    wrap.append(lbl, minus, valEl, plus);
    return wrap;
  };

  const preview = document.createElement('div');
  preview.className = 'table-mini-preview';

  const renderGrid = (): void => {
    preview.innerHTML = '';
    const tbl = document.createElement('div');
    tbl.className = 'table-mini-grid';
    const visRows = Math.min(rows + 1, 7);
    for (let r = 0; r < visRows; r++) {
      const rowEl = document.createElement('div');
      rowEl.className = 'table-mini-row';
      for (let c = 0; c < cols; c++) {
        const cell = document.createElement('span');
        cell.className = r === 0 ? 'table-mini-cell is-header' : 'table-mini-cell';
        rowEl.appendChild(cell);
      }
      tbl.appendChild(rowEl);
    }
    preview.appendChild(tbl);
  };

  controls.append(
    mkStepper(strings.tableRowsLabel, () => rows, (v) => { rows = v; }, 1, 15),
    mkStepper(strings.tableColsLabel, () => cols, (v) => { cols = v; }, 1, 8),
  );
  body.append(controls, preview);
  renderGrid();

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pill-btn';
  cancelBtn.textContent = strings.modalCancel;
  cancelBtn.addEventListener('click', close);

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'primary-btn';
  okBtn.textContent = strings.tableInsertBtn;
  okBtn.addEventListener('click', () => {
    close();
    onInsert(buildTableMarkdown(rows, cols));
  });

  footer.append(cancelBtn, okBtn);
}

export function showLinkModal(
  strings: UiStrings,
  initialText: string,
  onInsert: (label: string, url: string) => void,
): void {
  const { body, footer, close } = openModalShell(
    strings.linkModalTitle,
    null,
    strings.chromeDir,
    () => {},
  );

  const field1 = document.createElement('label');
  field1.className = 'varaq-field';
  const l1 = document.createElement('span');
  l1.textContent = strings.linkTextLabel;
  const textInput = document.createElement('input');
  textInput.type = 'text';
  textInput.className = 'varaq-input';
  textInput.value = initialText;
  field1.append(l1, textInput);

  const field2 = document.createElement('label');
  field2.className = 'varaq-field';
  const l2 = document.createElement('span');
  l2.textContent = strings.linkUrlLabel;
  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.className = 'varaq-input';
  urlInput.dir = 'ltr';
  urlInput.value = 'https://';
  field2.append(l2, urlInput);

  body.append(field1, field2);

  const submit = (): void => {
    const url = urlInput.value.trim();
    if (!url || url === 'https://') return;
    const lbl = textInput.value.trim() || 'Link';
    close();
    onInsert(lbl, url);
  };

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  });
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      urlInput.focus();
    }
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pill-btn';
  cancelBtn.textContent = strings.modalCancel;
  cancelBtn.addEventListener('click', close);

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'primary-btn';
  okBtn.textContent = strings.linkInsertBtn;
  okBtn.addEventListener('click', submit);

  footer.append(cancelBtn, okBtn);
  window.setTimeout(() => {
    if (initialText) {
      urlInput.focus();
      urlInput.setSelectionRange(urlInput.value.length, urlInput.value.length);
    } else {
      textInput.focus();
    }
  }, 15);
}


interface MdGuideEntry {
  title: string;
  titleFa: string;
  syntax: string;
  desc: string;
  descFa: string;
  snippet: string;
}

const MD_GUIDE_ENTRIES: MdGuideEntry[] = [
  {
    title: 'Headings & Outline',
    titleFa: 'تیترها و فهرست خودکار',
    syntax: '# Title  /  ## Section  /  ### Sub',
    desc: 'Automatically builds the clickable Outline sidebar on the left.',
    descFa: 'به‌صورت خودکار فهرست قابل کلیک سمت چپ را می‌سازد.',
    snippet: '## New Section Heading\n\nWrite your paragraph under this heading.',
  },
  {
    title: 'Bold, Italic & Highlighted Code',
    titleFa: 'بولد، ایتالیک و کد درون‌خطی',
    syntax: '**bold**  *italic*  ~~strike~~  `code`',
    desc: 'Emphasize key ideas or isolate technical terms and shortcuts.',
    descFa: 'برجسته‌سازی نکات کلیدی و ایزوله‌سازی اصطلاحات فنی.',
    snippet: 'This has **bold**, *italic*, ~~strikethrough~~, and `inline code`.',
  },
  {
    title: 'Interactive Task Checklist',
    titleFa: 'چک‌لیست تعاملی',
    syntax: '- [ ] Todo   /   - [x] Done',
    desc: 'Creates clickable checkboxes right inside the live preview.',
    descFa: 'چک‌باکس‌های قابل تیک‌زدن در پیش‌نمایش زنده می‌سازد.',
    snippet: '- [x] Explore Markdown capabilities\n- [ ] Complete the next item',
  },
  {
    title: 'Blockquote / Callout',
    titleFa: 'نقل‌قول و کادر نکته',
    syntax: '> Important insight or quote',
    desc: 'Highlights quotes, warnings, or key book takeaways.',
    descFa: 'مناسب برای برجسته‌کردن نقل‌قول‌ها و نکات مهم کتاب.',
    snippet: '> Key takeaway: Clean Markdown stays readable forever, completely offline.',
  },
  {
    title: 'Structured Table',
    titleFa: 'جدول منظم',
    syntax: '| Col 1 | Col 2 |',
    desc: 'Compare options, metrics, or specs cleanly in columns.',
    descFa: 'مقایسه گزینه‌ها و داده‌ها در ستون‌های منظم.',
    snippet: '| Feature | Benefit |\n| :---: | :---: |\n| Offline | Works anywhere |\n| BiDi RTL | Clean Persian + English |',
  },
  {
    title: 'Multi-line Code Block',
    titleFa: 'بلوک کد چندخطی',
    syntax: 'fenced code block',
    desc: 'Displays formatted code with syntax highlighting and a Copy button.',
    descFa: 'نمایش کد با رنگ‌آمیزی دستوری و دکمه کپی جداگانه.',
    snippet: '```ts\nconst greeting = "Hello Varaq";\nconsole.log(greeting);\n```',
  },
  {
    title: 'Links & Footnotes',
    titleFa: 'لینک و پاورقی',
    syntax: '[Title](https://...)  /  [^1]',
    desc: 'Link to websites, other .md files, or academic footnotes.',
    descFa: 'لینک به وب‌سایت، فایل‌های مارک‌داون دیگر یا پاورقی علمی.',
    snippet: 'Learn more at [Example](https://example.com) with a footnote[^note].\n\n[^note]: Footnotes render cleanly at the bottom.',
  },
  {
    title: 'Horizontal Divider',
    titleFa: 'خط جداکننده بخش‌ها',
    syntax: '---',
    desc: 'Separates chapters or major sections cleanly.',
    descFa: 'جداکردن فصل‌ها یا بخش‌های مستقل یک سند.',
    snippet: '---',
  },
];

export function showMarkdownGuideModal(
  strings: UiStrings,
  onInsertSnippet: (snippet: string) => void,
): void {
  const isFa = strings.locale === 'fa';
  const { body, footer, close } = openModalShell(
    strings.mdGuideTitle,
    strings.mdGuideSubtitle,
    strings.chromeDir,
    () => {},
  );

  const grid = document.createElement('div');
  grid.className = 'guide-grid';

  for (const item of MD_GUIDE_ENTRIES) {
    const card = document.createElement('div');
    card.className = 'guide-card';

    const top = document.createElement('div');
    top.className = 'guide-card-top';

    const title = document.createElement('strong');
    title.className = 'guide-card-title';
    title.textContent = isFa ? item.titleFa : item.title;

    const insBtn = document.createElement('button');
    insBtn.type = 'button';
    insBtn.className = 'link-btn guide-insert-btn';
    insBtn.textContent = strings.mdGuideInsertBtn;
    insBtn.addEventListener('click', () => {
      close();
      onInsertSnippet(item.snippet);
    });

    top.append(title, insBtn);

    const code = document.createElement('code');
    code.className = 'guide-card-syntax';
    code.dir = 'ltr';
    code.textContent = item.syntax;

    const desc = document.createElement('span');
    desc.className = 'guide-card-desc';
    desc.textContent = isFa ? item.descFa : item.desc;

    card.append(top, code, desc);
    grid.appendChild(card);
  }

  body.appendChild(grid);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pill-btn';
  closeBtn.textContent = strings.modalCancel;
  closeBtn.addEventListener('click', close);
  footer.appendChild(closeBtn);
}
