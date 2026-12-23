import {
  APP_NAME,
  isConvertibleFileName,
  isImageFileName,
  isMarkdownFileName,
} from '../appConfig';
import { getUiStrings, resolveUiLocale, type UiStrings } from '../i18n/strings';
import type { DirectionMode } from '../markdown/bidi';
import { renderMarkdown, type HeadingItem } from '../markdown/renderer';
import {
  assetUrlForPath,
  cancelConversion,
  clearRecentFiles,
  getStartupContext,
  isTauriRuntime,
  onConvertDone,
  onConvertItem,
  onConvertProgress,
  onFileChanged,
  onWindowDragDrop,
  openDefaultAppsSettings,
  openExternalUrl,
  openMarkdownFile,
  pickConvertFilesDialog,
  pickConvertFolderDialog,
  pickMarkdownFileDialog,
  removeRecentFile,
  resolveAndOpenRelative,
  revealInExplorer,
  setFileDirection,
  setFileScroll,
  setWindowAppearance,
  setWindowTitle,
  showCurrentWindow,
  startConversion,
  updatePreferences,
  type FileErrorPayload,
  type OpenedDocument,
  type PersistedState,
} from './bridge';
import { ConvertPanel } from './convertPanel';
import { FindController, formatFindStatus } from './find';
import { ICONS } from './icons';
import { StudioController, type WorkspaceMode } from './studioController';

