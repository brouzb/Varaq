use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::Path;

use crate::convert::html_md::{decode_html_bytes, find_attr_in_xml_tag, html_to_markdown};
use crate::convert::persian::normalize_persian_markdown;
use crate::convert::ConvertOutcome;

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h1), Some(h2)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h1 << 4) | h2);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn norm_zip_join(base_dir: &str, href: &str) -> String {
    let clean = href.split('#').next().unwrap_or(href);
    let clean = clean.split('?').next().unwrap_or(clean).trim();
    let decoded = percent_decode(clean).replace('\\', "/");
    let combined = if base_dir.is_empty() || decoded.starts_with('/') {
        decoded
    } else {
        format!("{base_dir}/{decoded}")
    };
    let mut parts: Vec<&str> = Vec::new();
    for seg in combined.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            parts.pop();
        } else {
            parts.push(seg);
        }
    }
    parts.join("/")
}

fn has_content_drm(archive: &mut zip::ZipArchive<fs::File>, map: &HashMap<String, String>) -> bool {
    let Some(enc_name) = map.get("meta-inf/encryption.xml") else {
        return false;
    };
    let Ok(mut f) = archive.by_name(enc_name) else {
        return false;
    };
    let mut buf = Vec::new();
    if f.read_to_end(&mut buf).is_err() {
        return false;
    }
    let lower = decode_html_bytes(&buf).to_ascii_lowercase();
    if !lower.contains("encrypteddata") {
        return false;
    }

    let font_obf_1 = format!("{}{}", "idpf", ".org/2008/embedding");
    let font_obf_2 = format!("{}{}", "adobe", ".com/pdf/enc#rc");

    for chunk in lower.split("encrypteddata").skip(1) {
        let end = chunk.find("</").unwrap_or(chunk.len());
        let seg = &chunk[..end];
        if seg.contains(&font_obf_1) || seg.contains(&font_obf_2) {
            continue;
        }
        if seg.contains(".xhtml")
            || seg.contains(".html")
            || seg.contains(".htm")
            || seg.contains(".xml")
            || seg.contains(".opf")
            || !seg.contains("uri=")
        {
            return true;
        }
    }
    false
}

