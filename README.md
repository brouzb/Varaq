# Varaq

[![Release](https://img.shields.io/github/v/release/brouzb/Varaq?style=flat-square&color=0B57D0)](https://github.com/brouzb/Varaq/releases/latest) [![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0B57D0?style=flat-square)](https://github.com/brouzb/Varaq/releases/latest) [![License: MIT](https://img.shields.io/badge/license-MIT-137333?style=flat-square)](LICENSE)

**[Download Latest Windows Installer (v0.3.0)](https://github.com/brouzb/Varaq/releases/latest)** — 3.57 MB NSIS setup or 5.22 MB MSI, 100% offline.

**A lightweight, offline-first Windows Markdown reader, visual studio, and native PDF/EPUB-to-Markdown converter — built to fix broken Persian (RTL) and mixed BiDi workflows without Electron bloat.**

---

## The Problems Varaq Solves

Working with long technical books, AI outputs, PDFs, EPUBs, and bilingual Persian/English Markdown on Windows usually forces you into three separate, broken tools. Varaq solves each failure directly:

| Pain Point in Existing Tools | How Varaq Solves It |
| --- | --- |
| **Broken Persian RTL & mixed BiDi text:** English terms, Windows paths (`C:\docs\a.md`), shortcuts (`Ctrl+S`), and math scramble inside Persian sentences and flip punctuation. | Auto-detects document and block direction (`dir="auto"`) and isolates inline technical LTR spans with `<bdi dir="ltr">` while preserving trailing RTL punctuation. |
| **Detached cursive letters & broken ZWNJ (نیم‌فاصله):** Negative `letter-spacing` or `<mark>` DOM splits during `Ctrl+F` break Persian letter shaping. | Enforces `letter-spacing: 0` on all `:lang(fa)` text and uses the **CSS Custom Highlight API (`CSS.highlights`)** so search never splits text nodes and matches `1405` / `۱۴۰۵` interchangeably. |
| **Fragmented PDF/EPUB → Markdown workflow:** Converting books requires Python scripts, online converters (privacy risk), or bloated desktop suites that overwrite your edited notes. | Bundles a **100% native Rust offline converter** for `.pdf` (`pdf-inspector`) and `.epub` (pure-Rust OPF spine parser + DRM detection + Persian `ی/ک` normalization) with automatic ToUnicode CMap repair (`lopdf`), a thread-safe FIFO drop queue with active deduplication, smart single-drop auto-open, and instant Cancel. |
| **Intimidating Markdown editing for everyday writing:** Most readers are strictly read-only, while heavy editors lag on long books and stack broken `****` markers. | Adds an instant **`Read \| Split \| Edit`** mode with a smart formatting toolbar (word & ZWNJ auto-detection, partial bold splitting, visual Table Builder, Starter Templates, interactive preview checkboxes, atomic save, and offline HTML export). |
| **Losing track when reading or copying long books:** Truncated outlines, lost scroll positions, and forgetting which chapter you already copied into an AI prompt. | Saves per-file scroll position and direction, provides a resizable left Outline with full-title tooltips, one-click section copy + exact character counts, and dual-color tracking (**green** for previously copied, **amber** for last copied) plus one-click Reset. |
| **Heavy Electron apps & online font dependencies:** 150 MB+ installers, slow cold starts, and CDN fonts that fail offline. | Built with **Tauri 2 (Rust + WebView2)** and **strict Vanilla TypeScript** — bundled variable WOFF2 fonts (`Vazirmatn` v33.0.3 with `ss01`, `Inter`, `JetBrains Mono`), zero telemetry, and clean Google Material 3 tonal UI with Windows 11 Mica and Windows 10 solid fallback. |

---

## Key Capabilities

- **Three Seamless Modes (`Read | Split | Edit`):** Stay in distraction-free `Read` mode by default, or press `Ctrl+E` to edit side-by-side with live BiDi-accurate preview and a resizable split divider.
- **Native Rust PDF & EPUB Converter:** Drag and drop `.pdf`, `.epub`, or entire folders anywhere onto the window. Outputs clean `.md` right beside each source file without Python or internet access.
- **Smart Formatting Studio:** Caret-aware Bold/Italic/Code/Strikethrough (no need to select exact words), clean heading/list switching, `Clear Format`, smart `Enter`/`Tab` list indentation, visual Table Builder, Starter Templates, and standalone BiDi HTML export.
- **Long-Book Ergonomics:** Resizable left Outline sidebar (220px–520px), section copy with character counts and dual-color state, Outline-to-Editor jump, Back/Forward navigation (`Alt+Left` / `Alt+Right`), and per-file scroll memory.
- **Hardened Offline Security:** No `tauri-plugin-fs` exposed to frontend JS; all reads, atomic writes, and conversions run in audited Rust commands with extension allowlisting, strict `DOMPurify` sanitization, and zero inline styles in production CSP.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+O` | Open Markdown, PDF, or EPUB |
| `Ctrl+N` | New document from Starter Templates |
| `Ctrl+E` | Cycle `Read` → `Split` → `Edit` mode |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save As (atomic write) |
| `Ctrl+F` | Find in document (Persian / Arabic / ASCII digits match) |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+K` | Bold / Italic / Insert Link (in Studio) |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Toggle H1 / H2 / H3 (in Studio) |
| `Ctrl+\` | Toggle Outline sidebar |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward across linked `.md` files |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / Zoom out / Reset (100%) |
| `Ctrl+P` | Print / Save as PDF (RTL-aware) |

---

## Architecture

- **Backend (`src-tauri/src/`):** Modular Rust modules — `lib.rs`, `commands.rs`, `window.rs`, `files.rs`, `state.rs`, `watcher.rs`, and `convert/` (`mod.rs`, `pdf.rs`, `epub.rs`, `html_md.rs`, `persian.rs`).
- **Frontend (`src/`):** Strict Vanilla TypeScript + Vite — `markdown/` (BiDi + `markdown-it` + `DOMPurify` + `highlight.js`), `editor/` (`ops.ts`, `templates.ts`, `htmlExport.ts`), and `ui/` (`app.ts`, `studioController.ts`, `studioToolbar.ts`, `convertPanel.ts`, `modals.ts`, `find.ts`, `bridge.ts`).

## Building from Source

Prerequisites: Node.js 20+, Rust stable (`x86_64-pc-windows-msvc`), Visual Studio C++ Build Tools, and WebView2 Runtime.

```bash
npm install
npm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run tauri build
```

---

## معرفی کوتاه (فارسی)

**ورق (Varaq)** یک اپلیکیشن سبک، سریع و کاملاً آفلاین برای ویندوز ۱۰ و ۱۱ است که سه ابزار ضروری را بدون سنگینی Electron در یک محیط یکپارچه ترکیب می‌کند:

1. **نمایشگر استاندارد متون فارسی (RTL) و ترکیبی (BiDi):** ایزوله‌سازی خودکار کلمات انگلیسی، مسیر فایل‌ها و کدها در دل جملات فارسی، حفظ کامل نیم‌فاصله و اتصال حروف، جستجوی `Ctrl+F` بدون شکستن حروف، و کپی تک‌تک بخش‌ها از ستون فهرست همراه با تعداد کاراکتر و رنگ‌بندی دوحالته (سبز برای کپی‌های قبلی و نارنجی برای آخرین کپی).
2. **استودیوی هوشمند نوشتن مارک‌داون (`Read | Split | Edit`):** نوار ابزار گرافیکی به سبک Google Docs، تشخیص خودکار کلمه و نیم‌فاصله، جدول‌ساز بصری، قالب‌های آماده، چک‌باکس‌های قابل کلیک، ذخیره اتمیک و خروجی HTML آفلاین.
3. **مبدل بومی PDF و EPUB به مارک‌داون (۱۰۰٪ Rust):** تبدیل مستقیم و آفلاین فایل‌ها و پوشه‌ها به `.md` کنار فایل اصلی همراه با نرمال‌سازی حروف فارسی (`ی/ک`)، بدون نیاز به پایتون و با محافظت از فایل‌های `.md` ویرایش‌شده قبلی.

## License

Released under the MIT License.
