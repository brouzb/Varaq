# Architecture & Engineering Decisions — Varaq

This document records the concrete decisions made sequentially across the team roles (Software Architect, RTL/Typography Engineer, Product Designer, Windows Release Engineer, QA Engineer) without blocking on ambiguous specifications.

---

## 1. Software Architecture & Tech Stack

### 1.1 Frontend Stack: Vite + Strict Vanilla TypeScript
- **Decision:** Use Vite 8 + strict TypeScript (`vanilla TS`) with no UI framework (no React/Vue/Svelte).
- **Rationale:** Varaq is a read-only viewer where Markdown rendering is string/DOM-pipeline-driven (`markdown-it` → `DOMPurify` → BiDi DOM pass). Skipping framework runtimes keeps the JS bundle at ~304 KB (~109 KB gzipped), minimizes memory footprint per window, and ensures sub-second cold start.

### 1.2 Single Config Place for App Renaming
- **Decision:** `src-tauri/tauri.conf.json` (`productName` and `version`) is the single authoritative configuration source.
- **Mechanism:**
  - Tauri CLI & Bundler read `productName` and `version` directly for the `.exe` metadata, Windows titlebar default, Start Menu shortcut, NSIS installer, and WiX MSI.
  - `vite.config.ts` reads `src-tauri/tauri.conf.json` at build/dev time and injects `__APP_NAME__`, `__APP_VERSION__`, and `<title>` in `index.html`.
  - Rust reads `app.package_info().name` dynamically at runtime.
  - Note: If changing `productName`, update `bundle.fileAssociations[0].name` (ProgID prefix) only if you also want a new ProgID identifier, and keep `bundle.windows.wix.upgradeCode` constant across upgrades of the same product.

### 1.3 Narrow Security & Filesystem Access
- **Decision:** Do not expose `tauri-plugin-fs` to the frontend JavaScript context. All file reading happens inside audited Rust commands (`open_markdown_file`, `resolve_and_open_relative`).
- **Rationale:**
  - Rust enforces extension allowlisting (`.md`, `.markdown`, `.mdown`) and a 50 MB size cap before reading.
  - `assetProtocol.scope` starts empty (`[]`) in `tauri.conf.json` and calls `asset_protocol_scope().allow_directory(parent_dir, true)` strictly for the opened document's folder so local relative images resolve without granting broad disk read access.
  - External URLs are validated in Rust (`http://`, `https://`, `mailto:` only) before invoking `tauri-plugin-opener`.
  - `style` attributes are omitted from rendered HTML by converting `markdown-it` table `style="text-align:..."` into semantic classes (`md-align-left`, `md-align-center`, `md-align-right`) and disallowing `style` in `DOMPurify` + production CSP (`style-src 'self'`).

---

## 2. Fonts & RTL / BiDi Typography

### 2.1 Bundling Official `vazirmatn` Variable WOFF2 Instead of `@fontsource-variable/vazirmatn`
- **Decision:** Bundle `vazirmatn` v33.0.3 (`Vazirmatn[wght].woff2`) alongside `@fontsource-variable/inter` (Latin + Latin-ext) and `@fontsource-variable/jetbrains-mono` (Latin).
- **Rationale:** Binary inspection of `@fontsource-variable/vazirmatn` showed that Google Fonts / Fontsource subsetting splits Latin digits `0–9` and strips OpenType `ss01` (Farsi Digits substitution). The official `vazirmatn` variable `.woff2` (111 KB, weights 100–900) retains `ss01`, `liga`, `calt`, `rlig`, and `tnum`.

### 2.2 Persian Digits via `unicode-range` + OpenType `ss01` (Without Mutating Content)
- **Decision:** Define two `@font-face` entries backed by the exact same `Vazirmatn[wght].woff2` asset (zero duplicate font bytes):
  1. `Vazirmatn` scoped via `unicode-range` to Arabic/Persian, ZWNJ (`U+200C`), and Persian punctuation.
  2. `VazirmatnDigits` scoped via `unicode-range: U+0030-0039` with `font-feature-settings: "ss01" 1`.
