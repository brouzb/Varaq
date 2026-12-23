# MDView

**A lightweight, offline-first Windows Markdown viewer built to fix broken Persian (Farsi) RTL and mixed BiDi documents — without Electron bloat.**

[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D4)](#installation)
[![Stack](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20WebView2-24C8DB)](#architecture--tech-stack)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

---

## The Problem MDView Solves

Most Markdown viewers treat RTL and mixed Persian/English text as an afterthought. If you regularly read Persian technical docs, AI outputs, or long Markdown books on Windows, you have likely run into these exact failures:

| Common Failure in Typical Viewers | How MDView Fixes It |
| :--- | :--- |
| **Scrambled mixed sentences:** English terms, Windows paths (`C:\docs\a.md`), URLs, shortcuts (`Ctrl+O`), and math jump out of order inside Persian sentences, flipping trailing punctuation. | Auto-detects document and per-block direction (`dir="auto"` after stripping YAML frontmatter/code) and isolates inline LTR technical spans with `<bdi dir="ltr">` while leaving trailing RTL punctuation intact. |
| **Broken cursive ligatures & ZWNJ (نیم‌فاصله):** Negative `letter-spacing` on headings or `<mark>` DOM splits during `Ctrl+F` detach Persian letters and corrupt shaping. | Enforces `letter-spacing: 0` on all `:lang(fa)` text and uses the **CSS Custom Highlight API** (`CSS.highlights`) so search never splits text nodes. |
| **Inconsistent numerals:** Either every number turns Persian (even inside code blocks and English prose) or digits stay awkwardly Latin inside Persian text. | Bundles the official `Vazirmatn` variable WOFF2 (preserving OpenType `ss01`) mapped via `unicode-range` — Persian prose displays Persian digits visually while code blocks, English spans, copy/paste, and `Ctrl+F` keep clean unmodified text (and search matches `1405` / `۱۴۰۵` interchangeably). |
| **Broken RTL structure:** Blockquote borders stay on the left, nested lists and task checkboxes fail to mirror, code blocks invert, and wide tables overflow. | Uses logical CSS properties for mirroring lists, task checkboxes, blockquotes, tables (with horizontal scroll wrappers), and footnotes — while forcing `pre`/`code`/`kbd` strictly LTR and left-aligned with `highlight.js`. |
| **Heavy Electron apps & online font dependencies:** Slow startup, large disk/RAM usage, and fonts/CDNs that break offline. | Built with **Tauri 2 (Rust + WebView2)** and strict Vanilla TypeScript — zero remote fonts or CDNs at runtime, ~2.6 MiB NSIS installer, ~3.7 MiB MSI installer, ~308 kB JS bundle (~110 kB gzipped), and ~1.1 s cold start measured on Windows 10. |
| **Painful reading of long books & structured outputs:** Losing your scroll spot, truncated outline titles, no way to copy a full section cleanly, or losing track of what you already copied. | Saves **per-file scroll position**, offers a **resizable left outline sidebar** with full-title tooltips and auto-follow, adds **one-click section copy** with exact **character counts**, marks previously copied headings **green** and the **last copied heading amber/orange**, and provides **Back/Forward** navigation across linked `.md` files. |

---

## Key Features

- **100% Offline at Runtime:** Zero telemetry, zero CDNs, zero remote fonts. Embedded local `.woff2` variable fonts (`Vazirmatn` v33.0.3, `Inter Variable`, `JetBrains Mono Variable` — ~379 kB total).
- **Long-Document & AI-Workflow Ergonomics:**
  - **Resizable Left Outline Sidebar:** Drag the divider to resize (`220px–520px`, persisted across sessions), double-click to reset, hover for full titles, and follow the active heading automatically while scrolling.
  - **Section Copy + Character Count + Dual-Color State:** Copies a heading together with its full subsection Markdown source (computed via `markdown-it` token line maps so `#` inside fenced code blocks never truncates a section). Previously copied items stay **green**; the **most recently copied item** stands out in **amber/orange**.
  - **Per-File Scroll Memory & Direction Override:** Remembers both your reading position and `Auto` / `LTR` / `RTL` override per file in atomic `%APPDATA%\com.mdview.viewer\state.json`.
  - **Back / Forward Navigation (`Alt+Left` / `Alt+Right`):** Jump through relative `.md` links and navigate back cleanly.
- **Native Windows Experience:**
  - Native Windows title bar with **Windows 11 Mica** backdrop and clean solid fallback on **Windows 10**.
  - Automatic Light / Dark / System theme sync, `Ctrl+P` RTL-aware Print/PDF export, zoom (`60%–250%`), and localized UI chrome (English / Persian based on system locale).
  - **Single-Instance Multi-Window:** Opening a second file spawns a new reader window without lingering duplicate processes.
  - **Live Reload on Disk Edits:** Watches the active file's folder with 140 ms debouncing and case-insensitive filename matching on Windows while preserving scroll position.
  - **Encoding & Format Support:** Opens `.md`, `.markdown`, and `.mdown` files (up to 50 MB) in UTF-8 (with/without BOM), UTF-16 LE, and UTF-16 BE.
- **Hardened Security Model:**
  - No `tauri-plugin-fs` exposed to frontend JS; all file reads go through audited Rust commands with extension allowlisting.
  - Strict `DOMPurify` sanitization (no inline `style` attributes, no `<script>`/`<iframe>`/`<svg>`/`javascript:` links).
  - Tauri `asset:` protocol starts with an empty scope and only allows the opened document's folder for local relative images.
  - External URLs are allowlisted in Rust (`http://`, `https://`, `mailto:` only).

---

## Installation

Download the latest Windows installer from the **[Releases](../../releases)** page:

- **`MDView_x.y.z_x64-setup.exe` (NSIS — Recommended):** Per-user install under `%LOCALAPPDATA%` (no admin rights needed), registers `.md`, `.markdown`, and `.mdown` file associations and the *"Open with MDView"* menu entry.
- **`MDView_x.y.z_x64_en-US.msi` (WiX MSI):** Per-user by default, with interactive support for managed per-machine / all-users installs.

> **Windows SmartScreen Note:** Because open-source builds are currently unsigned, Windows SmartScreen may show a warning on first run (*More info → Run anyway*). You can inspect the build workflow in [`.github/workflows/release.yml`](.github/workflows/release.yml) or build from source below.

### Making MDView the Default `.md` Viewer
Windows 10/11 protects `UserChoice` associations so installers do not silently override existing defaults. After installing:
1. Right-click any `.md` file → **Open with** → **Choose another app** → select **MDView** → **Always**.
2. Or click **"Make MDView default for .md"** on MDView's empty start screen to jump directly to Windows Default Apps.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+O` | Open Markdown file |
| `Ctrl+F` | Find in document (Persian / Arabic / ASCII digits match interchangeably) |
| `Ctrl+\` | Toggle Outline sidebar |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward across linked `.md` files |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / Zoom out / Reset (`100%`) |
| `Ctrl+P` | Print / Save as PDF (RTL-aware) |

---

## Architecture & Tech Stack

- **Shell & Backend:** Tauri 2 (Rust + WebView2), `notify` (live reload), `window-vibrancy` (Mica), `sys-locale`, `tauri-plugin-single-instance`, `tauri-plugin-dialog`, `tauri-plugin-opener`.
- **Frontend:** Strict Vanilla TypeScript + Vite 8 (no UI framework runtime), `markdown-it` (+ `footnote`, `task-lists`), `DOMPurify`, `highlight.js` (core + 23 language grammars).
- **Fonts:** `vazirmatn` v33.0.3 (official variable WOFF2 with `ss01`), `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.

For deeper technical details and QA verification logs, see **[DECISIONS.md](DECISIONS.md)** and **[TEST_REPORT.md](TEST_REPORT.md)** (note: the archived test report documents the initial `v0.1.0` QA baseline).

## Building from Source

Prerequisites: **Node.js 20+**, **Rust stable (`x86_64-pc-windows-msvc`)**, **Visual Studio Build Tools (C++)**, and **WebView2 Runtime**.

```bash
npm install
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

## Current Scope & Limitations

- **Read-only by design:** MDView focuses on fast, clean reading — it intentionally omits a Markdown editor, Mermaid diagram rendering, and KaTeX math in `v0.2.0`.
- **No built-in PDF parser:** Supported inputs are `.md`, `.markdown`, and `.mdown` (PDF is supported as Print/Export output via `Ctrl+P`).
- **Remote images:** External `https://` images load only while online; local relative images (`./assets/image.png`) work offline.
- **Older Windows 10 machines:** Installers include the silent WebView2 online bootstrapper, used during setup only if WebView2 is missing.

---

<div dir="rtl">

## معرفی کوتاه (فارسی)

**MDView** یک نمایشگر سبک، سریع و کاملاً آفلاین فایل‌های مارک‌داون برای ویندوز ۱۰ و ۱۱ است که دقیقاً برای حل مشکلات همیشگیِ متون **فارسی (RTL)** و **ترکیبی فارسی/انگلیسی (BiDi)** ساخته شده است:

- **حل به‌هم‌ریختگی متون ترکیبی:** ایزوله‌سازی خودکار کلمات انگلیسی، مسیر فایل‌ها، لینک‌ها، میانبرها و کدها در دل جملات فارسی بدون به‌هم‌ریختن علائم نگارشی.
- **حفظ نیم‌فاصله و اتصال حروف:** بدون `letter-spacing` منفی و بدون شکستن حروف هنگام جستجوی `Ctrl+F` (مجهز به `CSS.highlights` و تطبیق خودکار ارقام فارسی و انگلیسی).
- **ابزارهای مطالعه کتاب‌ها و فایل‌های طولانی:** حافظه موقعیت اسکرول برای هر فایل، سایدبار Outline قابل تغییر عرض (با نمایش عنوان کامل روی Hover)، کپی کامل هر بخش همراه با **نمایش تعداد کاراکتر**، تفکیک رنگی موارد کپی‌شده (**سبز**) از **آخرین مورد کپی‌شده (کهربایی/نارنجی)** و ناوبری Back/Forward بین لینک‌های داخلی.
- **سبک و بومی:** ساخته‌شده با Tauri 2 (Rust + WebView2) به‌جای Electron؛ بدون هیچ فونت آنلاین یا تله‌متری، با نصاب ~۲.۶ مگابایتی، پشتیبانی از Mica ویندوز ۱۱ و Fallback رنگ ثابت در ویندوز ۱۰.

</div>

## License

Released under the [MIT License](LICENSE).