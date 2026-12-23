use std::fs::{self, File};
use std::io::Read;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::Path;

use crate::convert::cmap_repair::repair_pdf_cmaps_to_temp;
use crate::convert::persian::normalize_persian_markdown;
use crate::convert::ConvertOutcome;

/// Defensive size ceiling to protect against pathological PDFs / memory spikes.
const MAX_PDF_BYTES: u64 = 100 * 1024 * 1024;

fn has_pdf_header(path: &Path) -> Result<bool, std::io::Error> {
    let mut f = File::open(path)?;
    let mut buf = [0u8; 1024];
    let n = f.read(&mut buf)?;
    Ok(buf[..n].windows(5).any(|w| w == b"%PDF-"))
}

fn tidy_markdown_spacing(raw: &str) -> String {
    let mut out_lines: Vec<&str> = Vec::new();
    let mut blank_run = 0usize;
    for line in raw.lines() {
        let trimmed_end = line.trim_end();
        if trimmed_end.trim().is_empty() {
            blank_run += 1;
            if blank_run <= 1 {
                out_lines.push("");
            }
        } else {
            blank_run = 0;
            out_lines.push(trimmed_end);
        }
    }
    out_lines.join("\n").trim().to_string()
}

fn count_replacement_chars(s: &str) -> usize {
    s.chars().filter(|&c| c == '\u{FFFD}').count()
}

fn run_inspector_guarded(path: &Path) -> Result<pdf_inspector::PdfProcessResult, ConvertOutcome> {
    let guarded = catch_unwind(AssertUnwindSafe(|| pdf_inspector::process_pdf(path)));
    match guarded {
        Ok(Ok(res)) => Ok(res),
        Ok(Err(err)) => Err(ConvertOutcome::Error(err.to_string())),
        Err(_) => Err(ConvertOutcome::Error(
            "PDF parser encountered a malformed structure".to_string(),
        )),
    }
}

pub fn convert_pdf_to_markdown(pdf_path: &Path) -> Result<String, ConvertOutcome> {
    let meta = fs::metadata(pdf_path).map_err(|e| ConvertOutcome::Error(e.to_string()))?;
    if meta.len() == 0 {
        return Err(ConvertOutcome::Skip("Skipped (Empty file)".to_string()));
    }
    if meta.len() > MAX_PDF_BYTES {
        return Err(ConvertOutcome::Skip(
            "Skipped (PDF exceeds 100 MB safety limit)".to_string(),
        ));
    }

    match has_pdf_header(pdf_path) {
        Ok(true) => {}
        Ok(false) => {
            return Err(ConvertOutcome::Skip(
                "Skipped (Invalid PDF header)".to_string(),
            ));
        }
        Err(e) => return Err(ConvertOutcome::Error(e.to_string())),
    }

    let result = run_inspector_guarded(pdf_path)?;
    let mut best_md = result
        .markdown
        .as_deref()
        .map(|m| tidy_markdown_spacing(&normalize_persian_markdown(m)))
        .filter(|m| !m.is_empty());

    // Fast path: only invoke ToUnicode CMap repair if U+FFFD or CMap gaps occurred.
    let orig_fffd = best_md.as_deref().map(count_replacement_chars).unwrap_or(0);
    if orig_fffd > 0 || !result.cmap_gaps.is_empty() {
        if let Some(repaired_tmp) = repair_pdf_cmaps_to_temp(pdf_path) {
            let repaired_res = run_inspector_guarded(&repaired_tmp);
            let _ = fs::remove_file(&repaired_tmp);
            if let Ok(rep) = repaired_res {
                if let Some(rep_md) = rep
                    .markdown
                    .as_deref()
                    .map(|m| tidy_markdown_spacing(&normalize_persian_markdown(m)))
                    .filter(|m| !m.is_empty())
                {
                    let rep_fffd = count_replacement_chars(&rep_md);
                    if best_md.is_none() || rep_fffd < orig_fffd {
                        best_md = Some(rep_md);
                    }
                }
            }
        }
    }

    if let Some(md) = best_md {
        return Ok(md);
    }

    Err(ConvertOutcome::Skip(format!(
        "Skipped ({:?}, {} pages — no extractable text layer)",
        result.pdf_type, result.page_count
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_pdf_header_cleanly() {
        let p = std::env::temp_dir().join(format!("varaq_bad_pdf_{}.pdf", std::process::id()));
        fs::write(&p, b"not a real pdf payload").unwrap();
        let res = convert_pdf_to_markdown(&p);
        let _ = fs::remove_file(&p);
        assert!(matches!(res, Err(ConvertOutcome::Skip(msg)) if msg.contains("Invalid PDF")));
    }

    #[test]
    fn collapses_excessive_blank_lines() {
        let raw = "# Title\n\n\n\nParagraph   \n\n\nEnd  ";
        assert_eq!(tidy_markdown_spacing(raw), "# Title\n\nParagraph\n\nEnd");
    }
}