function normalizeKey(path: string): string {
  return path.replace(/\//g, '\\').toLowerCase();
}

function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export class VaraqApp {
  private root: HTMLElement;
  private strings: UiStrings;
  private persisted: PersistedState = {
    recentFiles: [],
    perFileDirection: {},
    perFileScroll: {},
    theme: 'auto',
    zoom: 1.0,
    sidebarOpen: true,
    sidebarWidth: 280,
    overwriteExisting: true,
  };
  private currentDoc: OpenedDocument | null = null;
  private lastRenderedDocPath: string | null = null;
  private currentHeadings: HeadingItem[] = [];
  private copiedHeadingIds = new Set<string>();
  private lastCopiedHeadingId: string | null = null;
  private activeOutlineId: string | null = null;
  private navHistory: string[] = [];
  private navIndex = -1;
  private scrollSaveTimer: number | null = null;
  private directionMode: DirectionMode = 'auto';
  private workspaceMode: WorkspaceMode = 'read';
  private convertOpen = false;
  private homeOpen = false;
  private conversionActive = false;
  private autoOpenSingleConvert = false;
  private pendingAutoOpenTarget: string | null = null;
  private vibrancyMode: 'mica' | 'solid' = 'solid';
  private darkMedia =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  private findCtrl = new FindController();
  private findQuery = '';
  private toastTimer: number | null = null;
  private lastScrollTop = 0;
  private toolbarHidden = false;
  private scrollRafPending = false;

  // Modular sub-controllers
  private studio!: StudioController;
  private convertPanel!: ConvertPanel;

  // Cached shell elements
  private shellEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private homeBtn!: HTMLButtonElement;
  private convertToggleBtn!: HTMLButtonElement;
  private convertBadgeEl!: HTMLSpanElement;
  private navBackBtn!: HTMLButtonElement;
  private navForwardBtn!: HTMLButtonElement;
  private filenameEl!: HTMLElement;
  private docControlsEl!: HTMLElement;
  private modeReadBtn!: HTMLButtonElement;
  private modeSplitBtn!: HTMLButtonElement;
  private modeEditBtn!: HTMLButtonElement;
  private dirAutoBtn!: HTMLButtonElement;
  private dirLtrBtn!: HTMLButtonElement;
  private dirRtlBtn!: HTMLButtonElement;
  private outlineToggleBtn!: HTMLButtonElement;
  private themeBtn!: HTMLButtonElement;
  private zoomValueBtn!: HTMLButtonElement;

  private workspaceEl!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private sidebarResizerEl!: HTMLElement;
  private splitResizerEl!: HTMLElement;
  private outlineResetBtn!: HTMLButtonElement;
  private outlineListEl!: HTMLUListElement;
  private outlineEmptyEl!: HTMLElement;
  private scrollerEl!: HTMLElement;
  private articleEl!: HTMLElement;
  private emptyStateEl!: HTMLElement;

  private findBarEl!: HTMLElement;
  private findInputEl!: HTMLInputElement;
  private findCountEl!: HTMLElement;
  private dropOverlayEl!: HTMLElement;
  private toastEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.strings = getUiStrings(resolveUiLocale(navigator.language));
  }

  public async init(): Promise<void> {
    let initialFile: string | null = null;

    if (isTauriRuntime()) {
      try {
        const ctx = await getStartupContext();
        this.strings = getUiStrings(resolveUiLocale(ctx.systemLocale));
        this.persisted = ctx.persisted;
        this.vibrancyMode = ctx.vibrancyMode;
        initialFile = ctx.initialFile;
      } catch {
        // Fallback safely to browser defaults
      }
    }

    document.documentElement.lang = this.strings.locale;
    document.documentElement.dir = this.strings.chromeDir;
    document.documentElement.dataset.vibrancy = this.vibrancyMode;

    this.buildDom();
    this.applySidebarWidth(this.persisted.sidebarWidth ?? 280, false);
    this.applyZoom(this.persisted.zoom, false);
    await this.applyTheme(this.persisted.theme, false);
    this.bindEvents();

    if (initialFile) {
      if (isConvertibleFileName(initialFile)) {
        this.openConvertView([initialFile], { forceOverwrite: true, autoOpenSingle: true });
      } else {
        await this.loadFileFromPath(initialFile);
      }
    } else {
      this.renderEmptyState();
    }

    await showCurrentWindow();
  }

  private syncShellViewState(): void {
    if (this.convertOpen) {
      this.shellEl.dataset.view = 'convert';
    } else if (this.homeOpen || !this.currentDoc) {
      this.shellEl.dataset.view = 'empty';
    } else if (this.workspaceMode === 'read') {
      this.shellEl.dataset.view = 'read';
    } else {
      this.shellEl.dataset.view = 'studio';
    }
    this.homeBtn.dataset.active = String(this.shellEl.dataset.view === 'empty');
  }

  private buildDom(): void {
    const s = this.strings;
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'app-shell';
    shell.dataset.view = 'empty';

    const hoverZone = document.createElement('div');
    hoverZone.className = 'toolbar-hover-zone';
    hoverZone.addEventListener('mouseenter', () => this.setToolbarHidden(false));

    // Toolbar
    const toolbar = document.createElement('header');
    toolbar.className = 'toolbar';
    toolbar.setAttribute('role', 'toolbar');

    const startGroup = document.createElement('div');
    startGroup.className = 'toolbar-start';

    this.homeBtn = document.createElement('button');
    this.homeBtn.type = 'button';
    this.homeBtn.className = 'pill-btn';
    this.homeBtn.dataset.action = 'home';
    this.homeBtn.dataset.active = 'true';
    this.homeBtn.title = s.homeTooltip;
    this.homeBtn.setAttribute('aria-label', s.homeBtn);
    this.homeBtn.innerHTML = ICONS.home + '<span class="toolbar-btn-label">' + s.homeBtn + '</span>';
    this.homeBtn.addEventListener('click', () => this.goHome());

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'pill-btn toolbar-doc-action';
    openBtn.title = s.openFile + ' (' + s.openFileShortcut + ')';
    openBtn.setAttribute('aria-label', s.openFile + ' (' + s.openFileShortcut + ')');
    openBtn.innerHTML = ICONS.folderOpen + '<span class="toolbar-btn-label">' + s.openFile + '</span>';
    openBtn.addEventListener('click', () => void this.handleOpenDialog());

    const newBtn = document.createElement('button');
    newBtn.type = 'button';
    newBtn.className = 'pill-btn toolbar-doc-action';
    newBtn.title = s.newNoteBtn + ' (Ctrl+N)';
    newBtn.setAttribute('aria-label', s.newNoteBtn);
    newBtn.innerHTML = ICONS.newDoc + '<span class="toolbar-btn-label">' + s.newNoteBtn + '</span>';
    newBtn.addEventListener('click', () => this.startNewDocument());

    this.convertToggleBtn = document.createElement('button');
    this.convertToggleBtn.type = 'button';
    this.convertToggleBtn.className = 'pill-btn toolbar-doc-action';
    this.convertToggleBtn.dataset.active = 'false';
    this.convertToggleBtn.title = s.convertBtn;
    this.convertToggleBtn.setAttribute('aria-label', s.convertBtn);
    this.convertToggleBtn.innerHTML = ICONS.convert + '<span class="toolbar-btn-label">' + s.convertBtn + '</span>';
    this.convertBadgeEl = document.createElement('span');
    this.convertBadgeEl.className = 'convert-live-badge';
    this.convertBadgeEl.hidden = true;
    this.convertToggleBtn.appendChild(this.convertBadgeEl);
    this.convertToggleBtn.addEventListener('click', () => {
      if (this.convertOpen) {
        this.closeConvertView();
      } else {
        this.openConvertView();
      }
    });

    const navBackBtn = document.createElement('button');
    navBackBtn.type = 'button';
    navBackBtn.className = 'icon-btn';
    navBackBtn.hidden = true;
    navBackBtn.disabled = true;
    navBackBtn.setAttribute('aria-label', s.navBack);
    navBackBtn.title = s.navBack;
    navBackBtn.innerHTML = ICONS.arrowLeft;
    navBackBtn.addEventListener('click', () => void this.navigateHistory(-1));

    const navForwardBtn = document.createElement('button');
    navForwardBtn.type = 'button';
    navForwardBtn.className = 'icon-btn';
    navForwardBtn.hidden = true;
    navForwardBtn.disabled = true;
    navForwardBtn.setAttribute('aria-label', s.navForward);
    navForwardBtn.title = s.navForward;
    navForwardBtn.innerHTML = ICONS.arrowRight;
    navForwardBtn.addEventListener('click', () => void this.navigateHistory(1));

    const filenameEl = document.createElement('span');
    filenameEl.className = 'toolbar-filename';
    filenameEl.textContent = APP_NAME;

    startGroup.append(this.homeBtn, openBtn, newBtn, this.convertToggleBtn, navBackBtn, navForwardBtn, filenameEl);

    const endGroup = document.createElement('div');
    endGroup.className = 'toolbar-end';

    // Document-only controls wrapper
    const docControls = document.createElement('div');
    docControls.className = 'toolbar-end';
    docControls.hidden = true;

    // Mode segmented control: Read | Split | Edit
    const modeSeg = document.createElement('div');
    modeSeg.className = 'segmented';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', s.modeGroupLabel);

    const mkModeBtn = (label: string, mode: WorkspaceMode): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'segmented-btn';
      btn.dataset.modeBtn = mode;
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(mode === 'read'));
      btn.addEventListener('click', () => this.setWorkspaceMode(mode));
      return btn;
    };

    this.modeReadBtn = mkModeBtn(s.modeRead, 'read');
    this.modeSplitBtn = mkModeBtn(s.modeSplit, 'split');
    this.modeEditBtn = mkModeBtn(s.modeEdit, 'edit');
    modeSeg.append(this.modeReadBtn, this.modeSplitBtn, this.modeEditBtn);

    // Direction segmented control
    const dirSeg = document.createElement('div');
    dirSeg.className = 'segmented';
    dirSeg.setAttribute('role', 'group');
    dirSeg.setAttribute('aria-label', s.directionGroupLabel);

    const mkSegBtn = (label: string, mode: DirectionMode): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'segmented-btn';
      btn.textContent = label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => void this.setDirectionMode(mode));
      return btn;
    };

    this.dirAutoBtn = mkSegBtn(s.directionAuto, 'auto');
    this.dirLtrBtn = mkSegBtn(s.directionLtr, 'ltr');
    this.dirRtlBtn = mkSegBtn(s.directionRtl, 'rtl');
    dirSeg.append(this.dirAutoBtn, this.dirLtrBtn, this.dirRtlBtn);

    // Outline toggle
    this.outlineToggleBtn = document.createElement('button');
    this.outlineToggleBtn.type = 'button';
    this.outlineToggleBtn.className = 'icon-btn';
    this.outlineToggleBtn.setAttribute('aria-label', s.outline);
    this.outlineToggleBtn.setAttribute('aria-pressed', String(this.persisted.sidebarOpen));
    this.outlineToggleBtn.innerHTML = ICONS.sidebar;
    this.outlineToggleBtn.addEventListener('click', () => void this.toggleSidebar());

    // Find toggle
    const findBtn = document.createElement('button');
    findBtn.type = 'button';
    findBtn.className = 'icon-btn';
    findBtn.setAttribute('aria-label', s.findPlaceholder);
    findBtn.innerHTML = ICONS.search;
    findBtn.addEventListener('click', () => this.openFindBar());

    // Zoom controls
    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'zoom-group';

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'icon-btn';
    zoomOutBtn.setAttribute('aria-label', s.zoomOut);
    zoomOutBtn.innerHTML = ICONS.minus;
    zoomOutBtn.addEventListener('click', () => this.stepZoom(-0.1));

    this.zoomValueBtn = document.createElement('button');
    this.zoomValueBtn.type = 'button';
    this.zoomValueBtn.className = 'zoom-value-btn';
    this.zoomValueBtn.setAttribute('aria-label', s.zoomReset);
    this.zoomValueBtn.addEventListener('click', () => this.applyZoom(1.0, true));

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'icon-btn';
    zoomInBtn.setAttribute('aria-label', s.zoomIn);
    zoomInBtn.innerHTML = ICONS.plus;
    zoomInBtn.addEventListener('click', () => this.stepZoom(0.1));

    zoomGroup.append(zoomOutBtn, this.zoomValueBtn, zoomInBtn);

    const saveCopyBtn = document.createElement('button');
    saveCopyBtn.type = 'button';
    saveCopyBtn.className = 'pill-btn';
    saveCopyBtn.dataset.action = 'save-copy';
    saveCopyBtn.title = s.saveCopyTooltip;
    saveCopyBtn.setAttribute('aria-label', s.saveCopyBtn);
    saveCopyBtn.innerHTML = ICONS.save + '<span class="toolbar-btn-label">' + s.saveCopyBtn + '</span>';
    saveCopyBtn.addEventListener('click', () => void this.studio.save(true));

    docControls.append(modeSeg, dirSeg, saveCopyBtn, this.outlineToggleBtn, findBtn, zoomGroup);

    // Theme toggle
    this.themeBtn = document.createElement('button');
    this.themeBtn.type = 'button';
    this.themeBtn.className = 'icon-btn';
    this.themeBtn.setAttribute('aria-label', s.themeButtonTitle);
    this.themeBtn.addEventListener('click', () => void this.cycleTheme());

    endGroup.append(docControls, this.themeBtn);
    toolbar.append(startGroup, endGroup);

    // Studio Controller
    this.studio = new StudioController(s, {
      getCurrentDoc: () => this.currentDoc,
      getDirectionMode: () => this.directionMode,
      onContentEdited: (nextContent) => {
        if (!this.currentDoc) return;
        this.currentDoc = { ...this.currentDoc, content: nextContent };
        const prevScroll = this.scrollerEl.scrollTop;
        this.renderDocument(true, false, true);
        this.scrollerEl.scrollTop = prevScroll;
      },
      onDocumentSaved: (savedDoc) => {
        this.currentDoc = savedDoc;
        this.recordRecentInMemory(savedDoc);
        this.updateTitleAndHeader();
      },
      onTemplateApplied: (content) => {
        this.openScratchDocument(content);
      },
      onDirtyChanged: () => {
        this.updateTitleAndHeader();
      },
      onToast: (msg, tone) => this.showToast(msg, tone),
    });

    // Convert Panel
    this.convertPanel = new ConvertPanel(s, this.persisted.overwriteExisting ?? true, {
      onPickFiles: async () => {
        if (!isTauriRuntime()) return;
        const picked = await pickConvertFilesDialog();
        if (picked.length > 0) this.runBatchConvert(picked);
      },
      onPickFolder: async () => {
        if (!isTauriRuntime()) return;
        const folder = await pickConvertFolderDialog();
        if (folder) this.runBatchConvert([folder]);
      },
      onCancel: () => {
        if (isTauriRuntime()) void cancelConversion();
      },
      onToggleOverwrite: (overwrite) => {
        this.persisted.overwriteExisting = overwrite;
        if (isTauriRuntime()) void updatePreferences({ overwriteExisting: overwrite });
      },
      onOpenConverted: (mdPath) => {
        this.closeConvertView();
        void this.loadFileFromPath(mdPath);
      },
      onRevealPath: (p) => {
        if (isTauriRuntime()) void revealInExplorer(p);
      },
      onClose: () => this.closeConvertView(),
    });

    // Workspace (Left Outline + Studio Editor + Split Resizer + Live Preview)
    const workspace = document.createElement('main');
    workspace.className = 'reader-workspace';
    workspace.dir = 'ltr';
    workspace.dataset.mode = 'read';
    workspace.hidden = true;

    const sidebar = document.createElement('aside');
    sidebar.className = 'outline-sidebar';
    sidebar.setAttribute('aria-label', s.outline);
    sidebar.dataset.collapsed = String(!this.persisted.sidebarOpen);

    const outlineHeader = document.createElement('div');
    outlineHeader.className = 'outline-header';
    outlineHeader.dir = s.chromeDir;

    const outlineTitle = document.createElement('span');
    outlineTitle.textContent = s.outline;

    this.outlineResetBtn = document.createElement('button');
    this.outlineResetBtn.type = 'button';
    this.outlineResetBtn.className = 'outline-reset-btn';
    this.outlineResetBtn.textContent = s.clearRecent;
    this.outlineResetBtn.hidden = true;
    this.outlineResetBtn.addEventListener('click', () => this.resetOutlineCopyState());

    outlineHeader.append(outlineTitle, this.outlineResetBtn);

    const outlineEmpty = document.createElement('div');
    outlineEmpty.className = 'outline-empty';
    outlineEmpty.dir = s.chromeDir;
    outlineEmpty.textContent = s.noHeadings;

    const outlineList = document.createElement('ul');
    outlineList.className = 'outline-list';

    sidebar.append(outlineHeader, outlineEmpty, outlineList);

    const splitResizer = document.createElement('div');
    splitResizer.className = 'split-resizer';
    splitResizer.setAttribute('role', 'separator');
    splitResizer.setAttribute('aria-orientation', 'vertical');
    splitResizer.hidden = true;

    const scroller = document.createElement('div');
    scroller.className = 'doc-scroller';
    scroller.tabIndex = 0;

    const article = document.createElement('article');
    article.className = 'markdown-body';
    scroller.appendChild(article);

    const sidebarResizer = document.createElement('div');
    sidebarResizer.className = 'sidebar-resizer';
    sidebarResizer.setAttribute('role', 'separator');
    sidebarResizer.setAttribute('aria-orientation', 'vertical');
    sidebarResizer.setAttribute('aria-label', s.resizeSidebar);
    sidebarResizer.title = s.resizeSidebar;

    workspace.append(
      sidebar,
      sidebarResizer,
      this.studio.editorPane,
      splitResizer,
      scroller,
    );

    // Empty State
    const emptyState = document.createElement('main');
    emptyState.className = 'empty-state';

    // Find Bar
    const findBar = document.createElement('div');
    findBar.className = 'find-bar';
    findBar.hidden = true;
    findBar.setAttribute('role', 'search');

    const findInput = document.createElement('input');
    findInput.type = 'search';
    findInput.className = 'find-input';
    findInput.placeholder = s.findPlaceholder;
    findInput.setAttribute('aria-label', s.findPlaceholder);

    const findCount = document.createElement('span');
    findCount.className = 'find-count';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'icon-btn';
    prevBtn.setAttribute('aria-label', s.findPrevious);
    prevBtn.innerHTML = ICONS.chevronUp;
    prevBtn.addEventListener('click', () => this.stepFind(-1));

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'icon-btn';
    nextBtn.setAttribute('aria-label', s.findNext);
    nextBtn.innerHTML = ICONS.chevronDown;
    nextBtn.addEventListener('click', () => this.stepFind(1));

    const closeFindBtn = document.createElement('button');
    closeFindBtn.type = 'button';
    closeFindBtn.className = 'icon-btn';
    closeFindBtn.setAttribute('aria-label', s.findClose);
    closeFindBtn.innerHTML = ICONS.close;
    closeFindBtn.addEventListener('click', () => this.closeFindBar());

    findBar.append(findInput, findCount, prevBtn, nextBtn, closeFindBtn);

    // Drag & Drop Overlay
    const dropOverlay = document.createElement('div');
    dropOverlay.className = 'drop-overlay';
    dropOverlay.dataset.active = 'false';
    dropOverlay.innerHTML =
      '<div class="drop-overlay-card">' +
      '<p class="drop-overlay-title">' +
      s.dropOverlayTitle +
      '</p>' +
      '<p class="drop-overlay-sub">' +
      s.dropOverlaySubtitle +
      '</p>' +
      '</div>';

    // Toast
    const toast = document.createElement('div');
    toast.className = 'toast-banner';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    shell.append(
      hoverZone,
      toolbar,
      this.studio.toolbar.el,
      emptyState,
      this.convertPanel.el,
      workspace,
      findBar,
      dropOverlay,
      toast,
    );
    this.root.appendChild(shell);

    this.shellEl = shell;
    this.toolbarEl = toolbar;
    this.navBackBtn = navBackBtn;
    this.navForwardBtn = navForwardBtn;
    this.filenameEl = filenameEl;
    this.docControlsEl = docControls;
    this.workspaceEl = workspace;
    this.sidebarEl = sidebar;
    this.sidebarResizerEl = sidebarResizer;
    this.splitResizerEl = splitResizer;
    this.outlineListEl = outlineList;
    this.outlineEmptyEl = outlineEmpty;
    this.scrollerEl = scroller;
    this.articleEl = article;
    this.emptyStateEl = emptyState;
    this.findBarEl = findBar;
    this.findInputEl = findInput;
    this.findCountEl = findCount;
    this.dropOverlayEl = dropOverlay;
    this.toastEl = toast;
  }

  private bindEvents(): void {
    this.darkMedia?.addEventListener('change', () => {
      if (this.persisted.theme === 'auto') {
        void this.applyTheme('auto', false);
      }
    });

    window.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && key === 'o') {
        e.preventDefault();
        void this.handleOpenDialog();
        return;
      }
      if (ctrl && key === 'n') {
        e.preventDefault();
        this.startNewDocument();
        return;
      }
      if (ctrl && key === 's' && this.currentDoc && !this.convertOpen && !this.homeOpen) {
        e.preventDefault();
        void this.studio.save(e.shiftKey || this.workspaceMode === 'read');
        return;
      }
      if (ctrl && key === 'e' && this.currentDoc && !this.convertOpen) {
        e.preventDefault();
        const order: WorkspaceMode[] = ['read', 'split', 'edit'];
        const next = order[(order.indexOf(this.workspaceMode) + 1) % order.length];
        this.setWorkspaceMode(next);
        return;
      }
      if (ctrl && key === 'f' && this.currentDoc && !this.convertOpen) {
        e.preventDefault();
        this.openFindBar();
        return;
      }
      if (e.key === 'Escape' && !this.findBarEl.hidden) {
        e.preventDefault();
        this.closeFindBar();
        return;
      }
      if (ctrl && (e.key === '=' || e.key === '+') && this.currentDoc) {
        e.preventDefault();
        this.stepZoom(0.1);
        return;
      }
      if (ctrl && e.key === '-' && this.currentDoc) {
        e.preventDefault();
        this.stepZoom(-0.1);
        return;
      }
      if (ctrl && e.key === '0' && this.currentDoc) {
        e.preventDefault();
        this.applyZoom(1.0, true);
        return;
      }
      if (ctrl && e.key === '\\' && this.currentDoc) {
        e.preventDefault();
        void this.toggleSidebar();
        return;
      }
      if (ctrl && key === 'p' && this.currentDoc && !this.convertOpen) {
        e.preventDefault();
        window.print();
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft' && this.currentDoc) {
        e.preventDefault();
        void this.navigateHistory(-1);
        return;
      }
      if (e.altKey && e.key === 'ArrowRight' && this.currentDoc) {
        e.preventDefault();
        void this.navigateHistory(1);
      }
    });

    window.addEventListener('beforeunload', (e) => {
      this.flushScrollSave();
      if (this.studio.isDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Resizable Outline sidebar drag handle
    let resizingSidebar = false;
    this.sidebarResizerEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.persisted.sidebarOpen) return;
      e.preventDefault();
      resizingSidebar = true;
      this.sidebarEl.dataset.resizing = 'true';
      this.sidebarResizerEl.dataset.active = 'true';
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
    });

    // Resizable Split editor/preview divider
    let resizingSplit = false;
    this.splitResizerEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || this.workspaceMode !== 'split') return;
      e.preventDefault();
      resizingSplit = true;
      this.splitResizerEl.dataset.active = 'true';
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
    });
    this.splitResizerEl.addEventListener('dblclick', () => {
      this.studio.editorPane.style.setProperty('--editor-basis', '50%');
    });

    window.addEventListener('mousemove', (e) => {
      if (resizingSidebar) {
        this.applySidebarWidth(e.clientX, false);
        return;
      }
      if (resizingSplit) {
        const wsRect = this.workspaceEl.getBoundingClientRect();
        const sideW = this.persisted.sidebarOpen ? this.sidebarEl.getBoundingClientRect().width : 0;
        const avail = Math.max(300, wsRect.width - sideW);
        const rel = e.clientX - wsRect.left - sideW;
        const pct = Math.max(25, Math.min(75, Math.round((rel / avail) * 100)));
        this.studio.editorPane.style.setProperty('--editor-basis', String(pct) + '%');
      }
    });

    window.addEventListener('mouseup', () => {
      if (resizingSidebar) {
        resizingSidebar = false;
        delete this.sidebarEl.dataset.resizing;
        delete this.sidebarResizerEl.dataset.active;
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        this.applySidebarWidth(this.persisted.sidebarWidth ?? 280, true);
      }
      if (resizingSplit) {
        resizingSplit = false;
        delete this.splitResizerEl.dataset.active;
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      }
    });

    this.sidebarResizerEl.addEventListener('dblclick', () => {
      this.applySidebarWidth(280, true);
    });

    // Find input handling
    this.findInputEl.addEventListener('input', () => {
      this.findQuery = this.findInputEl.value;
      this.runFind();
    });
    this.findInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.stepFind(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFindBar();
      }
    });

    // Auto-hide toolbar while reading down in Read mode
    this.scrollerEl.addEventListener('scroll', () => {
      const top = this.scrollerEl.scrollTop;
      const delta = top - this.lastScrollTop;
      if (
        this.workspaceMode === 'read' &&
        delta > 12 &&
        top > 72 &&
        this.findBarEl.hidden &&
        !this.toolbarEl.contains(document.activeElement)
      ) {
        this.setToolbarHidden(true);
      } else if (delta < -10 || top <= 36) {
        this.setToolbarHidden(false);
      }
      this.lastScrollTop = top;
      this.scheduleScrollSave();

      if (!this.scrollRafPending) {
        this.scrollRafPending = true;
        requestAnimationFrame(() => {
          this.scrollRafPending = false;
          this.updateActiveOutlineHeading();
        });
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (e.clientY <= 58 && this.toolbarHidden) {
        this.setToolbarHidden(false);
      }
    });

    this.toolbarEl.addEventListener('focusin', () => {
      this.setToolbarHidden(false);
    });

    // Interactive checkboxes in Split/Edit preview
    this.articleEl.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement | null;
      if (!input || input.type !== 'checkbox' || input.dataset.interactive !== 'true') return;
      const idx = Number.parseInt(input.dataset.checkboxIndex || '-1', 10);
      if (idx >= 0) {
        this.studio.togglePreviewCheckbox(idx, input.checked);
      }
    });

    // Delegated clicks inside rendered markdown
    this.articleEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const copyBtn = target.closest<HTMLButtonElement>('[data-copy-code="true"]');
      if (copyBtn) {
        const wrapper = copyBtn.closest('.code-block-wrapper');
        const codeText = wrapper?.querySelector('pre code')?.textContent ?? '';
        void this.copyCodeToClipboard(copyBtn, codeText);
        return;
      }

      const anchor = target.closest<HTMLAnchorElement>('a');
      if (!anchor) return;

      const kind = anchor.getAttribute('data-link-kind');
      if (kind === 'blocked') {
        e.preventDefault();
        return;
      }

      if (
        kind === 'anchor' ||
        anchor.classList.contains('heading-anchor') ||
        anchor.classList.contains('footnote-backref') ||
        anchor.closest('.footnote-ref')
      ) {
        const href = anchor.getAttribute('href') || '';
        const hashId =
          anchor.getAttribute('data-anchor-id') || (href.startsWith('#') ? href.slice(1) : '');
        if (hashId) {
          e.preventDefault();
          this.scrollToElementId(safeDecodeUri(hashId));
        }
        return;
      }

      if (kind === 'markdown') {
        e.preventDefault();
        const rel = anchor.getAttribute('data-md-target');
        const hash = anchor.getAttribute('data-md-hash') || '';
        if (rel && this.currentDoc && this.currentDoc.path) {
          void this.openRelativeMarkdown(rel, hash);
        }
        return;
      }

      if (kind === 'external') {
        e.preventDefault();
        const url = anchor.getAttribute('href');
        if (url && isTauriRuntime()) {
          void openExternalUrl(url).catch(() =>
            this.showToast(this.strings.readFileError, 'error'),
          );
        }
      }
    });

    this.articleEl.addEventListener(
      'error',
      (e) => {
        const img = e.target as HTMLElement | null;
        if (!img || img.tagName !== 'IMG') return;
        this.replaceBrokenImage(img as HTMLImageElement);
      },
      true,
    );

    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    if (isTauriRuntime()) {
      void onWindowDragDrop((payload) => {
        if (payload.type === 'enter' || payload.type === 'over') {
          this.dropOverlayEl.dataset.active = 'true';
        } else if (payload.type === 'leave') {
          this.dropOverlayEl.dataset.active = 'false';
        } else if (payload.type === 'drop') {
          this.dropOverlayEl.dataset.active = 'false';
          this.handleDroppedPaths(payload.paths);
        }
      });

      void onFileChanged((doc) => {
        if (!this.currentDoc || !this.currentDoc.path) return;
        if (normalizeKey(doc.path) !== normalizeKey(this.currentDoc.path)) return;
        if (this.studio.isDirty()) return;
        const prevScroll = this.scrollerEl.scrollTop;
        this.currentDoc = doc;
        this.renderDocument(true);
        this.scrollerEl.scrollTop = prevScroll;
        if (!this.findBarEl.hidden && this.findQuery) {
          this.runFind();
        }
      });

      void onConvertProgress((evt) => {
        this.conversionActive = true;
        this.convertPanel.onProgress(evt);
        this.setConvertLiveBadge(evt.current, evt.total);
      });
      void onConvertItem((evt) => {
        this.convertPanel.onItem(evt);
        if (this.autoOpenSingleConvert && evt.canEdit && evt.target) {
          this.pendingAutoOpenTarget = evt.target;
        }
      });
      void onConvertDone((evt) => {
        this.conversionActive = false;
        this.setConvertLiveBadge(0, 0);
        const autoTarget = this.autoOpenSingleConvert ? this.pendingAutoOpenTarget : null;
        this.autoOpenSingleConvert = false;
        this.pendingAutoOpenTarget = null;
        this.convertPanel.onDone(evt);
        const msg = evt.cancelled
          ? this.strings.convertCancelledNotice
          : this.strings.convertDoneNotice(evt.ok, evt.exists, evt.skip, evt.err);
        this.showToast(msg, evt.err > 0 ? 'error' : 'info');
        const totalRun = evt.total ?? (evt.ok + evt.exists + evt.skip + evt.err);
        if (autoTarget && !evt.cancelled && totalRun === 1 && evt.ok + evt.exists === 1) {
          this.closeConvertView();
          void this.loadFileFromPath(autoTarget);
        }
      });
    }
  }

  private handleDroppedPaths(paths: string[]): void {
    if (!paths || paths.length === 0) return;

    // Single Markdown file opens directly even if a conversion batch runs in background
    if (paths.length === 1 && isMarkdownFileName(paths[0])) {
      this.closeConvertView();
      void this.loadFileFromPath(paths[0]);
      return;
    }

    // Single image dropped in Split/Edit inserts Markdown image syntax
    if (
      paths.length === 1 &&
      isImageFileName(paths[0]) &&
      this.currentDoc &&
      this.workspaceMode !== 'read' &&
      !this.convertOpen
    ) {
      void this.studio.insertImageFromPath(paths[0]);
      return;
    }

    // Filter convertible PDFs/EPUBs and folders (strip .md files from mixed drops cleanly)
    const convertibleTargets = paths.filter((p) => !isMarkdownFileName(p));
    const isSingleConvertibleFile =
      convertibleTargets.length === 1 &&
      paths.length === 1 &&
      isConvertibleFileName(convertibleTargets[0]);
    const hasConvertibleOrDir =
      isSingleConvertibleFile ||
      convertibleTargets.some(
        (p) => isConvertibleFileName(p) || !/\.[a-z0-9]{1,6}$/i.test(p),
      );
    if (hasConvertibleOrDir) {
      // Auto-open ONLY when idle AND exactly 1 PDF/EPUB file was dropped
      const shouldAutoOpen = isSingleConvertibleFile && !this.conversionActive;
      this.openConvertView(convertibleTargets, {
        forceOverwrite: true,
        autoOpenSingle: shouldAutoOpen,
      });
      return;
    }

    this.showToast(this.strings.unsupportedFileError, 'error');
  }

  private confirmDiscardIfDirty(): boolean {
    if (!this.studio.isDirty()) return true;
    return window.confirm(this.strings.unsavedPrompt);
  }

  private async handleOpenDialog(): Promise<void> {
    if (!isTauriRuntime()) return;
    const selected = await pickMarkdownFileDialog();
    if (!selected) return;
    if (isConvertibleFileName(selected)) {
      this.openConvertView([selected], { forceOverwrite: true, autoOpenSingle: true });
      return;
    }
    this.closeConvertView();
    await this.loadFileFromPath(selected);
  }

  private startNewDocument(): void {
    if (!this.confirmDiscardIfDirty()) return;
    this.closeConvertView();
    this.studio.openTemplatesModal();
  }

  private openScratchDocument(content: string): void {
    this.closeConvertView();
    this.studio.setDirty(false);
    this.currentDoc = {
      path: '',
      fileName: this.strings.untitledName,
      dirPath: '',
      content,
    };
    this.directionMode = 'auto';
    this.setWorkspaceMode('split');
    this.renderDocument(false, true);
  }

  public goHome(): void {
    this.flushScrollSave();
    this.convertOpen = false;
    this.homeOpen = true;
    this.renderEmptyState(true);
  }

  public resumeCurrentDocument(): void {
    if (!this.currentDoc) return;
    this.homeOpen = false;
    this.convertOpen = false;
    this.convertToggleBtn.dataset.active = 'false';
    this.convertPanel.el.hidden = true;
    this.emptyStateEl.hidden = true;
    this.workspaceEl.hidden = false;
    this.docControlsEl.hidden = false;
    this.splitResizerEl.hidden = this.workspaceMode !== 'split';
    this.studio.setVisible(this.workspaceMode);
    this.updateTitleAndHeader();
    this.syncShellViewState();
  }

  public openConvertView(
    initialPaths?: string[],
    opts?: { forceOverwrite?: boolean; autoOpenSingle?: boolean },
  ): void {
    this.convertOpen = true;
    this.homeOpen = false;
    this.convertToggleBtn.dataset.active = 'true';
    this.convertPanel.el.hidden = false;
    this.emptyStateEl.hidden = true;
    this.workspaceEl.hidden = true;
    this.studio.toolbar.el.hidden = true;
    this.docControlsEl.hidden = true;
    this.setToolbarHidden(false);
    this.closeFindBar();
    this.syncShellViewState();

    if (initialPaths && initialPaths.length > 0) {
      this.runBatchConvert(initialPaths, opts);
    }
  }

  public closeConvertView(): void {
    if (!this.convertOpen) return;
    this.convertOpen = false;
    this.convertToggleBtn.dataset.active = 'false';
    this.convertPanel.el.hidden = true;
    if (this.currentDoc && !this.homeOpen) {
      this.resumeCurrentDocument();
    } else {
      this.renderEmptyState(Boolean(this.currentDoc));
    }
  }

  private setConvertLiveBadge(current: number, total: number): void {
    if (!this.convertBadgeEl) return;
    if (total > 0 && current <= total) {
      this.convertBadgeEl.textContent = String(current) + '/' + String(total);
      this.convertBadgeEl.hidden = false;
    } else {
      this.convertBadgeEl.textContent = '';
      this.convertBadgeEl.hidden = true;
    }
  }

  private runBatchConvert(
    paths: string[],
    opts?: { forceOverwrite?: boolean; autoOpenSingle?: boolean },
  ): void {
    if (!isTauriRuntime() || paths.length === 0) return;
    const alreadyBusy = this.conversionActive;
    if (alreadyBusy) {
      // Appending to an active job turns it into a multi-file batch -> never auto-open
      this.autoOpenSingleConvert = false;
      this.pendingAutoOpenTarget = null;
    } else {
      this.autoOpenSingleConvert = Boolean(opts?.autoOpenSingle);
      this.pendingAutoOpenTarget = null;
    }
    if (opts?.forceOverwrite) {
      this.convertPanel.setOverwrite(true);
    }
    const overwrite = opts?.forceOverwrite ? true : this.convertPanel.getOverwrite();
    if (!alreadyBusy) {
      this.convertPanel.setBusy(true);
    }
    void startConversion(paths, overwrite)
      .then((res) => {
        if (res.wasAlreadyRunning) {
          this.conversionActive = true;
          this.autoOpenSingleConvert = false;
          this.pendingAutoOpenTarget = null;
          if (res.added > 0) {
            this.showToast(this.strings.convertQueuedAdded(res.added, res.totalInRun), 'info');
          } else if (res.duplicates > 0) {
            this.showToast(this.strings.convertAlreadyQueued, 'info');
          } else {
            this.showToast(this.strings.convertNoFilesFound, 'error');
          }
          return;
        }
        if (res.added === 0) {
          this.conversionActive = false;
          this.autoOpenSingleConvert = false;
          this.convertPanel.setBusy(false);
          this.setConvertLiveBadge(0, 0);
          this.showToast(this.strings.convertNoFilesFound, 'error');
          return;
        }
        this.conversionActive = true;
        if (res.totalInRun > 1 || res.ignored > 0) {
          this.autoOpenSingleConvert = false;
        }
      })
      .catch((err) => {
        if (!this.conversionActive) {
          this.autoOpenSingleConvert = false;
          this.pendingAutoOpenTarget = null;
          this.convertPanel.setBusy(false);
          this.setConvertLiveBadge(0, 0);
        }
        this.showToast(String(err), 'error');
      });
  }

  public setWorkspaceMode(mode: WorkspaceMode): void {
    this.workspaceMode = mode;
    this.workspaceEl.dataset.mode = mode;
    this.modeReadBtn.setAttribute('aria-pressed', String(mode === 'read'));
    this.modeSplitBtn.setAttribute('aria-pressed', String(mode === 'split'));
    this.modeEditBtn.setAttribute('aria-pressed', String(mode === 'edit'));
    this.splitResizerEl.hidden = mode !== 'split';
    this.studio.setVisible(mode);
    this.syncShellViewState();

    if (mode !== 'read') {
      this.setToolbarHidden(false);
      if (this.currentDoc) {
        this.studio.setContent(
          this.currentDoc.content,
          this.directionMode === 'auto' ? 'auto' : this.directionMode,
        );
      }
      this.studio.textarea.focus();
    }
    this.syncInteractiveCheckboxes();
  }

  private syncInteractiveCheckboxes(): void {
    const interactive = this.workspaceMode !== 'read';
    const boxes = Array.from(
      this.articleEl.querySelectorAll<HTMLInputElement>('.task-list-item-checkbox'),
    );
    boxes.forEach((cb, index) => {
      cb.disabled = !interactive;
      cb.dataset.interactive = String(interactive);
      cb.dataset.checkboxIndex = String(index);
    });
  }

  private async loadFileFromPath(path: string, recordHistory = true): Promise<void> {
    if (!isMarkdownFileName(path)) {
      this.showToast(this.strings.unsupportedFileError, 'error');
      if (!this.currentDoc) this.renderEmptyState();
      return;
    }
    if (!this.confirmDiscardIfDirty()) return;

    this.flushScrollSave();

    try {
      const doc = await openMarkdownFile(path);
      this.studio.setDirty(false);
      this.recordRecentInMemory(doc);
      if (recordHistory) {
        this.recordNavHistory(doc.path);
      }
      this.renderOpenedDocument(doc);
    } catch (err) {
      const fe = err as FileErrorPayload | undefined;
      const msg =
        fe?.code === 'UNSUPPORTED_EXTENSION'
          ? this.strings.unsupportedFileError
          : this.strings.readFileError;
      this.showToast(msg, 'error');
      if (!this.currentDoc) {
        this.renderEmptyState();
      }
    }
  }

  private recordRecentInMemory(doc: OpenedDocument): void {
    if (!doc.path) return;
    this.persisted.recentFiles = [
      { path: doc.path, name: doc.fileName },
      ...this.persisted.recentFiles.filter(
        (r) => normalizeKey(r.path) !== normalizeKey(doc.path),
      ),
    ].slice(0, 10);
  }

  private recordNavHistory(path: string): void {
    if (!path) return;
    if (
      this.navIndex >= 0 &&
      normalizeKey(this.navHistory[this.navIndex]) === normalizeKey(path)
    ) {
      this.syncNavButtons();
      return;
    }
    this.navHistory = this.navHistory.slice(0, this.navIndex + 1);
    this.navHistory.push(path);
    this.navIndex = this.navHistory.length - 1;
    this.syncNavButtons();
  }

  private syncNavButtons(): void {
    const showNav = this.navHistory.length > 1;
    this.navBackBtn.hidden = !showNav;
    this.navForwardBtn.hidden = !showNav;
    this.navBackBtn.disabled = this.navIndex <= 0;
    this.navForwardBtn.disabled = this.navIndex >= this.navHistory.length - 1;
  }

  private async navigateHistory(delta: -1 | 1): Promise<void> {
    const nextIdx = this.navIndex + delta;
    if (nextIdx < 0 || nextIdx >= this.navHistory.length) return;
    if (!this.confirmDiscardIfDirty()) return;
    this.navIndex = nextIdx;
    this.syncNavButtons();
    await this.loadFileFromPath(this.navHistory[nextIdx], false);
  }

  private async openRelativeMarkdown(relativePath: string, hash: string): Promise<void> {
    if (!this.currentDoc || !this.currentDoc.path) return;
    if (!this.confirmDiscardIfDirty()) return;
    this.flushScrollSave();
    try {
      const doc = await resolveAndOpenRelative(this.currentDoc.path, relativePath);
      this.studio.setDirty(false);
      this.recordRecentInMemory(doc);
      this.recordNavHistory(doc.path);
      this.renderOpenedDocument(doc, { skipScrollRestore: Boolean(hash) });
      if (hash) {
        this.scrollToElementId(safeDecodeUri(hash));
      }
    } catch {
      this.showToast(this.strings.readFileError, 'error');
    }
  }

  private renderEmptyState(keepDoc = false): void {
    const s = this.strings;
    if (!keepDoc) this.currentDoc = null;
    this.homeOpen = true;
    this.convertOpen = false;
    this.convertToggleBtn.dataset.active = 'false';
    this.convertPanel.el.hidden = true;
    this.workspaceEl.hidden = true;
    this.studio.toolbar.el.hidden = true;
    this.emptyStateEl.hidden = false;
    this.docControlsEl.hidden = true;
    this.filenameEl.textContent = APP_NAME;
    this.setToolbarHidden(false);
    this.closeFindBar();
    this.syncShellViewState();
    void setWindowTitle(APP_NAME);

    this.emptyStateEl.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'empty-card';

    if (this.currentDoc) {
      const resumeBar = document.createElement('div');
      resumeBar.className = 'home-resume-bar';
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'home-resume-btn';
      resumeBtn.dataset.action = 'resume-doc';
      resumeBtn.textContent = s.resumeDocPrefix + this.currentDoc.fileName;
      resumeBtn.addEventListener('click', () => this.resumeCurrentDocument());
      resumeBar.appendChild(resumeBtn);
      card.appendChild(resumeBar);
    }

    const dropZone = document.createElement('div');
    dropZone.className = 'empty-drop-zone';

    const iconBox = document.createElement('div');
    iconBox.className = 'empty-icon';
    iconBox.innerHTML = ICONS.document;

    const pTitle = document.createElement('h1');
    pTitle.className = 'empty-title-primary';
    pTitle.textContent = s.emptyPrimary;

    const sTitle = document.createElement('p');
    sTitle.className = 'empty-title-secondary';
    sTitle.dir = s.locale === 'fa' ? 'ltr' : 'rtl';
    sTitle.textContent = s.emptySecondary;

    const hint = document.createElement('p');
    hint.className = 'empty-hint';
    hint.textContent = s.emptyHint;

    const actionsRow = document.createElement('div');
    actionsRow.className = 'empty-actions-row';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'primary-btn';
    openBtn.innerHTML =
      '<span>' + s.openFile + '</span><span class="kbd-hint">' + s.openFileShortcut + '</span>';
    openBtn.addEventListener('click', () => void this.handleOpenDialog());

    const newNoteBtn = document.createElement('button');
    newNoteBtn.type = 'button';
    newNoteBtn.className = 'pill-btn';
    newNoteBtn.innerHTML = ICONS.newDoc + '<span>' + s.newNoteBtn + '</span>';
    newNoteBtn.addEventListener('click', () => this.startNewDocument());

    const convBtn = document.createElement('button');
    convBtn.type = 'button';
    convBtn.className = 'pill-btn';
    convBtn.innerHTML = ICONS.convert + '<span>' + s.convertBtn + '</span>';
    convBtn.addEventListener('click', () => this.openConvertView());

    actionsRow.append(openBtn, newNoteBtn, convBtn);
    dropZone.append(iconBox, pTitle, sTitle, hint, actionsRow);
    card.appendChild(dropZone);

    if (this.persisted.recentFiles.length > 0) {
      const recentSec = document.createElement('section');
      recentSec.className = 'recent-section';

      const recentHead = document.createElement('div');
      recentHead.className = 'recent-header';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = s.recentFiles;

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'link-btn';
      clearBtn.textContent = s.clearRecent;
      clearBtn.addEventListener('click', async () => {
        if (isTauriRuntime()) {
          this.persisted = await clearRecentFiles();
        } else {
          this.persisted.recentFiles = [];
        }
        this.renderEmptyState();
      });

      recentHead.append(titleSpan, clearBtn);

      const list = document.createElement('ul');
      list.className = 'recent-list';

      for (const entry of this.persisted.recentFiles) {
        const li = document.createElement('li');
        li.className = 'recent-item';

        const openRecent = document.createElement('button');
        openRecent.type = 'button';
        openRecent.className = 'recent-open-btn';
        openRecent.addEventListener('click', () => void this.loadFileFromPath(entry.path));

        const nameEl = document.createElement('span');
        nameEl.className = 'recent-name';
        nameEl.textContent = entry.name;

        const pathEl = document.createElement('span');
        pathEl.className = 'recent-path';
        pathEl.textContent = entry.path;

        openRecent.append(nameEl, pathEl);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'recent-remove-btn';
        removeBtn.setAttribute('aria-label', s.removeRecent);
        removeBtn.innerHTML = ICONS.trash;
        removeBtn.addEventListener('click', async () => {
          if (isTauriRuntime()) {
            this.persisted = await removeRecentFile(entry.path);
          } else {
            this.persisted.recentFiles = this.persisted.recentFiles.filter(
              (r) => r.path !== entry.path,
            );
          }
          this.renderEmptyState();
        });

        li.append(openRecent, removeBtn);
        list.appendChild(li);
      }

      recentSec.append(recentHead, list);
      card.appendChild(recentSec);
    }

    const defaultRow = document.createElement('div');
    defaultRow.className = 'default-app-row';

    const defaultBtn = document.createElement('button');
    defaultBtn.type = 'button';
    defaultBtn.className = 'link-btn';
    defaultBtn.textContent = s.makeDefaultBtn;

    const defaultHint = document.createElement('span');
    defaultHint.className = 'default-app-hint';
    defaultHint.textContent = s.makeDefaultHint;
    defaultHint.hidden = true;

    defaultBtn.addEventListener('click', async () => {
      defaultHint.hidden = false;
      if (isTauriRuntime()) {
        await openDefaultAppsSettings().catch(() => {});
      }
    });

    defaultRow.append(defaultBtn, defaultHint);
    card.appendChild(defaultRow);

    this.emptyStateEl.appendChild(card);
  }

  public renderOpenedDocument(
    doc: OpenedDocument,
    opts?: { skipScrollRestore?: boolean },
  ): void {
    this.currentDoc = doc;
    const savedDir = doc.path ? this.persisted.perFileDirection[normalizeKey(doc.path)] : undefined;
    this.directionMode = savedDir === 'ltr' || savedDir === 'rtl' ? savedDir : 'auto';
    this.renderDocument(false, Boolean(opts?.skipScrollRestore));
  }

  private updateTitleAndHeader(): void {
    if (!this.currentDoc) return;
    const mark = this.studio.isDirty() ? ' •' : '';
    const display = this.currentDoc.fileName + mark;
    this.filenameEl.textContent = display;
    void setWindowTitle(display + ' — ' + APP_NAME);
  }

  private renderDocument(
    preserveScroll: boolean,
    skipScrollRestore = false,
    fromEditorInput = false,
  ): void {
    if (!this.currentDoc) return;

    const docKey = normalizeKey(this.currentDoc.path || '__scratch__');
    if (this.lastRenderedDocPath !== docKey) {
      this.copiedHeadingIds.clear();
      this.lastCopiedHeadingId = null;
      this.lastRenderedDocPath = docKey;
    }

    this.homeOpen = false;
    this.emptyStateEl.hidden = true;
    this.convertPanel.el.hidden = true;
    this.workspaceEl.hidden = false;
    this.docControlsEl.hidden = false;
    this.splitResizerEl.hidden = this.workspaceMode !== 'split';
    this.studio.setVisible(this.workspaceMode);
    this.syncShellViewState();

    const result = renderMarkdown(this.currentDoc.content, {
      directionOverride: this.directionMode,
      documentDir: this.currentDoc.dirPath,
      convertAssetUrl: assetUrlForPath,
      copyLabel: this.strings.copyCode,
      imageFailedLabel: this.strings.imageUnavailable,
    });

    this.currentHeadings = result.headings;

    this.workspaceEl.dir = 'ltr';
    this.scrollerEl.dir = result.effectiveDirection;
    this.articleEl.dir = result.effectiveDirection;
    this.articleEl.lang = result.effectiveDirection === 'rtl' ? 'fa' : 'en';
    this.articleEl.innerHTML = result.html;

    const editorDir = this.directionMode === 'auto' ? 'auto' : this.directionMode;
    if (!fromEditorInput) {
      this.studio.setContent(this.currentDoc.content, editorDir);
    } else {
      this.studio.setDirection(editorDir);
    }

    for (const broken of Array.from(
      this.articleEl.querySelectorAll('img[data-img-broken="true"]'),
    )) {
      this.replaceBrokenImage(broken as HTMLImageElement);
    }

    this.syncInteractiveCheckboxes();
    this.updateTitleAndHeader();
    this.syncDirectionButtons();
    this.renderOutline();

    if (!preserveScroll) {
      const savedScroll = skipScrollRestore
        ? 0
        : Math.max(0, this.persisted.perFileScroll?.[docKey] ?? 0);
      this.scrollerEl.scrollTop = savedScroll;
      this.lastScrollTop = savedScroll;
      this.activeOutlineId = null;
      this.setToolbarHidden(false);
    }
    this.updateActiveOutlineHeading();
  }

  private replaceBrokenImage(img: HTMLImageElement): void {
    if (img.dataset.replaced === 'true') return;
    img.dataset.replaced = 'true';

    const card = document.createElement('div');
    card.className = 'img-broken-card';
    card.setAttribute('role', 'img');
    const alt = img.getAttribute('alt')?.trim();
    const label = img.getAttribute('data-fallback-label') || this.strings.imageUnavailable;
    card.setAttribute('aria-label', alt ? alt + ' — ' + label : label);
    card.textContent = alt ? alt + ' — ' + label : label;
    img.replaceWith(card);
  }

  private resetOutlineCopyState(): void {
    this.copiedHeadingIds.clear();
    this.lastCopiedHeadingId = null;
    this.outlineResetBtn.hidden = true;
    for (const item of Array.from(
      this.outlineListEl.querySelectorAll<HTMLElement>('.outline-item'),
    )) {
      item.dataset.copied = 'false';
      item.dataset.lastCopied = 'false';
    }
  }

  private renderOutline(): void {
    this.outlineListEl.innerHTML = '';
    this.outlineResetBtn.hidden = this.copiedHeadingIds.size === 0;
    if (this.currentHeadings.length === 0) {
      this.outlineEmptyEl.hidden = false;
      return;
    }

    this.outlineEmptyEl.hidden = true;
    for (const h of this.currentHeadings) {
      const isCopied = this.copiedHeadingIds.has(h.id);
      const isLastCopied = this.lastCopiedHeadingId === h.id;
      const li = document.createElement('li');
      li.className = 'outline-item';
      li.dir = 'ltr';
      li.dataset.headingId = h.id;
      li.dataset.copied = String(isCopied);
      li.dataset.lastCopied = String(isLastCopied);
      li.dataset.active = 'false';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'outline-item-btn';
      btn.dataset.headingId = h.id;
      btn.dataset.level = String(h.level);
      btn.dir = h.dir;
      btn.textContent = h.text;
      btn.title = h.text;
      btn.addEventListener('click', () => {
        if (this.workspaceMode !== 'edit') {
          this.scrollToElementId(h.id);
        }
        if (this.workspaceMode !== 'read') {
          this.studio.jumpToSectionMarkdown(h.sectionMarkdown, h.text);
        }
        if (window.innerWidth <= 760 && this.persisted.sidebarOpen) {
          void this.toggleSidebar();
        }
      });

      const charCount = h.sectionMarkdown.length;
      const formattedCount = charCount.toLocaleString(
        this.strings.locale === 'fa' ? 'fa-IR' : 'en-US',
      );
      const countEl = document.createElement('span');
      countEl.className = 'outline-char-count';
      countEl.dataset.charCount = String(charCount);
      countEl.textContent = formattedCount;
      countEl.title =
        this.strings.locale === 'fa'
          ? formattedCount + ' کاراکتر'
          : formattedCount + ' characters';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'outline-copy-btn';
      copyBtn.setAttribute('aria-label', this.strings.copySection(h.text));
      copyBtn.innerHTML = ICONS.copy;
      copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        void this.copyOutlineSection(h, li, copyBtn);
      });

      li.append(btn, countEl, copyBtn);
      this.outlineListEl.appendChild(li);
    }
  }

  private updateActiveOutlineHeading(): void {
    if (this.currentHeadings.length === 0) return;
    const scrollerTop = this.scrollerEl.getBoundingClientRect().top;
    let activeId = this.currentHeadings[0].id;

    for (const h of this.currentHeadings) {
      const el = document.getElementById(h.id);
      if (!el) continue;
      const top = el.getBoundingClientRect().top - scrollerTop;
      if (top <= 96) {
        activeId = h.id;
      } else {
        break;
      }
    }

    if (activeId === this.activeOutlineId) return;
    this.activeOutlineId = activeId;

    let activeItem: HTMLElement | null = null;
    for (const item of Array.from(
      this.outlineListEl.querySelectorAll<HTMLElement>('.outline-item'),
    )) {
      const isMatch = item.dataset.headingId === activeId;
      item.dataset.active = String(isMatch);
      if (isMatch) activeItem = item;
    }

    if (activeItem && this.persisted.sidebarOpen) {
      const itemRect = activeItem.getBoundingClientRect();
      const sideRect = this.sidebarEl.getBoundingClientRect();
      if (sideRect.height > 0 && itemRect.height > 0) {
        const padTop = 64;
        const padBottom = 24;
        if (itemRect.top < sideRect.top + padTop) {
          this.sidebarEl.scrollTop -= sideRect.top + padTop - itemRect.top;
        } else if (itemRect.bottom > sideRect.bottom - padBottom) {
          this.sidebarEl.scrollTop += itemRect.bottom - (sideRect.bottom - padBottom);
        }
      }
    }
  }

  private applySidebarWidth(width: number, persist: boolean): void {
    const clamped = Math.round(Math.min(520, Math.max(220, width)));
    this.persisted.sidebarWidth = clamped;
    this.sidebarEl.style.setProperty('--sidebar-width', String(clamped) + 'px');
    if (persist && isTauriRuntime()) {
      void updatePreferences({ sidebarWidth: clamped });
    }
  }

  private scheduleScrollSave(): void {
    if (!this.currentDoc || !this.currentDoc.path) return;
    if (this.scrollSaveTimer !== null) {
      window.clearTimeout(this.scrollSaveTimer);
    }
    this.scrollSaveTimer = window.setTimeout(() => {
      this.scrollSaveTimer = null;
      this.flushScrollSave();
    }, 400);
  }

  private flushScrollSave(): void {
    if (this.scrollSaveTimer !== null) {
      window.clearTimeout(this.scrollSaveTimer);
      this.scrollSaveTimer = null;
    }
    if (!this.currentDoc || !this.currentDoc.path) return;
    const top = Math.round(this.scrollerEl.scrollTop);
    const key = normalizeKey(this.currentDoc.path);
    if (!this.persisted.perFileScroll) {
      this.persisted.perFileScroll = {};
    }
    if (top <= 4) {
      delete this.persisted.perFileScroll[key];
    } else {
      this.persisted.perFileScroll[key] = top;
    }
    if (isTauriRuntime()) {
      void setFileScroll(this.currentDoc.path, top);
    }
  }

  private scrollToElementId(id: string): void {
    const target = document.getElementById(id);
    if (!target || typeof target.scrollIntoView !== 'function') return;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  private syncDirectionButtons(): void {
    this.dirAutoBtn.setAttribute('aria-pressed', String(this.directionMode === 'auto'));
    this.dirLtrBtn.setAttribute('aria-pressed', String(this.directionMode === 'ltr'));
    this.dirRtlBtn.setAttribute('aria-pressed', String(this.directionMode === 'rtl'));
  }

  private async setDirectionMode(mode: DirectionMode): Promise<void> {
    this.directionMode = mode;
    this.syncDirectionButtons();
    if (this.currentDoc) {
      if (this.currentDoc.path) {
        const key = normalizeKey(this.currentDoc.path);
        if (mode === 'auto') {
          delete this.persisted.perFileDirection[key];
        } else {
          this.persisted.perFileDirection[key] = mode;
        }
        if (isTauriRuntime()) {
          this.persisted = await setFileDirection(this.currentDoc.path, mode);
        }
      }
      const prevScroll = this.scrollerEl.scrollTop;
      this.renderDocument(true);
      this.scrollerEl.scrollTop = prevScroll;
    }
  }

  private async toggleSidebar(): Promise<void> {
    this.persisted.sidebarOpen = !this.persisted.sidebarOpen;
    this.sidebarEl.dataset.collapsed = String(!this.persisted.sidebarOpen);
    this.outlineToggleBtn.setAttribute('aria-pressed', String(this.persisted.sidebarOpen));
    if (isTauriRuntime()) {
      await updatePreferences({ sidebarOpen: this.persisted.sidebarOpen });
    }
  }

  private async cycleTheme(): Promise<void> {
    const order: Array<'auto' | 'light' | 'dark'> = ['auto', 'light', 'dark'];
    const idx = order.indexOf(this.persisted.theme);
    const next = order[(idx + 1) % order.length];
    await this.applyTheme(next, true);
  }

  private async applyTheme(mode: 'auto' | 'light' | 'dark', persist: boolean): Promise<void> {
    this.persisted.theme = mode;
    const isDark = mode === 'dark' || (mode === 'auto' && Boolean(this.darkMedia?.matches));

    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';

    const s = this.strings;
    if (mode === 'auto') {
      this.themeBtn.innerHTML = ICONS.themeAuto;
      this.themeBtn.setAttribute('aria-label', s.themeButtonTitle + ': ' + s.themeAuto);
    } else if (mode === 'light') {
      this.themeBtn.innerHTML = ICONS.sun;
      this.themeBtn.setAttribute('aria-label', s.themeButtonTitle + ': ' + s.themeLight);
    } else {
      this.themeBtn.innerHTML = ICONS.moon;
      this.themeBtn.setAttribute('aria-label', s.themeButtonTitle + ': ' + s.themeDark);
    }

    if (isTauriRuntime()) {
      this.vibrancyMode = await setWindowAppearance(isDark);
      document.documentElement.dataset.vibrancy = this.vibrancyMode;
      if (persist) {
        await updatePreferences({ theme: mode });
      }
    }
  }

  private stepZoom(delta: number): void {
    const next = Math.round((this.persisted.zoom + delta) * 10) / 10;
    this.applyZoom(next, true);
  }

  private applyZoom(zoom: number, persist: boolean): void {
    const clamped = Math.min(2.5, Math.max(0.6, Math.round(zoom * 100) / 100));
    this.persisted.zoom = clamped;
    document.documentElement.style.setProperty('--zoom', String(clamped));
    this.zoomValueBtn.textContent = String(Math.round(clamped * 100)) + '%';
    if (persist && isTauriRuntime()) {
      void updatePreferences({ zoom: clamped });
    }
  }

  private setToolbarHidden(hidden: boolean): void {
    if (!this.currentDoc || this.workspaceMode !== 'read' || this.convertOpen) hidden = false;
    this.toolbarHidden = hidden;
    this.toolbarEl.dataset.hidden = 'false';
  }

  private openFindBar(): void {
    if (!this.currentDoc || this.convertOpen) return;
    this.setToolbarHidden(false);
    this.findBarEl.hidden = false;
    this.findInputEl.focus();
    this.findInputEl.select();
    if (this.findInputEl.value) {
      this.findQuery = this.findInputEl.value;
      this.runFind();
    }
  }

  private closeFindBar(): void {
    this.findBarEl.hidden = true;
    this.findCtrl.clear();
    this.findCountEl.textContent = '';
  }

  private runFind(): void {
    const res = this.findCtrl.search(this.articleEl, this.findQuery);
    this.findCountEl.textContent = formatFindStatus(this.strings, this.findQuery, res);
  }

  private stepFind(delta: 1 | -1): void {
    const res = this.findCtrl.step(delta);
    this.findCountEl.textContent = formatFindStatus(this.strings, this.findQuery, res);
  }

  private async writeClipboardText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  private async copyOutlineSection(
    heading: HeadingItem,
    li: HTMLLIElement,
    copyBtn: HTMLButtonElement,
  ): Promise<void> {
    const ok = await this.writeClipboardText(heading.sectionMarkdown);
    if (!ok) return;

    this.copiedHeadingIds.add(heading.id);
    this.lastCopiedHeadingId = heading.id;
    this.outlineResetBtn.hidden = false;

    for (const item of Array.from(
      this.outlineListEl.querySelectorAll<HTMLElement>('.outline-item'),
    )) {
      item.dataset.lastCopied = String(item.dataset.headingId === heading.id);
    }

    li.dataset.copied = 'true';
    li.dataset.lastCopied = 'true';
    copyBtn.innerHTML = ICONS.check;
    window.setTimeout(() => {
      if (copyBtn.isConnected) {
        copyBtn.innerHTML = ICONS.copy;
      }
    }, 1400);
  }

  private async copyCodeToClipboard(btn: HTMLButtonElement, code: string): Promise<void> {
    const ok = await this.writeClipboardText(code);
    if (!ok) return;
    btn.textContent = this.strings.copiedCode;
    btn.dataset.copied = 'true';
    window.setTimeout(() => {
      btn.textContent = this.strings.copyCode;
      delete btn.dataset.copied;
    }, 1500);
  }

  private showToast(message: string, tone: 'info' | 'error' = 'info'): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastEl.textContent = message;
    this.toastEl.dataset.tone = tone;
    this.toastEl.dataset.visible = 'true';
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.dataset.visible = 'false';
    }, 3600);
  }
}
