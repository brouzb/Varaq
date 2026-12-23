use lopdf::{Dictionary, Document, Object, ObjectId};
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

fn extract_hex_tokens(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'<' && (i + 1 >= bytes.len() || bytes[i + 1] != b'<') {
            if let Some(end_rel) = s[i + 1..].find('>') {
                let raw = &s[i + 1..i + 1 + end_rel];
                let clean: String = raw
                    .chars()
                    .filter(|c| c.is_ascii_hexdigit())
                    .collect();
                if !clean.is_empty() {
                    out.push(clean.to_ascii_uppercase());
                }
                i += end_rel + 2;
                continue;
            }
        }
        i += 1;
    }
    out
}

fn increment_hex_unicode(base_hex: &str, offset: u16) -> Option<String> {
    if offset == 0 {
        return Some(base_hex.to_string());
    }
    let len = base_hex.len();
    if len == 0 || len % 2 != 0 {
        return None;
    }
    if len <= 4 {
        let base = u16::from_str_radix(base_hex, 16).ok()?;
        let val = base.checked_add(offset)?;
        return Some(format!("{val:0width$X}", width = len.max(2)));
    }
    let prefix = &base_hex[..len - 4];
    let tail = u16::from_str_radix(&base_hex[len - 4..], 16).ok()?;
    let val = tail.checked_add(offset)?;
    Some(format!("{prefix}{val:04X}"))
}

fn parse_cid_hex(hex: &str) -> Option<(u16, usize)> {
    if hex.is_empty() || hex.len() > 4 {
        return None;
    }
    let val = u16::from_str_radix(hex, 16).ok()?;
    Some((val, hex.len()))
}

fn extract_codespace_block(cmap: &str) -> String {
    if let Some(start) = cmap.find("begincodespacerange") {
        let line_start = cmap[..start].rfind('\n').map(|p| p + 1).unwrap_or(0);
        if let Some(end_rel) = cmap[start..].find("endcodespacerange") {
            let end = start + end_rel + "endcodespacerange".len();
            return cmap[line_start..end].trim().to_string();
        }
    }
    "1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange".to_string()
}