- **Application:**
  - Persian prose blocks (`lang="fa"`) use `font-family: 'Vazirmatn', 'VazirmatnDigits', 'Inter Variable', sans-serif;` so Persian glyphs come from Vazirmatn, ASCII `0–9` render visually as Persian numerals via `ss01`, and Latin letters come from Inter.
  - English blocks (`lang="en"`), isolated inline technical spans (`.bidi-ltr`), and `code`/`pre` omit `VazirmatnDigits`, keeping ASCII digits Latin while preserving untouched DOM text for `Ctrl+F` and copy/paste.

### 2.3 ZWNJ & Cursive Shaping Protection
- **Decision:** Enforce `letter-spacing: 0` on all `:lang(fa)` text and headings (`letter-spacing: -0.02em` applies only to `:lang(en)` headings).
- **Decision:** Implement `Ctrl+F` highlighting using the CSS Custom Highlight API (`CSS.highlights`) rather than splitting text nodes with `<mark>` elements, preventing cursive letter joining or ZWNJ shaping breaks across DOM boundaries. Search also normalizes Persian/Arabic/ASCII digits (`۰-۹`, `٠-٩`, `0-9`).

### 2.4 Rigorous BiDi Rules
- **Document direction:** Auto-detected from the first strong directional character after stripping UTF-8 BOM, YAML frontmatter, HTML comments, fenced code blocks, and Markdown punctuation (`detectDocumentDirection`).
- **Block direction:** Every prose block (`p`, `h1..h6`, `li`, `blockquote`, `td`, `th`, `dt`, `dd`, `figcaption`) gets `dir="auto"` plus `lang="fa"|"en"` determined from non-code prose text so bullets starting with inline code (e.g., ``- `Ctrl+O`: باز کردن``) remain RTL.
- **Inline LTR isolation:** Within RTL prose blocks, text nodes are segmented (`splitLtrRunsForRtl`) to wrap embedded URLs, Windows/Unix file paths, shortcuts (`Ctrl+O`), math-like expressions (`O(n log n)`, `x = a + b * c`), and technical English words (`Node.js`, `C++`, `README.md`) in `<bdi dir="ltr" lang="en" class="bidi-ltr">` without swallowing trailing RTL sentence punctuation.
- **Code & Logical CSS:** `pre`, `code`, `kbd`, `samp`, `var` are forced `dir="ltr"` and `text-align: left`. Prose layout spacing, borders, list indents, task checkboxes, tables, heading anchors, footnotes, and document scrollbars mirror via CSS logical properties/direction.
- **Left-Anchored Outline & Section Copy:** Per user preference, `.reader-workspace` stays `dir="ltr"` so the collapsible outline sidebar is always anchored on the physical left side regardless of document direction. Each outline item includes a copy button that extracts the heading plus its full subsection Markdown source (up to the next heading of the same or higher level, computed via `markdown-it` token line maps so `#` inside fenced code blocks never truncates sections) and marks copied headings using accessible high-contrast green tokens (`#146C2E` on light / `#63E385` on dark, exceeding WCAG AA 4.5:1 across both default and active states).

---

## 3. UI / UX & Windows Integration

### 3.1 Native Window Chrome + Windows 11 Mica / Windows 10 Fallback
- **Decision:** Keep native Windows title bar and caption buttons (`decorations: true`) with zero macOS traffic-light imitation. Synchronize native caption dark mode via `window.set_theme`.
- **Mica + Fallback:** Create windows with `transparent: true` and `visible: false`. Attempt `window-vibrancy::apply_mica(window, Some(is_dark))`; on Windows 11 (`Ok`), set transparent WebView background so Mica shows through frosted panels. On Windows 10 (`Err`), set solid themed background colors via `window.set_background_color` and `data-vibrancy="solid"`. Reveal window immediately after initial render to prevent startup flicker.

