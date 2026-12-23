# MDView

A fast, lightweight, offline-first Markdown viewer for Windows 10 and Windows 11 built with **Tauri 2** (Rust + WebView2) and strict Vanilla TypeScript — engineered from the ground up for **Persian (Farsi) RTL/BiDi** and **English** typography.

## Highlights

- **100% Offline & Lightweight:** Zero CDNs, zero remote fonts, zero telemetry. Embedded variable `.woff2` fonts (`Vazirmatn`, `Inter`, `JetBrains Mono`) mapped via `unicode-range`.
- **First-Class Persian RTL & BiDi Typography:**
  - Auto-detects document direction from the first strong directional character (ignoring YAML frontmatter, comments, and Markdown syntax).
  - Applies `dir="auto"` per prose block so mixed Persian/English documents render naturally.
  - Isolates inline English terms, file paths, URLs, shortcuts, and math expressions (`<bdi dir="ltr">`) inside Persian prose without breaking punctuation.
  - Forces code blocks and inline code strictly LTR with syntax highlighting (`highlight.js`) and one-click Copy.
  - Shapes digits in Persian prose as Persian numerals via OpenType `ss01` without mutating text (copy/paste and `Ctrl+F` stay clean).
  - Preserves ZWNJ (نیم‌فاصله) and cursive ligatures (`letter-spacing: 0`, CSS Custom Highlight API for `Ctrl+F`).
  - Per-file direction override (`Auto` / `LTR` / `RTL`) remembered across sessions.
- **Built for Long Documents & Books:**
  - **Resizable Left Outline Sidebar** (drag border to resize, double-click to reset) with full-title tooltips and automatic active-heading follow.
  - **Section Copy with Character Count:** Copy any heading together with its full subsection Markdown source; previously copied sections turn **green**, while the **last copied section** stands out in **amber/orange** alongside exact section character counts.
  - **Per-File Scroll Position Memory:** Reopening a document automatically resumes where you left off.
  - **Back / Forward Navigation (`Alt+Left` / `Alt+Right`):** Effortlessly jump between relative `.md` links and return.
- **Native Windows Integration:**
  - Windows 11 Mica backdrop with clean solid fallback on Windows 10, Light/Dark/Auto theme sync, and native Windows title bar.
  - Single-instance multi-window support, drag & drop, live reload on disk edits (case-insensitive on Windows), UTF-8 / UTF-16 LE / UTF-16 BE decoding, atomic `state.json` persistence, and RTL-aware `Ctrl+P` Print/PDF export.

## Installation

Download the latest Windows installer from the **GitHub Releases** page:
- **`MDView_x.y.z_x64-setup.exe` (NSIS — Recommended):** Installs per-user under `%LOCALAPPDATA%` with no admin rights required and registers `.md`, `.markdown`, and `.mdown` associations.
- **`MDView_x.y.z_x64_en-US.msi` (WiX MSI):** Supports both per-user and managed all-users deployments.

> **Note on Windows SmartScreen:** Unsigned open-source builds may show a SmartScreen prompt on first run (*More info → Run anyway*). You can also build directly from source below.

### Setting MDView as Default for `.md` Files
Right-click any `.md` file → **Open with** → **Choose another app** → select **MDView** → **Always** (or click **"Make MDView default for .md"** on the empty start screen).

## Building from Source

### Prerequisites
- **Node.js** 20+ (`npm`)
- **Rust** stable toolchain (`x86_64-pc-windows-msvc`)
- **Visual Studio Build Tools** (Desktop development with C++)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11 and modern Windows 10)

```bash
npm install
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+O` | Open Markdown file |
| `Ctrl+F` | Find in document (supports Persian/English digits interchangeably) |
| `Ctrl+\` | Toggle Outline sidebar |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward across linked files |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `Ctrl+P` | Print / Export PDF |

## License

Released under the [MIT License](LICENSE).