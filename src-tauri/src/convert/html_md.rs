use std::collections::HashMap;

pub fn decode_html_bytes(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&u16s);
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&u16s);
    }
    let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    if let Ok(s) = std::str::from_utf8(slice) {
        return s.to_string();
    }
    slice.iter().map(|&b| b as char).collect()
}

pub fn decode_html_entities(input: &str) -> String {
    if !input.contains('&') {
        return input.to_string();
    }
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(semi_rel) = input[i + 1..].find(';') {
                if semi_rel > 0 && semi_rel <= 12 {
                    let ent = &input[i + 1..i + 1 + semi_rel];
                    if let Some(decoded) = resolve_entity(ent) {
                        out.push_str(&decoded);
                        i += semi_rel + 2;
                        continue;
                    }
                }
            }
        }
        let ch = input[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn resolve_entity(ent: &str) -> Option<String> {
    if let Some(num) = ent.strip_prefix('#') {
        let code = if let Some(hex) = num.strip_prefix('x').or_else(|| num.strip_prefix('X')) {
            u32::from_str_radix(hex, 16).ok()?
        } else {
            num.parse::<u32>().ok()?
        };
        return char::from_u32(code).map(|c| c.to_string());
    }
    let s = match ent {
        "amp" => "&",
        "lt" => "<",
        "gt" => ">",
        "quot" => "\"",
        "apos" => "'",
        "nbsp" => " ",
        "mdash" => "\u{2014}",
        "ndash" => "\u{2013}",
        "hellip" => "\u{2026}",
        "lsquo" => "\u{2018}",
        "rsquo" => "\u{2019}",
        "ldquo" => "\u{201C}",
        "rdquo" => "\u{201D}",
        "zwnj" => "\u{200C}",
        "zwj" => "\u{200D}",
        "rlm" => "\u{200F}",
        "lrm" => "\u{200E}",
        "copy" => "\u{00A9}",
        "reg" => "\u{00AE}",
        "trade" => "\u{2122}",
        _ => return None,
    };
    Some(s.to_string())
}

pub fn parse_tag_attrs(raw_attrs: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let bytes = raw_attrs.as_bytes();
    let len = bytes.len();
    let mut i = 0;

    while i < len {
        while i < len && (bytes[i].is_ascii_whitespace() || bytes[i] == b'/') {
            i += 1;
        }
        if i >= len {
            break;
        }
        let name_start = i;
        while i < len
            && !bytes[i].is_ascii_whitespace()
            && bytes[i] != b'='
            && bytes[i] != b'/'
            && bytes[i] != b'>'
        {
            i += 1;
        }
        let name = raw_attrs[name_start..i].to_ascii_lowercase();
        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i < len && bytes[i] == b'=' {
            i += 1;
            while i < len && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < len && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let quote = bytes[i];
                i += 1;
                let val_start = i;
                while i < len && bytes[i] != quote {
                    i += 1;
                }
                let val = decode_html_entities(&raw_attrs[val_start..i]);
                if i < len {
                    i += 1;
                }
                map.insert(name, val);
            } else {
                let val_start = i;
                while i < len && !bytes[i].is_ascii_whitespace() && bytes[i] != b'>' {
                    i += 1;
                }
                let val = decode_html_entities(&raw_attrs[val_start..i]);
                map.insert(name, val);
            }
        } else if !name.is_empty() {
            map.insert(name, String::new());
        }
    }
    map
}

pub fn find_attr_in_xml_tag(xml: &str, tag_local: &str) -> Vec<HashMap<String, String>> {
    let mut results = Vec::new();
    let mut pos = 0;
    while let Some(lt) = xml[pos..].find('<') {
        let start = pos + lt + 1;
        let Some(gt_rel) = xml[start..].find('>') else {
            break;
        };
        let tag_body = xml[start..start + gt_rel].trim();
        pos = start + gt_rel + 1;
        if tag_body.starts_with('/') || tag_body.starts_with('!') || tag_body.starts_with('?') {
            continue;
        }
        let mut split_at = tag_body.len();
        for (idx, ch) in tag_body.char_indices() {
            if ch.is_whitespace() || ch == '/' {
                split_at = idx;
                break;
            }
        }
        let raw_name = &tag_body[..split_at];
        let local = raw_name
            .rsplit(':')
            .next()
            .unwrap_or(raw_name)
            .to_ascii_lowercase();
        if local == tag_local {
            results.push(parse_tag_attrs(&tag_body[split_at..]));
        }
    }
    results
}

