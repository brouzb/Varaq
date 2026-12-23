import type { UiStrings } from '../i18n/strings';
import type {
  ConvertDoneEvent,
  ConvertItemEvent,
  ConvertProgressEvent,
} from './bridge';
import { ICONS } from './icons';

export interface ConvertPanelCallbacks {
  onPickFiles: () => void;
  onPickFolder: () => void;
  onCancel: () => void;
  onToggleOverwrite: (overwrite: boolean) => void;
  onOpenConverted: (mdPath: string) => void;
  onRevealPath: (path: string) => void;
  onClose: () => void;
}

export class ConvertPanel {
  public readonly el: HTMLElement;
  private strings: UiStrings;
  private cb: ConvertPanelCallbacks;

  private overwriteInput!: HTMLInputElement;
  private progressWrap!: HTMLElement;
  private progressBar!: HTMLProgressElement;
  private progressText!: HTMLElement;
  private cancelBtn!: HTMLButtonElement;
  private emptyEl!: HTMLElement;
  private listEl!: HTMLUListElement;
  private clearBtn!: HTMLButtonElement;
  private itemCount = 0;

  constructor(strings: UiStrings, initialOverwrite: boolean, cb: ConvertPanelCallbacks) {
    this.strings = strings;
    this.cb = cb;

    this.el = document.createElement('main');
    this.el.className = 'convert-workspace';
    this.el.dir = strings.chromeDir;
    this.el.hidden = true;

    const card = document.createElement('div');
    card.className = 'convert-container';

    // Header
    const head = document.createElement('div');
    head.className = 'convert-header';

    const headText = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'convert-title';
    h1.textContent = strings.convertTitle;
    const sub = document.createElement('p');
    sub.className = 'convert-subtitle';
    sub.textContent = strings.convertSubtitle;
    headText.append(h1, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', strings.findClose);
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => cb.onClose());

    head.append(headText, closeBtn);

    // Drop & Actions Card
    const dropCard = document.createElement('section');
    dropCard.className = 'convert-drop-card';

    const iconBox = document.createElement('div');
    iconBox.className = 'convert-drop-icon';
    iconBox.innerHTML = ICONS.convert;

    const dTitle = document.createElement('p');
    dTitle.className = 'convert-drop-title';
    dTitle.textContent = strings.convertDropTitle;

    const dHint = document.createElement('p');
    dHint.className = 'convert-drop-hint';
    dHint.textContent = strings.convertDropHint;

    const actions = document.createElement('div');
    actions.className = 'convert-actions';

    const filesBtn = document.createElement('button');
    filesBtn.type = 'button';
    filesBtn.className = 'primary-btn';
    filesBtn.textContent = strings.choosePdfEpubFiles;
    filesBtn.addEventListener('click', () => cb.onPickFiles());

    const folderBtn = document.createElement('button');
    folderBtn.type = 'button';
    folderBtn.className = 'pill-btn';
    folderBtn.textContent = strings.chooseFolderBtn;
    folderBtn.addEventListener('click', () => cb.onPickFolder());

    actions.append(filesBtn, folderBtn);

    const optRow = document.createElement('label');
    optRow.className = 'convert-option-row';
    this.overwriteInput = document.createElement('input');
    this.overwriteInput.type = 'checkbox';
    this.overwriteInput.checked = initialOverwrite;
    this.overwriteInput.addEventListener('change', () => {
      cb.onToggleOverwrite(this.overwriteInput.checked);
    });
    const optLbl = document.createElement('span');
    optLbl.textContent = strings.overwriteExistingLabel;
    optRow.append(this.overwriteInput, optLbl);

    // Progress bar (hidden when idle)
    this.progressWrap = document.createElement('div');
    this.progressWrap.className = 'convert-progress-row';
    this.progressWrap.hidden = true;

    const progInfo = document.createElement('div');
    progInfo.className = 'convert-progress-info';
    this.progressText = document.createElement('span');
    this.progressText.className = 'convert-progress-text';
    this.progressBar = document.createElement('progress');
    this.progressBar.className = 'convert-progress-bar';
    this.progressBar.value = 0;
    this.progressBar.max = 100;
    progInfo.append(this.progressText, this.progressBar);

    this.cancelBtn = document.createElement('button');
    this.cancelBtn.type = 'button';
    this.cancelBtn.className = 'pill-btn is-danger';
    this.cancelBtn.textContent = strings.cancelConvertBtn;
    this.cancelBtn.addEventListener('click', () => cb.onCancel());

    this.progressWrap.append(progInfo, this.cancelBtn);

    dropCard.append(iconBox, dTitle, dHint, actions, optRow, this.progressWrap);

    // Activity Section
    const actCard = document.createElement('section');
    actCard.className = 'convert-activity-card';

    const actHead = document.createElement('div');
    actHead.className = 'convert-activity-header';
    const actTitle = document.createElement('span');
    actTitle.textContent = strings.convertActivityTitle;
    this.clearBtn = document.createElement('button');
    this.clearBtn.type = 'button';
    this.clearBtn.className = 'link-btn';
    this.clearBtn.textContent = strings.clearRecent;
    this.clearBtn.hidden = true;
    this.clearBtn.addEventListener('click', () => this.clearItems());
    actHead.append(actTitle, this.clearBtn);

    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'convert-activity-empty';
    this.emptyEl.textContent = strings.convertEmptyActivity;

    this.listEl = document.createElement('ul');
    this.listEl.className = 'convert-activity-list';
    this.listEl.hidden = true;

    actCard.append(actHead, this.emptyEl, this.listEl);
    card.append(head, dropCard, actCard);
    this.el.appendChild(card);
  }