/// Checks if a ToUnicode CMap contains overlapping `beginbfrange` definitions
/// (common in HBR Press / Calibre / Qt PDFs) and flattens all mappings into
/// strictly sorted, non-overlapping `beginbfchar` blocks.
pub fn flatten_overlapping_cmap(cmap: &str) -> Option<String> {
    if !cmap.contains("begincmap") || !cmap.contains("beginbfrange") {
        return None;
    }

    let mut ranges: Vec<(u16, u16)> = Vec::new();
    let mut range_map: BTreeMap<u16, String> = BTreeMap::new();
    let mut char_map: BTreeMap<u16, String> = BTreeMap::new();
    let mut max_src_hex_len: usize = 4;

    // 1. Parse all beginbfrange .. endbfrange blocks
    let mut search_pos = 0;
    while let Some(rel) = cmap[search_pos..].find("beginbfrange") {
        let block_start = search_pos + rel + "beginbfrange".len();
        let Some(end_rel) = cmap[block_start..].find("endbfrange") else {
            break;
        };
        let block = &cmap[block_start..block_start + end_rel];
        search_pos = block_start + end_rel + "endbfrange".len();

        let bytes = block.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            let Some(lt1_rel) = block[i..].find('<') else {
                break;
            };
            let p1 = i + lt1_rel;
            let Some(gt1_rel) = block[p1 + 1..].find('>') else {
                break;
            };
            let start_hex: String = block[p1 + 1..p1 + 1 + gt1_rel]
                .chars()
                .filter(|c| c.is_ascii_hexdigit())
                .collect();
            i = p1 + 1 + gt1_rel + 1;

            let Some(lt2_rel) = block[i..].find('<') else {
                break;
            };
            let p2 = i + lt2_rel;
            let Some(gt2_rel) = block[p2 + 1..].find('>') else {
                break;
            };
            let end_hex: String = block[p2 + 1..p2 + 1 + gt2_rel]
                .chars()
                .filter(|c| c.is_ascii_hexdigit())
                .collect();
            i = p2 + 1 + gt2_rel + 1;

            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }

            let parsed_bounds = parse_cid_hex(&start_hex).zip(parse_cid_hex(&end_hex));
            if bytes[i] == b'[' {
                let Some(br_end_rel) = block[i + 1..].find(']') else {
                    break;
                };
                let arr_slice = &block[i + 1..i + 1 + br_end_rel];
                i += br_end_rel + 2;
                if let Some(((s_cid, s_len), (e_cid, _))) = parsed_bounds {
                    if e_cid >= s_cid && (e_cid - s_cid) <= 4096 {
                        max_src_hex_len = max_src_hex_len.max(s_len);
                        ranges.push((s_cid, e_cid));
                        for (idx, dst) in extract_hex_tokens(arr_slice).into_iter().enumerate() {
                            if let Some(code) = s_cid.checked_add(idx as u16) {
                                if code <= e_cid {
                                    range_map.insert(code, dst);
                                }
                            }
                        }
                    }
                }
            } else if bytes[i] == b'<' {
                let Some(gt3_rel) = block[i + 1..].find('>') else {
                    break;
                };
                let dst_hex: String = block[i + 1..i + 1 + gt3_rel]
                    .chars()
                    .filter(|c| c.is_ascii_hexdigit())
                    .collect::<String>()
                    .to_ascii_uppercase();
                i += gt3_rel + 2;

                if let Some(((s_cid, s_len), (e_cid, _))) = parsed_bounds {
                    if e_cid >= s_cid && (e_cid - s_cid) <= 4096 && !dst_hex.is_empty() {
                        max_src_hex_len = max_src_hex_len.max(s_len);
                        ranges.push((s_cid, e_cid));
                        for code in s_cid..=e_cid {
                            if let Some(mapped) = increment_hex_unicode(&dst_hex, code - s_cid) {
                                range_map.insert(code, mapped);
                            }
                        }
                    }
                }
            } else {
                i += 1;
            }
        }
    }

    // Detect if any two bfranges overlap (the exact trigger for the shadowing bug)
    ranges.sort_unstable();
    let mut has_overlap = false;
    let mut max_end: Option<u16> = None;
    for (s, e) in &ranges {
        if let Some(prev_end) = max_end {
            if *s <= prev_end {
                has_overlap = true;
                break;
            }
        }
        max_end = Some(max_end.map_or(*e, |m| m.max(*e)));
    }
    if !has_overlap {
        return None;
    }

    // 2. Parse all beginbfchar .. endbfchar blocks (explicit bfchar entries take precedence)
    let mut c_pos = 0;
    while let Some(rel) = cmap[c_pos..].find("beginbfchar") {
        let block_start = c_pos + rel + "beginbfchar".len();
        let Some(end_rel) = cmap[block_start..].find("endbfchar") else {
            break;
        };
        let block = &cmap[block_start..block_start + end_rel];
        c_pos = block_start + end_rel + "endbfchar".len();

        let tokens = extract_hex_tokens(block);
        for pair in tokens.chunks_exact(2) {
            if let Some((cid, s_len)) = parse_cid_hex(&pair[0]) {
                max_src_hex_len = max_src_hex_len.max(s_len);
                char_map.insert(cid, pair[1].clone());
            }
        }
    }

    let mut merged = range_map;
    for (k, v) in char_map {
        merged.insert(k, v);
    }
    if merged.is_empty() {
        return None;
    }

    // 3. Emit clean, strictly sorted, non-overlapping beginbfchar chunks (<=100 per block per PDF spec)
    let src_width = if max_src_hex_len <= 2 { 2 } else { 4 };
    let codespace = extract_codespace_block(cmap);
    let mut out = String::with_capacity(merged.len() * 18 + 256);
    out.push_str("/CIDInit /ProcSet findresource begin\n");
    out.push_str("12 dict begin\n");
    out.push_str("begincmap\n");
    out.push_str("/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n");
    out.push_str("/CMapName /Adobe-Identity-UCS def\n");
    out.push_str("/CMapType 2 def\n");
    out.push_str(&codespace);
    out.push('\n');

    let entries: Vec<(u16, String)> = merged.into_iter().collect();
    for chunk in entries.chunks(100) {
        out.push_str(&format!("{} beginbfchar\n", chunk.len()));
        for (cid, dst) in chunk {
            out.push_str(&format!("<{cid:0src_width$X}> <{dst}>\n"));
        }
        out.push_str("endbfchar\n");
    }

    out.push_str("endcmap\n");
    out.push_str("CMapName currentdict /CMap defineresource pop\n");
    out.push_str("end\nend\n");
    Some(out)
}

