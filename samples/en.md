# MDView English Specification Sample

Welcome to **MDView**, a fast, read-only, 100% offline Markdown viewer for Windows 10 and Windows 11 with first-class Persian (RTL/BiDi) and English typography[^1].

## Core Capabilities

- [x] Instant cold start via Tauri 2 + native WebView2
- [x] Embedded Vazirmatn, Inter, and JetBrains Mono fonts
- [x] Strict DOMPurify sanitization and narrow Content Security Policy
- [ ] Custom user theme presets (planned for a future release)

> **Design Principle:** Generous whitespace, 1px hairline borders, soft corner radii, and zero toolbar clutter while reading.

### GFM Table & Strikethrough

Legacy ~~remote CDN font loading~~ has been replaced with locally bundled `.woff2` variable fonts.

| Feature | Status | Target |
| :--- | :---: | ---: |
| Cold Start | Ready | < 1.0 s |
| Offline Fonts | Ready | 100% |
| Windows 11 Mica | Ready | Native |
| Windows 10 Fallback | Ready | Solid |

### Code Block Example

```rust
pub fn render_status(files_open: usize) -> String {
    format!("Opened {files_open} document(s) offline")
}
```

### Relative Links & Assets

- Persian sample: [راهنمای فارسی](./fa.md)
- Mixed BiDi sample: [mixed.md](./mixed.md)
- External project link: [Tauri Framework](https://v2.tauri.app)

![MDView Architecture Diagram](./assets/diagram.png)

[^1]: Footnotes automatically mirror direction and alignment based on the active document direction.
