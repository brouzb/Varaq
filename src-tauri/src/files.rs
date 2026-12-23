use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_MARKDOWN_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedDocument {
    pub path: String,
    pub file_name: String,
    pub dir_path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileError {
    pub code: String,
    pub message: String,
}

impl FileError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

pub fn is_supported_markdown_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "md" | "markdown" | "mdown"
    )
}

pub fn strip_win32_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(s) = path.to_str() {
            if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{stripped}"));
            }
            if let Some(stripped) = s.strip_prefix(r"\\?\") {
                return PathBuf::from(stripped);
            }
        }
    }
    path
}

pub fn extract_cli_file_arg(args: &[String]) -> Option<String> {
    for arg in args.iter().skip(1) {
        let trimmed = arg.trim();
        if trimmed.is_empty() || trimmed.starts_with('-') {
            continue;
        }
        return Some(trimmed.to_string());
    }
    None
}

pub fn canonicalize_existing_markdown(raw_path: &str) -> Result<PathBuf, FileError> {
    let path = PathBuf::from(raw_path.trim());
    if !path.exists() {
        return Err(FileError::new(
            "NOT_FOUND",
            format!("File does not exist: {}", path.display()),
        ));
    }
    if !path.is_file() {
        return Err(FileError::new(
            "NOT_A_FILE",
            "Selected item is not a file.",
        ));
    }
    if !is_supported_markdown_path(&path) {
        return Err(FileError::new(
            "UNSUPPORTED_EXTENSION",
            "Only .md, .markdown, and .mdown files are supported.",
        ));
    }

    let canonical = fs::canonicalize(&path)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;
    Ok(canonical)
}

pub fn read_markdown_document(app: &AppHandle, raw_path: &str) -> Result<OpenedDocument, FileError> {
    let canonical = canonicalize_existing_markdown(raw_path)?;

    let meta = fs::metadata(&canonical)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;
    if meta.len() > MAX_MARKDOWN_BYTES {
        return Err(FileError::new(
            "TOO_LARGE",
            "File exceeds 50 MB viewer limit.",
        ));
    }

    let bytes = fs::read(&canonical)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;

    let content = decode_markdown_bytes(&bytes);

    let parent_dir = canonical
        .parent()
        .ok_or_else(|| FileError::new("READ_ERROR", "Missing parent directory"))?;

    // Narrowly grant Tauri asset protocol read access only to the opened file's folder.
    let _ = app.asset_protocol_scope().allow_directory(parent_dir, true);

    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.md")
        .to_string();

    Ok(OpenedDocument {
        path: canonical.to_string_lossy().into_owned(),
        file_name,
        dir_path: parent_dir.to_string_lossy().into_owned(),
        content,
    })
}

pub fn resolve_relative_markdown_path(
    base_file: &str,
    relative_ref: &str,
) -> Result<String, FileError> {
    let base = Path::new(base_file);
    let base_dir = base
        .parent()
        .ok_or_else(|| FileError::new("READ_ERROR", "Invalid base document path"))?;
    let clean_rel = relative_ref
        .split('#')
        .next()
        .unwrap_or(relative_ref)
        .split('?')
        .next()
        .unwrap_or(relative_ref)
        .replace('/', std::path::MAIN_SEPARATOR_STR);

    let candidate = base_dir.join(clean_rel);
    let canonical = canonicalize_existing_markdown(&candidate.to_string_lossy())?;
    Ok(canonical.to_string_lossy().into_owned())
}

pub fn decode_markdown_bytes(bytes: &[u8]) -> String {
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
    String::from_utf8_lossy(slice).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf8_and_utf16_boms() {
        let utf8_bom = [0xEF, 0xBB, 0xBF, b'#', b' ', b'H', b'i'];
        assert_eq!(decode_markdown_bytes(&utf8_bom), "# Hi");

        let sample = "# سلام MDView";
        let mut le = vec![0xFF, 0xFE];
        for u in sample.encode_utf16() {
            le.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_markdown_bytes(&le), sample);

        let mut be = vec![0xFE, 0xFF];
        for u in sample.encode_utf16() {
            be.extend_from_slice(&u.to_be_bytes());
        }
        assert_eq!(decode_markdown_bytes(&be), sample);
    }

    #[test]
    fn validates_markdown_extensions_case_insensitively() {
        assert!(is_supported_markdown_path(Path::new("readme.md")));
        assert!(is_supported_markdown_path(Path::new("NOTES.MARKDOWN")));
        assert!(is_supported_markdown_path(Path::new("guide.Mdown")));
        assert!(!is_supported_markdown_path(Path::new("evil.exe")));
        assert!(!is_supported_markdown_path(Path::new("notes.txt")));
        assert!(!is_supported_markdown_path(Path::new("noext")));
    }

    #[test]
    fn extracts_first_non_flag_cli_arg() {
        let args = vec![
            "MDView.exe".to_string(),
            "--some-flag".to_string(),
            "D:\\docs\\fa.md".to_string(),
        ];
        assert_eq!(
            extract_cli_file_arg(&args),
            Some("D:\\docs\\fa.md".to_string())
        );
        assert_eq!(
            extract_cli_file_arg(&["MDView.exe".to_string()]),
            None
        );
    }

    #[test]
    fn strips_win32_verbatim_prefix() {
        #[cfg(target_os = "windows")]
        {
            let p = PathBuf::from(r"\\?\D:\docs\fa.md");
            assert_eq!(strip_win32_verbatim_prefix(p), PathBuf::from(r"D:\docs\fa.md"));
            let unc = PathBuf::from(r"\\?\UNC\server\share\fa.md");
            assert_eq!(
                strip_win32_verbatim_prefix(unc),
                PathBuf::from(r"\\server\share\fa.md")
            );
        }
    }
}