  public setOverwrite(value: boolean): void {
    this.overwriteInput.checked = value;
  }

  public getOverwrite(): boolean {
    return this.overwriteInput.checked;
  }

  public setBusy(busy: boolean): void {
    this.progressWrap.hidden = !busy;
    if (busy) {
      this.progressBar.removeAttribute('value');
      this.progressText.textContent = this.strings.convertTitle + '…';
    }
  }

  public onProgress(evt: ConvertProgressEvent): void {
    this.progressWrap.hidden = false;
    const safeTotal = Math.max(1, evt.total);
    this.progressBar.max = safeTotal;
    this.progressBar.value = Math.min(safeTotal, evt.current);
    const base = this.strings.convertProgress(evt.current, safeTotal, evt.file);
    const q = evt.queued ?? 0;
    this.progressText.textContent =
      q > 0
        ? base + (this.strings.locale === 'fa' ? '  (در صف: ' + q + ')' : '  (' + q + ' queued)')
        : base;
  }

  public onItem(evt: ConvertItemEvent): void {
    this.itemCount++;
    this.emptyEl.hidden = true;
    this.listEl.hidden = false;
    this.clearBtn.hidden = false;

    const li = document.createElement('li');
    li.className = 'convert-item';
    li.dataset.status = evt.status;

    const meta = document.createElement('div');
    meta.className = 'convert-item-meta';

    const name = document.createElement('span');
    name.className = 'convert-item-name';
    name.textContent = evt.file;
    name.title = evt.file;

    const detail = document.createElement('span');
    detail.className = 'convert-item-detail';
    detail.textContent = evt.detail + (evt.folder ? '  •  ' + evt.folder : '');
    detail.title = evt.folder;

    meta.append(name, detail);

    const badge = document.createElement('span');
    badge.className = 'convert-badge';
    badge.dataset.status = evt.status;
    if (evt.status === 'ok') badge.textContent = this.strings.statusConverted;
    else if (evt.status === 'exists') badge.textContent = this.strings.statusExists;
    else if (evt.status === 'skip') badge.textContent = this.strings.statusSkipped;
    else badge.textContent = this.strings.statusError;

    const btns = document.createElement('div');
    btns.className = 'convert-item-actions';

    if (evt.target) {
      const revealBtn = document.createElement('button');
      revealBtn.type = 'button';
      revealBtn.className = 'link-btn';
      revealBtn.textContent = this.strings.convertRevealBtn;
      revealBtn.addEventListener('click', () => this.cb.onRevealPath(evt.target));
      btns.appendChild(revealBtn);
    }

    if (evt.canEdit && evt.target) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'pill-btn';
      editBtn.textContent = this.strings.convertEditBtn;
      editBtn.addEventListener('click', () => this.cb.onOpenConverted(evt.target));
      btns.appendChild(editBtn);
    }

    li.append(meta, badge, btns);
    this.listEl.prepend(li);
  }

  public onDone(_evt: ConvertDoneEvent): void {
    this.setBusy(false);
  }

  public clearItems(): void {
    this.itemCount = 0;
    this.listEl.innerHTML = '';
    this.listEl.hidden = true;
    this.emptyEl.hidden = false;
    this.clearBtn.hidden = true;
  }

  public hasItems(): boolean {
    return this.itemCount > 0;
  }
}
