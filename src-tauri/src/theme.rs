//! The Omarchy palette (adapted from lifeos-core), so the overlay looks like
//! the rest of the desktop. Read on every open, so a theme switch shows up
//! the next time Glance opens.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Theme {
    pub mode: String,
    pub colors: BTreeMap<String, String>,
    pub radius: i64,
}

pub fn fallback() -> Theme {
    let colors = [
        ("accent", "#FFD60A"),
        ("background", "#121212"),
        ("foreground", "#E6E6E6"),
        ("selection", "#2A2A2A"),
        ("red", "#E5545A"),
        ("green", "#57D9A3"),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect();
    Theme { mode: "dark".into(), colors, radius: 0 }
}

pub fn parse(text: &str) -> Theme {
    let mut theme = fallback();
    let mut mode = None;
    let mut found = BTreeMap::new();
    if let Ok(table) = text.parse::<toml::Table>() {
        for (k, v) in table {
            if let Some(s) = v.as_str() {
                if k == "mode" { mode = Some(s.to_string()) } else { found.insert(k, s.to_string()); }
            }
        }
    } else {
        for line in text.lines().map(str::trim).filter(|l| !l.starts_with('#')) {
            let Some((k, v)) = line.split_once('=') else { continue };
            let v = bare_value(v.trim());
            if v.is_empty() { continue }
            if k.trim() == "mode" { mode = Some(v) } else { found.insert(k.trim().to_string(), v); }
        }
    }
    theme.colors.extend(found);
    theme.mode = mode.unwrap_or_else(|| {
        if is_light(theme.colors.get("background").map(String::as_str).unwrap_or("")) { "light".into() } else { "dark".into() }
    });
    theme
}

fn bare_value(v: &str) -> String {
    for q in ['"', '\''] {
        if let Some(rest) = v.strip_prefix(q) {
            return rest.split(q).next().unwrap_or("").to_string();
        }
    }
    v.split_whitespace().next().unwrap_or("").to_string()
}

fn is_light(hex: &str) -> bool {
    let h = hex.trim_start_matches('#');
    if h.len() < 6 || !h.is_ascii() { return false }
    let c = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).unwrap_or(0) as f64;
    0.299 * c(0) + 0.587 * c(2) + 0.114 * c(4) > 140.0
}

pub fn load(home: &Path) -> Theme {
    std::fs::read_to_string(home.join(".local/state/omarchy/current/theme/colors.toml"))
        .map(|t| parse(&t))
        .unwrap_or_else(|_| fallback())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_quoted_and_bare_values() {
        let t = parse("mode = \"light\"\naccent = \"#8fb4de\" # note\n");
        assert_eq!((t.mode.as_str(), t.colors["accent"].as_str()), ("light", "#8fb4de"));
        let t = parse("accent = #112233\nbackground = #fafafa\n");
        assert_eq!((t.mode.as_str(), t.colors["accent"].as_str()), ("light", "#112233"));
        assert!(t.colors.contains_key("foreground"));
    }

    #[test]
    fn missing_file_gives_fallback() {
        assert_eq!(load(tempfile::tempdir().unwrap().path()), fallback());
    }
}
