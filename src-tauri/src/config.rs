//! ~/.config/glance/config.toml. Every key is optional.

use std::path::{Path, PathBuf};

use serde::Deserialize;

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(default)]
pub struct Config {
    /// Model alias or id passed to `claude --model`.
    pub model: String,
    /// Where "Save note" writes its daily markdown files.
    pub notes_dir: PathBuf,
    /// "Search web" opens this followed by the selected text, URL-encoded.
    pub search_url: String,
    /// Two Right Ctrl taps within this many milliseconds open Glance.
    pub double_tap_ms: u64,
}

impl Default for Config {
    fn default() -> Self {
        let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
        Config {
            model: "sonnet".into(),
            notes_dir: home.join("Documents/Glance"),
            search_url: "https://www.google.com/search?q=".into(),
            double_tap_ms: 400,
        }
    }
}

pub fn path() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("glance/config.toml")
}

pub fn load_from(path: &Path) -> Config {
    let mut c: Config = std::fs::read_to_string(path)
        .ok()
        .and_then(|t| toml::from_str(&t).map_err(|e| eprintln!("glance: {}: {e}", path.display())).ok())
        .unwrap_or_default();
    // Allow "~/Notes" in the file.
    if let Ok(rest) = c.notes_dir.strip_prefix("~") {
        if let Some(home) = dirs::home_dir() {
            c.notes_dir = home.join(rest);
        }
    }
    c
}

pub fn load() -> Config {
    load_from(&path())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_fill_what_the_file_leaves_out() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("c.toml");
        std::fs::write(&f, "model = \"haiku\"\nnotes_dir = \"~/Notes\"\n").unwrap();
        let c = load_from(&f);
        assert_eq!(c.model, "haiku");
        assert!(c.notes_dir.ends_with("Notes") && c.notes_dir.is_absolute());
        assert_eq!(c.search_url, Config::default().search_url);
        assert_eq!(load_from(&dir.path().join("missing.toml")), Config::default());
    }
}
