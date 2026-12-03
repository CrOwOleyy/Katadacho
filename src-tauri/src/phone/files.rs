//! Safe names and paths for files that come from a phone. Nothing here trusts the name it is given.

use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};

const FALLBACK_NAME: &str = "file";
/// Longest file name kept, in bytes. Well under the 255 bytes most file systems accept.
const MAX_NAME_BYTES: usize = 120;
/// How many `name (2).ext` variants are tried before giving up.
const MAX_COPIES: u32 = 999;
const RESERVED_CHARS: &[char] = &['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
/// Windows refuses these as file names, with or without an extension.
const RESERVED_WINDOWS_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1",
    "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Decodes a percent-encoded UTF-8 header value. Invalid sequences are kept as they are.
pub fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let pair = std::str::from_utf8(&bytes[index + 1..index + 3]).ok();
            if let Some(value) = pair.and_then(|hex| u8::from_str_radix(hex, 16).ok()) {
                decoded.push(value);
                index += 3;
                continue;
            }
        }
        decoded.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

/// Percent-encodes text for a header value, keeping only letters, digits and `-._~`.
pub fn percent_encode(raw: &str) -> String {
    let mut encoded = String::with_capacity(raw.len());
    for byte in raw.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

/// Turns any text into a file name that is safe to create: no folders, no reserved characters, no
/// reserved Windows names, and a bounded length. The extension is kept when there is one.
pub fn sanitize_name(raw: &str) -> String {
    // Keep only the last path component, whatever separator the sender used.
    let last = raw.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = last.chars().filter(|c| !c.is_control() && !RESERVED_CHARS.contains(c)).collect();
    let trimmed = cleaned.trim_matches(|c: char| c == '.' || c.is_whitespace());
    if trimmed.is_empty() {
        return FALLBACK_NAME.to_string();
    }

    let (stem, extension) = split_extension(trimmed);
    let stem = if RESERVED_WINDOWS_NAMES.iter().any(|reserved| stem.eq_ignore_ascii_case(reserved)) {
        format!("_{stem}")
    } else {
        stem.to_string()
    };
    shorten(&stem, extension)
}

/// Splits `photo.final.png` into (`photo.final`, `.png`). A leading dot is not an extension.
fn split_extension(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(dot) if dot > 0 => name.split_at(dot),
        _ => (name, ""),
    }
}

/// Cuts the stem so the whole name fits, always on a character boundary.
fn shorten(stem: &str, extension: &str) -> String {
    // A very long extension is not worth keeping.
    let extension = if extension.len() > 16 { "" } else { extension };
    let room = MAX_NAME_BYTES.saturating_sub(extension.len()).max(1);
    let mut end = stem.len().min(room);
    while !stem.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}{extension}", stem[..end].trim_end())
}

/// Creates a new file in `dir` named after `name`, adding ` (2)`, ` (3)` and so on when the name is
/// taken. The file is created atomically, so two uploads can never write to the same file.
pub fn create_unique(dir: &Path, name: &str) -> io::Result<(PathBuf, File)> {
    fs::create_dir_all(dir)?;
    let name = sanitize_name(name);
    let (stem, extension) = split_extension(&name);
    for copy in 1..=MAX_COPIES {
        let candidate = if copy == 1 { name.clone() } else { format!("{stem} ({copy}){extension}") };
        let path = dir.join(&candidate);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => return Ok((path, file)),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    }
    Err(io::Error::new(io::ErrorKind::AlreadyExists, "too many files with the same name"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("katadacho-phone-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn keeps_a_normal_name() {
        assert_eq!(sanitize_name("holiday photo.final.png"), "holiday photo.final.png");
    }

    #[test]
    fn drops_folders_from_either_separator() {
        assert_eq!(sanitize_name("../../Windows/System32/evil.dll"), "evil.dll");
        assert_eq!(sanitize_name("C:\\Users\\me\\secret.txt"), "secret.txt");
    }

    #[test]
    fn removes_reserved_and_control_characters() {
        assert_eq!(sanitize_name("a<b>c:d\"e|f?g*h\n.txt"), "abcdefgh.txt");
    }

    #[test]
    fn falls_back_when_nothing_is_left() {
        assert_eq!(sanitize_name(""), "file");
        assert_eq!(sanitize_name("..."), "file");
        assert_eq!(sanitize_name("  /  "), "file");
    }

    #[test]
    fn trailing_dots_and_spaces_are_removed() {
        assert_eq!(sanitize_name("report. . "), "report");
    }

    #[test]
    fn reserved_windows_names_are_prefixed() {
        assert_eq!(sanitize_name("CON"), "_CON");
        assert_eq!(sanitize_name("nul.txt"), "_nul.txt");
        assert_eq!(sanitize_name("com1.log"), "_com1.log");
        assert_eq!(sanitize_name("console.txt"), "console.txt");
    }

    #[test]
    fn long_names_are_cut_but_keep_their_extension() {
        let name = sanitize_name(&format!("{}.jpg", "a".repeat(400)));
        assert!(name.len() <= MAX_NAME_BYTES);
        assert!(name.ends_with(".jpg"));
    }

    #[test]
    fn long_names_are_cut_on_a_character_boundary() {
        let name = sanitize_name(&format!("{}.png", "é".repeat(200)));
        assert!(name.len() <= MAX_NAME_BYTES);
        assert!(name.ends_with(".png"));
    }

    #[test]
    fn a_leading_dot_is_not_an_extension() {
        assert_eq!(sanitize_name(".gitignore"), "gitignore");
    }

    #[test]
    fn percent_decoding_handles_unicode_and_bad_input() {
        assert_eq!(percent_decode("caf%C3%A9%20noir.txt"), "café noir.txt");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("bad%zzescape"), "bad%zzescape");
        assert_eq!(percent_decode("end%2"), "end%2");
    }

    #[test]
    fn percent_encoding_round_trips() {
        for name in ["café noir (2).txt", "日本語.png", "a+b&c=d.txt", "plain-name_1.jpg"] {
            assert_eq!(percent_decode(&percent_encode(name)), name);
        }
        assert_eq!(percent_encode("a b"), "a%20b");
        assert!(!percent_encode("../x\r\n").contains(['/', '\r', '\n']));
    }

    #[test]
    fn never_overwrites_an_existing_file() {
        let dir = scratch("unique");
        let (first, _) = create_unique(&dir, "photo.png").unwrap();
        let (second, _) = create_unique(&dir, "photo.png").unwrap();
        let (third, _) = create_unique(&dir, "photo.png").unwrap();
        assert_eq!(first.file_name().unwrap(), "photo.png");
        assert_eq!(second.file_name().unwrap(), "photo (2).png");
        assert_eq!(third.file_name().unwrap(), "photo (3).png");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn created_files_stay_inside_the_folder() {
        let dir = scratch("inside");
        let (path, _) = create_unique(&dir, "../../escape.txt").unwrap();
        assert_eq!(path.parent().unwrap(), dir);
        let _ = fs::remove_dir_all(&dir);
    }
}
