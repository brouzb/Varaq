import type { FormatState, InlineFormatKind, LinePrefixKind } from '../editor/ops';
import type { UiStrings } from '../i18n/strings';
import { ICONS } from './icons';

export interface StudioToolbarCallbacks {
  onInline: (kind: InlineFormatKind) => void;
  onLinePrefix: (kind: LinePrefixKind) => void;
  onCodeBlock: () => void;
  onDivider: () => void;
  onTable: () => void;
  onLink: () => void;
  onImage: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTemplates: () => void;
  onGuide: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExportHtml: () => void;
}

export class StudioToolbar {
  public readonly el: HTMLElement;
  private stateButtons = new Map<keyof FormatState, HTMLButtonElement>();
  private saveBtn!: HTMLButtonElement;

  constructor(strings: UiStrings, cb: StudioToolbarCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'studio-toolbar';
    this.el.setAttribute('role', 'toolbar');
    this.el.dir = 'ltr';

    const preventSteal = (btn: HTMLButtonElement): void => {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
    };

    const mkBtn = (
      label: string,
      title: string,
      onClick: () => void,
      opts?: {
        icon?: string;
        stateKey?: keyof FormatState;
        primary?: boolean;
        extraClass?: string;
        action?: string;
      },
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'studio-tool-btn' +
        (opts?.primary ? ' is-primary' : '') +
        (opts?.extraClass ? ' ' + opts.extraClass : '');
      btn.title = title;
      if (opts?.action) btn.dataset.action = opts.action;
      if (opts?.icon) {
        btn.innerHTML = opts.icon + (label ? '<span>' + label + '</span>' : '');
      } else {
        btn.textContent = label;
      }
      preventSteal(btn);
      btn.addEventListener('click', onClick);
      if (opts?.stateKey) {
        this.stateButtons.set(opts.stateKey, btn);
      }
      return btn;
    };

    const sep = (): HTMLElement => {
      const d = document.createElement('span');
      d.className = 'studio-tool-sep';
      d.setAttribute('aria-hidden', 'true');
      return d;
    };

    this.saveBtn = mkBtn(strings.saveBtn, strings.saveBtn + ' (Ctrl+S)', cb.onSave, {
      icon: ICONS.save,
      primary: true,
    });

    this.el.append(
      this.saveBtn,
      mkBtn(strings.saveAsBtn, strings.saveAsBtn + ' (Ctrl+Shift+S)', cb.onSaveAs),
      mkBtn(strings.templatesBtn, strings.templatesBtn + ' — starter layouts', cb.onTemplates),
      mkBtn(strings.exportHtmlBtn, strings.exportHtmlBtn + ' — standalone page', cb.onExportHtml, {
        icon: ICONS.exportHtml,
      }),
      sep(),
      mkBtn('', 'Undo (Ctrl+Z)', cb.onUndo, { icon: ICONS.undo }),
      mkBtn('', 'Redo (Ctrl+Y)', cb.onRedo, { icon: ICONS.redo }),
      sep(),
      mkBtn('H1', 'Heading 1 — # Main Title  [Ctrl+1] (adds to Outline)', () => cb.onLinePrefix('H1'), {
        stateKey: 'h1',
        extraClass: 'is-strong',
      }),
      mkBtn('H2', 'Heading 2 — ## Section  [Ctrl+2]', () => cb.onLinePrefix('H2'), { stateKey: 'h2' }),
      mkBtn('H3', 'Heading 3 — ### Sub-section  [Ctrl+3]', () => cb.onLinePrefix('H3'), { stateKey: 'h3' }),
      sep(),
      mkBtn('B', 'Bold — **text**  [Ctrl+B]', () => cb.onInline('Bold'), {
        stateKey: 'bold',
        extraClass: 'is-strong',
      }),
      mkBtn('I', 'Italic — *text*  [Ctrl+I]', () => cb.onInline('Italic'), {
        stateKey: 'italic',
        extraClass: 'is-italic',
      }),
      mkBtn('S', 'Strikethrough — ~~text~~', () => cb.onInline('Strike'), {
        stateKey: 'strike',
        extraClass: 'is-strike',
      }),
      mkBtn('Code', 'Inline Code — `code`', () => cb.onInline('Code'), {
        stateKey: 'code',
        extraClass: 'is-mono',
      }),
      sep(),
      mkBtn('• List', 'Bullet List — - item', () => cb.onLinePrefix('Bullet'), { stateKey: 'bullet' }),
      mkBtn('1. List', 'Numbered List — 1. step', () => cb.onLinePrefix('Number'), { stateKey: 'number' }),
      mkBtn('☑ Task', 'Interactive Checklist — - [ ] task', () => cb.onLinePrefix('Check'), { stateKey: 'check' }),
      mkBtn('Quote', 'Callout Blockquote — > note', () => cb.onLinePrefix('Quote'), { stateKey: 'quote' }),
      mkBtn('Code Block', 'Multi-line Code Block (fenced)', cb.onCodeBlock),
      mkBtn('Divider', 'Horizontal Divider Line (---)', cb.onDivider),
      sep(),
      mkBtn('Table…', 'Visual Table Builder — | Col 1 | Col 2 |', cb.onTable),
      mkBtn('Link…', 'Insert Clickable Link — [Text](URL)  [Ctrl+K]', cb.onLink),
      mkBtn('Image…', 'Insert Image — ![Alt](path)', cb.onImage),
      sep(),
      mkBtn('Clear', 'Clear Markdown Formatting on selected lines', () => cb.onLinePrefix('ClearFormat')),
      mkBtn(strings.mdGuideBtn, strings.mdGuideTitle, cb.onGuide, {
        icon: ICONS.help,
        extraClass: 'is-guide',
        action: 'md-guide',
      }),
    );
  }

  public updateActiveState(state: FormatState): void {
    for (const [key, btn] of this.stateButtons.entries()) {
      btn.dataset.active = String(Boolean(state[key]));
    }
  }

  public setDirty(isDirty: boolean): void {
    this.saveBtn.dataset.dirty = String(isDirty);
  }
}