fn collapse_ws(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut last_space = false;
    for ch in s.chars() {
        if ch.is_whitespace() || ch == '\u{00a0}' {
            if !last_space {
                out.push(' ');
                last_space = true;
            }
        } else {
            out.push(ch);
            last_space = false;
        }
    }
    out
}

fn wrap_inline_md(text: &str, marker: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let lead = if text.starts_with(' ') { " " } else { "" };
    let trail = if text.ends_with(' ') { " " } else { "" };
    let core = text.trim();
    if core.is_empty() {
        return if !lead.is_empty() || !trail.is_empty() {
            " ".to_string()
        } else {
            String::new()
        };
    }
    format!("{lead}{marker}{core}{marker}{trail}")
}

struct HtmlMdConverter {
    root_buf: String,
    frames: Vec<(String, String, String)>,
    list_stack: Vec<(bool, usize)>,
    table_stack: Vec<Vec<Vec<String>>>,
    skip_depth: usize,
    pre_depth: usize,
    cell_depth: usize,
}

impl HtmlMdConverter {
    fn new() -> Self {
        Self {
            root_buf: String::new(),
            frames: Vec::new(),
            list_stack: Vec::new(),
            table_stack: Vec::new(),
            skip_depth: 0,
            pre_depth: 0,
            cell_depth: 0,
        }
    }

    fn write(&mut self, text: &str) {
        if text.is_empty() {
            return;
        }
        if let Some(top) = self.frames.last_mut() {
            top.2.push_str(text);
        } else {
            self.root_buf.push_str(text);
        }
    }

    fn push_frame(&mut self, tag: &str, meta: String) {
        self.frames.push((tag.to_string(), meta, String::new()));
    }

    fn pop_until(&mut self, target: &str) -> Option<(String, String)> {
        let idx = self.frames.iter().rposition(|f| f.0 == target)?;
        while self.frames.len() - 1 > idx {
            let (_, _, orphan) = self.frames.pop().unwrap();
            self.write(&orphan);
        }
        let (_, meta, buf) = self.frames.pop().unwrap();
        Some((meta, buf))
    }

    fn on_start(&mut self, tag: &str, attrs: &HashMap<String, String>) {
        if matches!(tag, "head" | "style" | "script" | "noscript" | "title" | "svg") {
            self.skip_depth += 1;
            return;
        }
        if self.skip_depth > 0 {
            return;
        }
        if tag == "pre" {
            self.pre_depth += 1;
            self.push_frame("pre", String::new());
            return;
        }
        if self.pre_depth > 0 {
            return;
        }
        match tag {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => self.push_frame(tag, tag[1..].to_string()),
            "p" | "section" | "article" | "header" | "footer" | "aside" | "main" | "figure"
            | "figcaption" => self.write(if self.cell_depth > 0 { " " } else { "\n\n" }),
            "div" | "dt" | "dd" | "br" => self.write(if self.cell_depth > 0 { " " } else { "\n" }),
            "hr" if self.cell_depth == 0 => self.write("\n\n---\n\n"),
            "blockquote" => self.push_frame("blockquote", String::new()),
            "ul" => {
                if self.list_stack.is_empty() && self.cell_depth == 0 {
                    self.write("\n\n");
                }
                self.list_stack.push((false, 0));
            }
            "ol" => {
                if self.list_stack.is_empty() && self.cell_depth == 0 {
                    self.write("\n\n");
                }
                let start = attrs
                    .get("start")
                    .and_then(|s| s.parse::<usize>().ok())
                    .map(|v| v.saturating_sub(1))
                    .unwrap_or(0);
                self.list_stack.push((true, start));
            }
            "li" => self.push_frame("li", String::new()),
            "table" => self.table_stack.push(Vec::new()),
            "tr" => {
                if let Some(tbl) = self.table_stack.last_mut() {
                    tbl.push(Vec::new());
                }
            }
            "th" | "td" => {
                self.cell_depth += 1;
                self.push_frame(tag, String::new());
            }
            "strong" | "b" | "em" | "i" | "del" | "s" | "code" => {
                self.push_frame(tag, String::new());
            }
            "a" => {
                let href = attrs
                    .get("href")
                    .cloned()
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                self.push_frame("a", href);
            }
            _ => {}
        }
    }

