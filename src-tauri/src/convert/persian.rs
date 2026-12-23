use unicode_normalization::UnicodeNormalization;

const PERSIAN_MARKERS: &[char] = &[
    '\u{067e}', '\u{0686}', '\u{0698}', '\u{06af}', '\u{06a9}', '\u{06cc}', '\u{200c}',
];

/// Normalizes Arabic Presentation Forms (e.g. from legacy PDF/EPUB fonts)
/// and unifies Arabic Yeh/Kaf to Persian ی/ک when Persian text is detected.
pub fn normalize_persian_markdown(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        let code = ch as u32;
        if (0xFB50..=0xFDFF).contains(&code) || (0xFE70..=0xFEFF).contains(&code) {
            for norm in ch.nfkc() {
                out.push(norm);
            }
        } else {
            out.push(ch);
        }
    }
    if out.chars().any(|c| PERSIAN_MARKERS.contains(&c)) {
        out = out
            .replace('\u{064a}', "\u{06cc}")
            .replace('\u{0643}', "\u{06a9}");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_presentation_forms_and_persian_ye_kaf() {
        let input = "\u{FEDF}\u{FEAE}\u{FB94}\u{064a}\u{0643}";
        let out = normalize_persian_markdown(input);
        assert!(out.contains('ی'));
        assert!(out.contains('ک'));
        assert!(!out.contains('\u{064a}'));
        assert!(!out.contains('\u{0643}'));
    }

    #[test]
    fn preserves_pure_english_text() {
        let input = "# Hello World\n\nCode: `fn main() {}`";
        assert_eq!(normalize_persian_markdown(input), input);
    }
}
