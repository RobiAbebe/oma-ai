//! "Save note": the selection's image and the conversation, appended to a
//! daily markdown file.

use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct Turn {
    pub role: String,
    pub text: String,
}

pub fn render(time: &DateTime<Local>, image: &str, turns: &[Turn]) -> String {
    let mut s = format!("\n## {}\n\n![screen]({image})\n", time.format("%H:%M"));
    for t in turns {
        if t.role == "user" {
            s.push_str(&format!("\n**Q:** {}\n", t.text.trim()));
        } else {
            s.push_str(&format!("\n{}\n", t.text.trim()));
        }
    }
    s
}

/// Writes the image next to the day's file and appends the entry; returns
/// the markdown file's path.
pub fn save(dir: &Path, png: &[u8], turns: &[Turn]) -> Result<PathBuf, String> {
    let now = Local::now();
    let assets = dir.join("assets");
    std::fs::create_dir_all(&assets).map_err(|e| format!("{}: {e}", assets.display()))?;
    let name = format!("{}.png", now.format("%Y-%m-%d_%H-%M-%S"));
    std::fs::write(assets.join(&name), png).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}.md", now.format("%Y-%m-%d")));
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&file)
        .map_err(|e| format!("{}: {e}", file.display()))?;
    f.write_all(render(&now, &format!("assets/{name}"), turns).as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_image_and_appends_markdown() {
        let dir = tempfile::tempdir().unwrap();
        let turns = vec![
            Turn { role: "user".into(), text: "what is this?".into() },
            Turn { role: "assistant".into(), text: "A cat.\n".into() },
        ];
        let f = save(dir.path(), b"png", &turns).unwrap();
        save(dir.path(), b"png", &[]).unwrap();
        let text = std::fs::read_to_string(f).unwrap();
        assert!(text.contains("**Q:** what is this?\n\nA cat.\n"));
        assert_eq!(text.matches("![screen](assets/").count(), 2);
        assert!(std::fs::read_dir(dir.path().join("assets")).unwrap().count() >= 1);
    }
}
