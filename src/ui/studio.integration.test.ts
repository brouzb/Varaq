// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { VaraqApp } from './app';

describe('Varaq Studio, Home Navigation, Save As & Convert UI Integration', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
  });

  it('supports Home navigation from an open doc, Save As in Read mode, Split/Edit modes, and MD Guide', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    app.renderOpenedDocument({
      path: 'D:\\docs\\sample.md',
      fileName: 'sample.md',
      dirPath: 'D:\\docs',
      content: '# First Heading\n\n- [ ] Task A\n\n## Second Heading\n\nBody text.',
    });

    const shell = root.querySelector<HTMLElement>('.app-shell')!;
    const workspace = root.querySelector<HTMLElement>('.reader-workspace')!;
    const toolbar = root.querySelector<HTMLElement>('.studio-toolbar')!;
    const editorPane = root.querySelector<HTMLElement>('.editor-pane')!;
    const textarea = root.querySelector<HTMLTextAreaElement>('.editor-textarea')!;
    const homeBtn = root.querySelector<HTMLButtonElement>('[data-action="home"]')!;
    const saveCopyBtn = root.querySelector<HTMLButtonElement>('[data-action="save-copy"]')!;

    expect(shell.dataset.view).toBe('read');
    expect(homeBtn).not.toBeNull();
    expect(saveCopyBtn).not.toBeNull();
    expect(toolbar.hidden).toBe(true);
    expect(editorPane.hidden).toBe(true);

    // Click Home -> returns to Start/Recent view without discarding open doc
    homeBtn.click();
    expect(shell.dataset.view).toBe('empty');
    const resumeBtn = root.querySelector<HTMLButtonElement>('[data-action="resume-doc"]')!;
    expect(resumeBtn).not.toBeNull();
    resumeBtn.click();
    expect(shell.dataset.view).toBe('read');

    // Switch to Split mode
    app.setWorkspaceMode('split');
    expect(shell.dataset.view).toBe('studio');
    expect(workspace.dataset.mode).toBe('split');
    expect(toolbar.hidden).toBe(false);
    expect(editorPane.hidden).toBe(false);

    // Interactive checkbox toggles Markdown source
    const cb = root.querySelector<HTMLInputElement>('.task-list-item-checkbox')!;
    expect(cb.disabled).toBe(false);
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    expect(textarea.value).toContain('- [x] Task A');

    // Open Markdown Guide modal and click Insert
    const guideBtn = root.querySelector<HTMLButtonElement>('[data-action="md-guide"]')!;
    guideBtn.click();
    const insertBtn = document.querySelector<HTMLButtonElement>('.guide-insert-btn')!;
    expect(insertBtn).not.toBeNull();
    insertBtn.click();
    expect(textarea.value).toContain('## New Section Heading');

    // Switch to Edit mode and click Second Heading in Outline -> jumps caret
    app.setWorkspaceMode('edit');
    const outlineBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.outline-item-btn'));
    const secBtn = outlineBtns.find((b) => b.textContent === 'Second Heading')!;
    secBtn.click();
    expect(textarea.selectionStart).toBe(textarea.value.indexOf('## Second Heading'));
  });

  it('opens and closes the native Convert panel cleanly', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    const shell = root.querySelector<HTMLElement>('.app-shell')!;
    const convEl = root.querySelector<HTMLElement>('.convert-workspace')!;
    expect(convEl.hidden).toBe(true);

    app.openConvertView();
    expect(shell.dataset.view).toBe('convert');
    expect(convEl.hidden).toBe(false);

    app.closeConvertView();
    expect(convEl.hidden).toBe(true);
    expect(shell.dataset.view).toBe('empty');
  });
});
