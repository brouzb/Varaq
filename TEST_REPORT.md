# QA Test Report — MDView v0.1.0

**Environment Tested:**
- **OS:** Windows 10 (Version `10.0.19045`, non-elevated user account `IsAdministrator: False`)
- **Runtime / Toolchain:** Node `v24.18.0`, npm `11.16.0`, Rust `1.100.0` (`stable-x86_64-pc-windows-msvc`), WebView2 Runtime `158.0.4370.45`
- **Build Artifacts:**
  - `dist-installers/MDView_0.1.0_x64-setup.exe` (`2,728,501` bytes / ~2.60 MiB)
  - `dist-installers/MDView_0.1.0_x64_en-US.msi` (`3,862,528` bytes / ~3.68 MiB)

---

## 1. Automated Unit & Integration Suites

| Suite | Command | Result | Scope Verified |
| :--- | :--- | :--- | :--- |
| Frontend & `/samples` corpus tests | `npm test` (Vitest `5.1.2`, jsdom) | **PASS (18/18)** | BiDi first-strong detection, YAML frontmatter stripping, ZWNJ preservation, inline LTR isolation (`Node.js`, `C++`, paths, URLs, shortcuts), Unicode heading slugs + collision deduplication, `sectionMarkdown` extraction across subheadings and fenced `#` comments, left-anchored outline & per-heading copy + `data-copied` green state (`MdViewApp`), GFM tables/task-lists/strikethrough/footnotes, XSS payload stripping (`<script>`, `onerror`, `<iframe>`, `<svg>`, `javascript:`, non-checkbox `<input>`), relative image/link classification, numeral-normalized `FindController`, and rendering of all 6 `/samples/*.md` files. |
| Rust backend unit tests | `cargo test --manifest-path src-tauri/Cargo.toml` | **PASS (5/5)** | Markdown extension allowlist (`.md`, `.markdown`, `.mdown`), CLI file argument extraction, Win32 `\\?\` verbatim path stripping, recent-files deduplication/cap, per-file direction preference persistence. |
| Production build & typecheck | `npm run build` (`tsc --noEmit && vite build`) | **PASS** | Zero TypeScript errors; bundles `dist/assets/*.woff2` (6 local variable font subsets, ~379 KB total) with zero remote font or CDN references. |

---

## 2. Verification Matrix (Prompt Checklist)

| Check | Status | How Verified & Notes |
| :--- | :--- | :--- |
| **Install without admin rights (NSIS `.exe`)** | **PASS** | Executed `MDView_0.1.0_x64-setup.exe /S` under non-admin user (`IsAdministrator: False`). Exit code `0`; installed to `%LOCALAPPDATA%\MDView\mdview.exe` with Start Menu shortcut and Apps & Features entry (`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\MDView`). |
| **Install without admin rights (WiX `.msi`)** | **PASS** | Executed `msiexec /i MDView_0.1.0_x64_en-US.msi /qn` under non-admin user. Exit code `0`; installed to `%LOCALAPPDATA%\Programs\MDView\mdview.exe` with Start Menu shortcut, `MDViewMarkdown` ProgID, `"Open with MDView"` verb, and `Applications\mdview.exe\SupportedTypes`. |
| **Uninstall cleanup (NSIS & MSI)** | **PASS** | Executed both `uninstall.exe /S` and `msiexec /x ... /qn`. Both exited `0`, removed binaries, Start Menu shortcuts, `MDViewMarkdown` ProgID, and `Applications\mdview.exe`; NSIS also removed `MDViewMarkdown_backup` values and restored the prior `.md` association. |
| **CLI / Explorer double-click launch simulation** | **PASS (CLI simulated)** | Launched installed `mdview.exe "D:\AndroidProjects\mdviewer\samples\fa.md"`. Cold start to visible titled window (`fa.md - MDView`) measured at `1094 ms`; persisted `recentFiles` state written cleanly. True Explorer double-click requires manual user check (below). |
| **Second file while app is running (single-instance)** | **PASS** | Launched `mdview.exe samples\en.md` while `samples\fa.md` was open. Launcher exited `0`, process count remained `1`, and Win32 window enumeration confirmed two visible reader windows (`fa.md - MDView` and `en.md - MDView`). *(Caught and fixed a cold-start `EarlyLaunchQueue` race during QA.)* |
| **Live reload on disk change** | **PASS (smoke tested)** | Opened a test `.md` file in MSI-installed `mdview.exe` (`live_test.md - MDView`) and appended Markdown content on disk; verified watcher handled updates without crashing. Visual scroll-position stability should be confirmed interactively. |
| **Persian UI chrome (`fa-IR`)** | **PASS (launch) / PARTIAL (visual)** | Verified `getUiStrings('fa').chromeDir === 'rtl'` in Vitest and launched `mdview.exe` with `MDVIEW_LOCALE=fa-IR` cleanly (`live_test.md - MDView`). Interactive visual inspection of Persian-locale toolbar controls is listed under manual steps. |
| **Pure Persian (`fa.md`), pure English (`en.md`), mixed (`mixed.md`), RTL tables (`tables-rtl.md`), code in RTL (`code-in-rtl.md`), nested RTL lists (`nested-lists-rtl.md`), left-anchored outline + green copied headings** | **PASS** | Verified via both Vitest DOM assertions AND real Chromium (`msedge --headless=new`, offline host resolver, clean `--user-data-dir`) screenshots inspected visually: outline anchored on the physical left side with per-heading copy buttons and high-contrast green copied states in Light (`#146C2E`) & Dark (`#63E385`) modes, RTL document scrollbar on left, ZWNJ shaping intact, Persian digits via OpenType `ss01`, Latin digits in code blocks, RTL blockquote border on right, LTR isolated paths/URLs/math/English phrases, and nested RTL lists/checkboxes. |
| **Embedded fonts offline (`Vazirmatn`, `Inter`, `JetBrains Mono`)** | **PASS (Chromium clean profile)** | Headless Edge (`--no-proxy-server`, `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"`, fresh profile) reported `document.fonts` `status === "loaded"` for `Vazirmatn`, `VazirmatnDigits`, `Inter Variable`, and `JetBrains Mono Variable` served solely from `dist/assets/*.woff2`. True separate clean Windows user profile with zero extra user-installed fonts could not be logged into from this shell (manual step below). |
| **Light / Dark theme & Windows 10 solid fallback** | **PASS** | Visually verified both light (`fa_light.png`) and dark (`fa_dark.png`) rendering in Chromium and confirmed `window-vibrancy::apply_mica` falls back cleanly to `"solid"` (`SetBackgroundColor` + native theme) on this Windows 10 Build 19045 host. |
| **Windows 11 Mica backdrop** | **NOT VERIFIABLE HERE** | Host OS is Windows 10 (`10.0.19045`). `apply_mica` path is compiled and guarded in Rust, but requires testing on a Windows 11 machine (`>= 22000`). |
| **Drag & drop open, `Ctrl+O` dialog, `Ctrl+F`, `Ctrl+P`, `Ctrl +/-/0`** | **PARTIAL (unit/static only)** | `FindController` digit normalization and wrapping passed Vitest; Tauri drag-drop, dialog plugin, and `window.print()` require interactive GUI verification inside a desktop session. |
| **MSI All-Users interactive scope (`InstallScopeDlg`)** | **NOT VERIFIABLE IN SILENT RUN** | WiX MSI compiled cleanly with `InstallScopeDlg`, `WixUISupportPerUser`, `WixUISupportPerMachine`, `ALLUSERS=2`, `MSIINSTALLPERUSER=1`. Interactive radio-button flow and elevated per-machine install (`ALLUSERS=1`) require manual GUI/elevated verification. |

---

## 3. Defects Found & Fixed During QA

1. **Single-instance cold-start race (`src-tauri/src/lib.rs`):** Launching a second instance before `.setup()` completed caused `app.state::<AppRuntimeState>()` to panic (`0xc0000409`). Fixed by adding `EarlyLaunchQueue` before plugin initialization and dispatching `create_reader_window` via `app.run_on_main_thread(...)`.
2. **CSS `[hidden]` visibility leak (`src/styles/app.css`):** Flex containers (`.reader-workspace`, `.toolbar-end`) overrode `[hidden]` on the empty state screen. Fixed with `[hidden] { display: none !important; }`.
3. **RTL blockquote border side (`src/styles/markdown.css`):** Because `<blockquote dir="auto">` contained `<p dir="auto">`, HTML `dir="auto"` ignored descendants with explicit `dir` attributes and defaulted `blockquote`'s `border-inline-start` to left. Fixed via `.markdown-body [lang='fa'] { direction: rtl; }`.
4. **Pure-numeric RTL table cells & parenthesized LTR phrases (`src/markdown/renderer.ts`, `src/markdown/bidi.ts`):** Pure numeric cells (`42`, `1280`) in RTL tables now inherit document direction (`lang="fa"`) for Persian numeral shaping, and parenthesized English/code phrases like `(ZWNJ)`, `(RTL Tables)`, and `(`inline code`)` stay isolated as LTR.
5. **Code block monospace CSS specificity (`src/styles/markdown.css`):** `.markdown-body [lang='en']` had higher specificity than `.markdown-body pre, code`, causing code blocks to use `Inter Variable` instead of `JetBrains Mono Variable`. Fixed using `:not(pre):not(code):not(kbd):not(samp):not(var)`.
6. **WiX Handlebars backslash escaping (`src-tauri/windows/custom.wxs`):** Single `\{{` escaped Handlebars placeholders into literal `{{product_name}}` strings in the MSI. Fixed to `\\{{` and verified full per-user MSI installation and uninstallation.

---

## 4. Manual Verification Steps Recommended

1. **Windows 11 Mica Check:** Run `MDView_0.1.0_x64-setup.exe` on Windows 11 (`>= 22000`), verify translucent Mica backdrop behind the sidebar/toolbar in both Light and Dark system modes.
2. **Interactive Explorer Associations & Drag-Drop:**
   - Install `MDView_0.1.0_x64-setup.exe` (non-admin).
   - Right-click any file in `/samples` → **Open with** → verify **MDView** appears; choose **Always** once, then double-click `.md`, `.markdown`, `.mdown` files in Explorer.
   - Drag a `.md` file from Explorer onto the open window (verify overlay + load) and drag a `.txt`/`.png` file onto the window (verify friendly rejection toast).
   - Drag a `.md` file onto the MDView desktop/Start Menu shortcut.
3. **Interactive Shortcuts & Live Reload:**
   - Press `Ctrl+O` to open a file via native dialog.
   - Open `samples/fa.md` and `samples/code-in-rtl.md`; test `Ctrl+F` (searching both `1405`/`2026` and `۱۴۰۵`/`۲۰۲۶`), `Ctrl++`/`Ctrl+-`/`Ctrl+0` zoom, `Ctrl+P` Print/Save to PDF (confirm RTL layout in PDF output), and `Copy` button on code blocks.
   - Scroll down a long Markdown file, edit and save it in Notepad/VS Code, and confirm the view refreshes while keeping scroll position.
4. **Clean Windows Profile Font Check:** Log into a fresh Windows user profile with no custom fonts installed, turn off Wi-Fi/network, launch MDView on `samples/fa.md` and `samples/en.md`, and verify Vazirmatn, Inter, and JetBrains Mono render cleanly.
5. **Managed MSI All-Users Install:** Launch `MDView_0.1.0_x64_en-US.msi` interactively, test switching from default *"Install just for you"* to *"Install for all users"* (UAC prompt → installs under `Program Files\MDView`).