    fn on_end(&mut self, tag: &str) {
        if matches!(tag, "head" | "style" | "script" | "noscript" | "title" | "svg") {
            self.skip_depth = self.skip_depth.saturating_sub(1);
            return;
        }
        if self.skip_depth > 0 {
            return;
        }
        if tag == "pre" {
            self.pre_depth = self.pre_depth.saturating_sub(1);
            if let Some((_, body)) = self.pop_until("pre") {
                let cleaned = body.trim_matches(|c| c == '\r' || c == '\n');
                if !cleaned.is_empty() {
                    self.write(&format!("\n\n```\n{cleaned}\n```\n\n"));
                }
            }
            return;
        }
        if self.pre_depth > 0 {
            return;
        }
        match tag {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                if let Some((lvl_str, body)) = self.pop_until(tag) {
                    let lvl = lvl_str.parse::<usize>().unwrap_or(1).clamp(1, 6);
                    let clean = collapse_ws(&body).trim().to_string();
                    if !clean.is_empty() {
                        if self.cell_depth > 0 {
                            self.write(&format!("**{clean}** "));
                        } else {
                            let hashes = "#".repeat(lvl);
                            self.write(&format!("\n\n{hashes} {clean}\n\n"));
                        }
                    }
                }
            }
            "p" | "section" | "article" | "header" | "footer" | "aside" | "main" | "figure"
            | "figcaption" => self.write(if self.cell_depth > 0 { " " } else { "\n\n" }),
            "div" | "dt" | "dd" => self.write(if self.cell_depth > 0 { " " } else { "\n" }),
            "blockquote" => {
                if let Some((_, body)) = self.pop_until("blockquote") {
                    let lines: Vec<&str> = body.trim().lines().map(|l| l.trim()).collect();
                    if lines.iter().any(|l| !l.is_empty()) {
                        let quoted: Vec<String> = lines
                            .iter()
                            .map(|l| if l.is_empty() { ">".to_string() } else { format!("> {l}") })
                            .collect();
                        self.write(&format!("\n\n{}\n\n", quoted.join("\n")));
                    }
                }
            }
            "ul" | "ol" => {
                self.list_stack.pop();
                if self.list_stack.is_empty() && self.cell_depth == 0 {
                    self.write("\n\n");
                }
            }
            "li" => {
                if let Some((_, body)) = self.pop_until("li") {
                    let lines: Vec<String> = body
                        .trim()
                        .lines()
                        .map(|l| l.trim_end().to_string())
                        .filter(|l| !l.trim().is_empty())
                        .collect();
                    if !lines.is_empty() {
                        let depth = self.list_stack.len().saturating_sub(1);
                        let indent = "  ".repeat(depth);
                        let marker = if let Some(top) = self.list_stack.last_mut() {
                            if top.0 {
                                top.1 += 1;
                                format!("{}. ", top.1)
                            } else {
                                "- ".to_string()
                            }
                        } else {
                            "- ".to_string()
                        };
                        let first = lines[0].trim_start();
                        let mut block = format!("\n{indent}{marker}{first}");
                        for extra in lines.iter().skip(1) {
                            if extra.starts_with("  ") {
                                block.push('\n');
                                block.push_str(extra);
                            } else {
                                block.push_str(&format!("\n{indent}  {extra}"));
                            }
                        }
                        self.write(&block);
                    }
                }
            }
            "th" | "td" => {
                self.cell_depth = self.cell_depth.saturating_sub(1);
                if let Some((_, body)) = self.pop_until(tag) {
                    let cell = collapse_ws(&body).trim().replace('|', "\\|");
                    if let Some(tbl) = self.table_stack.last_mut() {
                        if tbl.is_empty() {
                            tbl.push(Vec::new());
                        }
                        tbl.last_mut().unwrap().push(cell);
                    } else if !cell.is_empty() {
                        self.write(&format!("{cell} "));
                    }
                }
            }
            "table" => {
                if let Some(rows_raw) = self.table_stack.pop() {
                    let rows: Vec<Vec<String>> =
                        rows_raw.into_iter().filter(|r| !r.is_empty()).collect();
                    if !rows.is_empty() {
                        let col_count = rows.iter().map(|r| r.len()).max().unwrap_or(0);
                        let mut md_rows = Vec::new();
                        for (idx, row) in rows.iter().enumerate() {
                            let mut cells = row.clone();
                            while cells.len() < col_count {
                                cells.push(String::new());
                            }
                            md_rows.push(format!("| {} |", cells.join(" | ")));
                            if idx == 0 {
                                let sep = vec!["---"; col_count].join(" | ");
                                md_rows.push(format!("| {sep} |"));
                            }
                        }
                        self.write(&format!("\n\n{}\n\n", md_rows.join("\n")));
                    }
                }
            }
            "strong" | "b" => {
                if let Some((_, body)) = self.pop_until(tag) {
                    self.write(&wrap_inline_md(&body, "**"));
                }
            }
            "em" | "i" => {
                if let Some((_, body)) = self.pop_until(tag) {
                    self.write(&wrap_inline_md(&body, "*"));
                }
            }
            "del" | "s" => {
                if let Some((_, body)) = self.pop_until(tag) {
                    self.write(&wrap_inline_md(&body, "~~"));
                }
            }
            "code" => {
                if let Some((_, body)) = self.pop_until("code") {
                    let lead = if body.starts_with(' ') { " " } else { "" };
                    let trail = if body.ends_with(' ') { " " } else { "" };
                    let core = body.trim();
                    if !core.is_empty() {
                        let fence = if core.contains('`') { "``" } else { "`" };
                        let pad = if fence == "``" { " " } else { "" };
                        self.write(&format!("{lead}{fence}{pad}{core}{pad}{fence}{trail}"));
                    }
                }
            }
            "a" => {
                if let Some((href, body)) = self.pop_until("a") {
                    let core = body.trim();
                    let low = href.to_ascii_lowercase();
                    let allowed = low.starts_with("http://")
                        || low.starts_with("https://")
                        || low.starts_with("mailto:");
                    if !core.is_empty() && allowed {
                        let lead = if body.starts_with(' ') { " " } else { "" };
                        let trail = if body.ends_with(' ') { " " } else { "" };
                        self.write(&format!("{lead}[{core}]({href}){trail}"));
                    } else {
                        self.write(&body);
                    }
                }
            }
            _ => {}
        }
    }

    fn on_text(&mut self, raw: &str) {
        if self.skip_depth > 0 || raw.is_empty() {
            return;
        }
        let decoded = decode_html_entities(raw);
        if self.pre_depth > 0 {
            self.write(&decoded);
        } else {
            self.write(&collapse_ws(&decoded));
        }
    }

    fn feed(&mut self, html: &str) {
        let mut pos = 0;
        let len = html.len();
        while pos < len {
            let Some(lt_rel) = html[pos..].find('<') else {
                self.on_text(&html[pos..]);
                break;
            };
            if lt_rel > 0 {
                self.on_text(&html[pos..pos + lt_rel]);
            }
            let tag_start = pos + lt_rel;
            let rest = &html[tag_start..];
            if rest.starts_with("<!--") {
                if let Some(end_c) = rest.find("-->") {
                    pos = tag_start + end_c + 3;
                    continue;
                }
                break;
            }
            if rest.starts_with("<![CDATA[") {
                if let Some(end_cd) = rest.find("]]>") {
                    self.on_text(&rest[9..end_cd]);
                    pos = tag_start + end_cd + 3;
                    continue;
                }
                break;
            }
            let Some(gt_rel) = rest.find('>') else {
                break;
            };
            let inner = rest[1..gt_rel].trim();
            pos = tag_start + gt_rel + 1;

            if inner.is_empty() || inner.starts_with('!') || inner.starts_with('?') {
                continue;
            }
            if let Some(closing) = inner.strip_prefix('/') {
                let tag = closing
                    .split_whitespace()
                    .next()
                    .unwrap_or("")
                    .rsplit(':')
                    .next()
                    .unwrap_or("")
                    .to_ascii_lowercase();
                self.on_end(&tag);
            } else {
                let self_closing = inner.ends_with('/');
                let body = inner.trim_end_matches('/').trim();
                let mut split_at = body.len();
                for (i, ch) in body.char_indices() {
                    if ch.is_whitespace() {
                        split_at = i;
                        break;
                    }
                }
                let tag = body[..split_at]
                    .rsplit(':')
                    .next()
                    .unwrap_or(&body[..split_at])
                    .to_ascii_lowercase();
                let attrs = parse_tag_attrs(&body[split_at..]);
                self.on_start(&tag, &attrs);
                if self_closing && !matches!(tag.as_str(), "br" | "hr" | "img" | "meta" | "link") {
                    self.on_end(&tag);
                }
            }
        }
    }

    fn finish(mut self) -> String {
        while let Some((_, _, buf)) = self.frames.pop() {
            self.root_buf.push_str(&buf);
        }
        let mut out_lines: Vec<String> = Vec::new();
        let mut blank_run = 0usize;
        let mut in_code = false;

        for line in self.root_buf.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("```") {
                in_code = !in_code;
                blank_run = 0;
                out_lines.push(trimmed.to_string());
                continue;
            }
            if in_code {
                out_lines.push(line.trim_end().to_string());
                continue;
            }
            if trimmed.is_empty() {
                blank_run += 1;
                if blank_run <= 1 {
                    out_lines.push(String::new());
                }
            } else {
                blank_run = 0;
                let mut clean = line.trim_end().to_string();
                if !(clean.starts_with("  ")
                    || clean.starts_with('\t')
                    || clean.starts_with("- ")
                    || clean.starts_with("> ")
                    || clean.starts_with('|'))
                {
                    clean = clean.trim_start_matches(' ').to_string();
                }
                out_lines.push(clean);
            }
        }
        out_lines.join("\n").trim().to_string()
    }
}

pub fn html_to_markdown(html: &str) -> String {
    let mut conv = HtmlMdConverter::new();
    conv.feed(html);
    conv.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_html_structures_to_markdown() {
        let html = r#"
        <html><head><title>SkipMe</title><style>body{}</style></head>
        <body>
          <h1>Chapter One</h1>
          <p>Hello <strong>world</strong> &amp; <em>friends</em> with <code>x = 1</code>.</p>
          <blockquote><p>Quoted insight</p></blockquote>
          <ul><li>First</li><li>Second</li></ul>
          <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
          <p>Visit <a href="https://example.com">Site</a></p>
        </body></html>"#;
        let md = html_to_markdown(html);
        assert!(!md.contains("SkipMe"));
        assert!(md.contains("# Chapter One"));
        assert!(md.contains("Hello **world** & *friends* with `x = 1`."));
        assert!(md.contains("> Quoted insight"));
        assert!(md.contains("- First\n- Second"));
        assert!(md.contains("| A | B |\n| --- | --- |\n| 1 | 2 |"));
        assert!(md.contains("[Site](https://example.com)"));
    }
}