pub fn convert_epub_to_markdown(epub_path: &Path) -> Result<String, ConvertOutcome> {
    let file = fs::File::open(epub_path).map_err(|e| ConvertOutcome::Error(e.to_string()))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|_| ConvertOutcome::Skip("Invalid EPUB archive".to_string()))?;

    let mut names: Vec<String> = Vec::with_capacity(archive.len());
    let mut map: HashMap<String, String> = HashMap::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if let Ok(name_cow) = entry.name() {
                let n = name_cow.into_owned();
                map.insert(n.replace('\\', "/").to_ascii_lowercase(), n.clone());
                names.push(n);
            }
        }
    }

    if has_content_drm(&mut archive, &map) {
        return Err(ConvertOutcome::Skip("Skipped (DRM-protected)".to_string()));
    }

    let mut opf_member: Option<String> = None;
    if let Some(c_name) = map.get("meta-inf/container.xml").cloned() {
        if let Ok(mut cf) = archive.by_name(&c_name) {
            let mut cbuf = Vec::new();
            if cf.read_to_end(&mut cbuf).is_ok() {
                let cxml = decode_html_bytes(&cbuf);
                for attrs in find_attr_in_xml_tag(&cxml, "rootfile") {
                    if let Some(fp) = attrs.get("full-path") {
                        let key = fp
                            .trim()
                            .replace('\\', "/")
                            .trim_start_matches('/')
                            .to_ascii_lowercase();
                        if let Some(real) = map.get(&key) {
                            opf_member = Some(real.clone());
                            break;
                        }
                    }
                }
            }
        }
    }
    if opf_member.is_none() {
        let mut sorted = names.clone();
        sorted.sort();
        opf_member = sorted
            .into_iter()
            .find(|n| n.to_ascii_lowercase().ends_with(".opf"));
    }

    let mut doc_members: Vec<String> = Vec::new();
    if let Some(opf_name) = opf_member {
        let opf_norm = opf_name.replace('\\', "/");
        let opf_dir = opf_norm.rfind('/').map(|idx| &opf_norm[..idx]).unwrap_or("");
        if let Ok(mut of) = archive.by_name(&opf_name) {
            let mut obuf = Vec::new();
            if of.read_to_end(&mut obuf).is_ok() {
                let oxml = decode_html_bytes(&obuf);
                let mut manifest: HashMap<String, (String, String)> = HashMap::new();
                for attrs in find_attr_in_xml_tag(&oxml, "item") {
                    if let (Some(id), Some(href)) = (attrs.get("id"), attrs.get("href")) {
                        let mtype = attrs
                            .get("media-type")
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default();
                        manifest.insert(id.clone(), (href.clone(), mtype));
                    }
                }
                let mut seen_m: HashSet<String> = HashSet::new();
                for attrs in find_attr_in_xml_tag(&oxml, "itemref") {
                    if let Some(idref) = attrs.get("idref") {
                        if let Some((href, mtype)) = manifest.get(idref) {
                            let hlow = href.split('#').next().unwrap_or(href).to_ascii_lowercase();
                            if mtype.contains("html")
                                || hlow.ends_with(".xhtml")
                                || hlow.ends_with(".html")
                                || hlow.ends_with(".htm")
                            {
                                let joined = norm_zip_join(opf_dir, href).to_ascii_lowercase();
                                if let Some(real) = map.get(&joined) {
                                    if seen_m.insert(real.clone()) {
                                        doc_members.push(real.clone());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if doc_members.is_empty() {
        let mut sorted = names;
        sorted.sort();
        doc_members = sorted
            .into_iter()
            .filter(|n| {
                let l = n.to_ascii_lowercase();
                l.ends_with(".xhtml") || l.ends_with(".html") || l.ends_with(".htm")
            })
            .collect();
    }

    let mut sections: Vec<String> = Vec::new();
    for member in doc_members {
        if let Ok(mut mf) = archive.by_name(&member) {
            let mut mbuf = Vec::new();
            if mf.read_to_end(&mut mbuf).is_ok() {
                let chunk = html_to_markdown(&decode_html_bytes(&mbuf));
                if !chunk.is_empty() {
                    sections.push(chunk);
                }
            }
        }
    }

    if sections.is_empty() {
        return Err(ConvertOutcome::Skip(
            "Skipped (No readable text)".to_string(),
        ));
    }
    Ok(normalize_persian_markdown(&sections.join("\n\n---\n\n")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::convert::convert_one_to_disk;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn converts_epub_in_spine_order_and_protects_existing_md() {
        let dir = std::env::temp_dir().join(format!("varaq_epub_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("book.epub");

        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                br#"<package><manifest>
                  <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
                  <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
                </manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/ch1.xhtml", opts).unwrap();
            zw.write_all("<html><body><h1>فصل اول</h1><p>متن نمونه</p></body></html>".as_bytes())
                .unwrap();

            zw.start_file("OEBPS/ch2.xhtml", opts).unwrap();
            zw.write_all(b"<html><body><h2>Chapter 2</h2><p>Second part</p></body></html>")
                .unwrap();

            zw.finish().unwrap();
        }

        let evt1 = convert_one_to_disk(&epub_path, false);
        assert_eq!(evt1.status, "ok");
        assert!(evt1.can_edit);
        let md_path = dir.join("book.md");
        let md_content = fs::read_to_string(&md_path).unwrap();
        assert!(md_content.find("# فصل اول").unwrap() < md_content.find("## Chapter 2").unwrap());

        fs::write(&md_path, "# My Custom Notes").unwrap();
        let evt2 = convert_one_to_disk(&epub_path, false);
        assert_eq!(evt2.status, "exists");
        assert!(evt2.can_edit);
        assert_eq!(fs::read_to_string(&md_path).unwrap(), "# My Custom Notes");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_drm_protected_epub() {
        let dir = std::env::temp_dir().join(format!("varaq_drm_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("locked.epub");
        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();
            zw.start_file("META-INF/encryption.xml", opts).unwrap();
            zw.write_all(
                br#"<encryption><EncryptedData><EncryptionMethod Algorithm="[http://www.w3.org/2001/04/xmlenc#aes128-cbc](http://www.w3.org/2001/04/xmlenc#aes128-cbc)"/><CipherData><CipherReference URI="OEBPS/ch1.xhtml"/></CipherData></EncryptedData></encryption>"#,
            )
            .unwrap();
            zw.finish().unwrap();
        }
        let evt = convert_one_to_disk(&epub_path, true);
        assert_eq!(evt.status, "skip");
        assert!(evt.detail.contains("DRM"));
        let _ = fs::remove_dir_all(&dir);
    }
}