fn collect_tounicode_refs_in_dict(dict: &Dictionary, out: &mut HashSet<ObjectId>) {
    if let Ok(Object::Reference(id)) = dict.get(b"ToUnicode") {
        out.insert(*id);
    }
    for (_, val) in dict.iter() {
        if let Object::Dictionary(sub) = val {
            collect_tounicode_refs_in_dict(sub, out);
        }
    }
}

/// Repairs overlapping ToUnicode CMap ranges in a PDF and writes a temporary
/// repaired copy if any CMap needed flattening. Caller must remove the temp file.
pub fn repair_pdf_cmaps_to_temp(pdf_path: &Path) -> Option<PathBuf> {
    let mut doc = Document::load(pdf_path).ok()?;

    let mut tounicode_ids: HashSet<ObjectId> = HashSet::new();
    for obj in doc.objects.values() {
        match obj {
            Object::Dictionary(d) => collect_tounicode_refs_in_dict(d, &mut tounicode_ids),
            Object::Stream(s) => collect_tounicode_refs_in_dict(&s.dict, &mut tounicode_ids),
            _ => {}
        }
    }

    let mut repaired_any = false;
    let candidate_ids: Vec<ObjectId> = if !tounicode_ids.is_empty() {
        tounicode_ids.into_iter().collect()
    } else {
        doc.objects
            .iter()
            .filter_map(|(id, obj)| match obj {
                Object::Stream(s) if s.content.len() < 262_144 => Some(*id),
                _ => None,
            })
            .collect()
    };

    for id in candidate_ids {
        if let Some(Object::Stream(stream)) = doc.objects.get_mut(&id) {
            let Ok(plain_bytes) = stream.decompressed_content() else {
                continue;
            };
            if plain_bytes.len() > 512_000 {
                continue;
            }
            let text: String = plain_bytes.iter().map(|&b| b as char).collect();
            if let Some(rebuilt) = flatten_overlapping_cmap(&text) {
                stream.set_plain_content(rebuilt.into_bytes());
                let _ = stream.compress();
                repaired_any = true;
            }
        }
    }

    if !repaired_any {
        return None;
    }

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = std::env::temp_dir().join(format!(
        "varaq_cmap_fix_{}_{}.pdf",
        std::process::id(),
        stamp
    ));
    if doc.save(&tmp_path).is_ok() {
        Some(tmp_path)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flattens_hbr_overlapping_bfranges_recovering_g_p_q_z() {
        let cmap = r#"
/CIDInit /ProcSet findresource begin
begincmap
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
2 beginbfchar
<0003> <0020>
<0044> <0061>
endbfchar
6 beginbfrange
<0044> <005D> <0061>
<0044> <0053> <0061>
<0048> <004C> <0065>
<0048> <0049> <0065>
<0051> <0053> <006E>
<0051> <0052> <006E>
endbfrange
endcmap
end
"#;
        let rebuilt = flatten_overlapping_cmap(cmap).expect("should detect overlap and flatten");
        assert!(rebuilt.contains("<004A> <0067>"), "must recover 'g'");
        assert!(rebuilt.contains("<0053> <0070>"), "must recover 'p'");
        assert!(rebuilt.contains("<0054> <0071>"), "must recover 'q'");
        assert!(rebuilt.contains("<005D> <007A>"), "must recover 'z'");
        assert!(!rebuilt.contains("beginbfrange"), "must emit non-overlapping bfchar");
    }

    #[test]
    fn skips_clean_non_overlapping_cmap() {
        let clean = "begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n2 beginbfrange\n<0013> <001C> <0030>\n<0044> <005D> <0061>\nendbfrange\nendcmap";
        assert!(flatten_overlapping_cmap(clean).is_none());
    }
}