### 3.2 Multi-Window Single-Instance & Live Reload
- **Decision:** `tauri-plugin-single-instance` forwards CLI arguments from secondary launches to the running instance, spawning a new reader window (`doc-N`) keyed in Rust `pending_files` state (keeping paths out of window URLs).
- **Live reload:** `notify` watches the opened file's parent directory (`RecursiveMode::NonRecursive`) filtered by target filename with 140 ms debouncing so editors performing atomic write-and-rename (VS Code, Notepad++, etc.) trigger smooth reloads while preserving `scrollTop`.

### 3.3 UI Chrome Localization
- **Decision:** Detect system locale via `sys-locale` (supporting optional `varaq_LOCALE` override for testing). When `fa*`, mirror the entire UI chrome (`dir="rtl"`) and display Persian UI labels; otherwise use English (`dir="ltr"`). Empty state always displays `"Drop a Markdown file here"` in both English and Persian.

---

## 4. Windows Packaging & Distribution

### 4.1 NSIS (`.exe`) + WiX (`.msi`)
- **Decision:** Build both NSIS (`Varaq_0.1.0_x64-setup.exe`, recommended default) and WiX MSI (`Varaq_0.1.0_x64_en-US.msi`), copied to `/dist-installers`.
- **Install scope:**
  - NSIS defaults to `currentUser` (no UAC/admin prompt required).
  - WiX MSI supports per-user by default with an all-users / per-machine install scope choice (`WixUI_Advanced` / `MSIINSTALLPERUSER`) via custom WiX template/hook so managed enterprise deployments can install per-machine when desired.
- **WebView2 Bootstrapper Choice:** Selected `downloadBootstrapper` (`silent: true`) over `embedBootstrapper` (+1.8 MB) and `offlineInstaller` (+127 MB). Because Windows 10/11 machines almost universally include WebView2 (and the online bootstrapper fetches it only if absent), `downloadBootstrapper` keeps installers compact (well under 15 MB).
- **File Associations & Windows Default-App Policy:** Register `.md`, `.markdown`, `.mdown` with ProgID (`VaraqMarkdown`), app icon, and `"Open with Varaq"` shell verb, cleaned up cleanly on uninstall. Windows 10/11 protects `UserChoice` hashes to prevent installers from hijacking defaults silently; therefore, users select `"Open with → Varaq → Always"` once, assisted by an optional subtle `"Make Varaq default for .md"` button on the empty state opening `ms-settings:defaultapps`.
- **Code Signing:** Builds are unsigned in this environment (documented in `README.md` with exact `tauri.conf.json` signing fields for production certificates).

---

## 5. Varaq v0.3.0 — Studio Editor & Native Rust PDF/EPUB Converter

### 5.1 Product Evolution & Naming
- **Decision:** Evolve the viewer into **Varaq** (`v0.3.0`), unifying three offline Windows workflows: Persian/BiDi Markdown reading, smart Markdown editing (`Read | Split | Edit`), and native PDF/EPUB-to-Markdown conversion.
- **Rationale:** Keeping `Read` as the default mode preserves sub-second reading ergonomics, while `Split` and `Edit` reuse the exact same BiDi/RTL rendering pipeline without introducing a framework runtime.

### 5.2 Pure-Rust Native Document Conversion (Zero Python Runtime)
- **Decision:** Embed `pdf-inspector` (`default-features = false`, omitting heavy OCR/ONNX/PDFium runtimes) and a pure-Rust EPUB converter (`zip` with `deflate-flate2` only) under modular `src-tauri/src/convert/`.
- **Safety:** Defensive `%PDF-` header check, 100 MB safety cap, `catch_unwind` guard around PDF parsing, background worker thread with cancellation, and non-destructive default (`overwrite = false`) so edited `.md` files are never silently clobbered.

### 5.3 Atomic Save & Watcher Loop Prevention
- **Decision:** Add audited `save_markdown_file` and `export_html_file` Rust commands with extension allowlisting and atomic temp-write + rename, while briefly suppressing `watcher.rs` per window during self-saves to avoid reload loops.
