//! Exports (event logs, missions, diagnostics) land in the Downloads folder:
//! webview downloads are not dependable across `WebKitGTK`, `WebView2` and
//! `WKWebView`.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::error::{Error, Result};

/// A file name every desktop OS accepts (no `\ / : * ? " < > |`, no control
/// characters, no trailing dots or spaces, not a reserved Windows device name).
pub fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_control() || "\\/:*?\"<>|".contains(c) {
                '-'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']);
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit());
    match trimmed {
        "" => "export.txt".into(),
        t if reserved => format!("_{t}"),
        t => t.into(),
    }
}

/// `dir/name`, or `dir/stem (2).ext` … when that exists.
fn unique(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s, format!(".{e}")),
        _ => (name, String::new()),
    };
    (2..10_000)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

/// Writes `text` to the Downloads folder and returns the full path.
#[allow(clippy::needless_pass_by_value)] // Tauri hands the handle over by value.
#[tauri::command]
pub fn files_save_text(app: AppHandle, name: &str, text: &str) -> Result<String> {
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|e| Error::Other(e.to_string()))?;
    std::fs::create_dir_all(&dir).map_err(|e| Error::Other(e.to_string()))?;
    let path = unique(&dir, &safe_name(name));
    std::fs::write(&path, text).map_err(|e| Error::Other(e.to_string()))?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_safe_on_windows() {
        assert_eq!(safe_name("UAV 1: log?.tsv"), "UAV 1- log-.tsv");
        assert_eq!(safe_name("a/b\\c"), "a-b-c");
        assert_eq!(safe_name("con.txt"), "_con.txt");
        assert_eq!(safe_name("COM3"), "_COM3");
        assert_eq!(safe_name("mission. "), "mission");
        assert_eq!(safe_name("   "), "export.txt");
    }

    #[test]
    fn existing_files_get_a_number() {
        let dir = std::env::temp_dir().join(format!("ugcs-files-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("log.csv"), "x").unwrap();
        assert_eq!(unique(&dir, "log.csv"), dir.join("log (2).csv"));
        let _ = std::fs::remove_dir_all(dir);
    }
}
