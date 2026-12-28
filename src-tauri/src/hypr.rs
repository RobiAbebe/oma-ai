//! What Hyprland knows: the focused monitor, and the windows on it (for
//! click-to-select-a-window).

use serde::{Deserialize, Serialize};
use std::process::Command;

#[derive(Debug, Clone, Deserialize)]
pub struct Workspace {
    /// Absent (0) for an empty special-workspace slot.
    #[serde(default)]
    pub id: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Monitor {
    pub id: i64,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub scale: f64,
    #[serde(default)]
    pub transform: i32,
    #[serde(default)]
    pub focused: bool,
    pub active_workspace: Workspace,
    pub special_workspace: Option<Workspace>,
}

impl Monitor {
    /// Size in layout (logical) pixels, as windows and the overlay see it.
    pub fn logical_size(&self) -> (f64, f64) {
        let (w, h) = if self.transform % 2 == 1 {
            (self.height, self.width)
        } else {
            (self.width, self.height)
        };
        let s = if self.scale > 0.0 { self.scale } else { 1.0 };
        (w as f64 / s, h as f64 / s)
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Client {
    pub at: [i32; 2],
    pub size: [i32; 2],
    pub workspace: Workspace,
    #[serde(default = "yes")]
    pub mapped: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub floating: bool,
    #[serde(default)]
    pub focus_history_id: i64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub class: String,
}

fn yes() -> bool {
    true
}

/// A window's box relative to the monitor, in logical pixels.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct WindowBox {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub title: String,
    pub class: String,
}

fn hyprctl_json(what: &str) -> Option<serde_json::Value> {
    let out = Command::new("hyprctl").args([what, "-j"]).output().ok()?;
    serde_json::from_slice(&out.stdout).ok()
}

pub fn pick_focused(monitors: Vec<Monitor>) -> Option<Monitor> {
    let first = monitors.first().cloned();
    monitors.into_iter().find(|m| m.focused).or(first)
}

pub fn focused_monitor() -> Option<Monitor> {
    let v = hyprctl_json("monitors")?;
    pick_focused(serde_json::from_value(v).ok()?)
}

/// Visible windows on the monitor, topmost first: a special workspace shown
/// over the monitor, then floating windows, then by how recently focused.
pub fn windows_on(mon: &Monitor, clients: Vec<Client>) -> Vec<WindowBox> {
    let special = mon.special_workspace.as_ref().map(|w| w.id).filter(|id| *id != 0);
    let mut shown: Vec<Client> = clients
        .into_iter()
        .filter(|c| c.mapped && !c.hidden)
        .filter(|c| c.workspace.id == mon.active_workspace.id || Some(c.workspace.id) == special)
        .collect();
    shown.sort_by_key(|c| (Some(c.workspace.id) != special, !c.floating, c.focus_history_id));
    shown
        .into_iter()
        .map(|c| WindowBox {
            x: (c.at[0] - mon.x) as f64,
            y: (c.at[1] - mon.y) as f64,
            w: c.size[0] as f64,
            h: c.size[1] as f64,
            title: c.title,
            class: c.class,
        })
        .collect()
}

pub fn windows(mon: &Monitor) -> Vec<WindowBox> {
    hyprctl_json("clients")
        .and_then(|v| serde_json::from_value(v).ok())
        .map(|clients| windows_on(mon, clients))
        .unwrap_or_default()
}

/// Hyprland's window rounding, so the overlay's cards match the desktop.
pub fn rounding() -> i64 {
    Command::new("hyprctl")
        .args(["getoption", "decoration:rounding", "-j"])
        .output()
        .ok()
        .and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok())
        .and_then(|v| v.get("int").and_then(|i| i.as_i64()))
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor(json: &str) -> Monitor {
        serde_json::from_str(json).unwrap()
    }

    const MON: &str = r#"{"id":1,"name":"DP-1","x":1920,"y":0,"width":3840,"height":2160,
        "scale":2.0,"transform":0,"focused":true,"activeWorkspace":{"id":3},
        "specialWorkspace":{"address":"","type":"","name":""}}"#;

    #[test]
    fn logical_size_divides_by_scale_and_swaps_when_rotated() {
        let mut m = monitor(MON);
        assert_eq!(m.logical_size(), (1920.0, 1080.0));
        m.transform = 1;
        assert_eq!(m.logical_size(), (1080.0, 1920.0));
    }

    #[test]
    fn picks_the_focused_monitor() {
        let a = monitor(&MON.replace("\"focused\":true", "\"focused\":false").replace("DP-1", "HDMI-A-1"));
        let b = monitor(MON);
        assert_eq!(pick_focused(vec![a, b]).unwrap().name, "DP-1");
    }

    #[test]
    fn windows_are_local_visible_and_floating_first() {
        let m = monitor(MON);
        let clients: Vec<Client> = serde_json::from_str(
            r#"[
            {"at":[1930,10],"size":[900,1000],"workspace":{"id":3},"floating":false,"focusHistoryID":0,"title":"tiled","class":"a"},
            {"at":[2400,300],"size":[400,300],"workspace":{"id":3},"floating":true,"focusHistoryID":2,"title":"float","class":"b"},
            {"at":[0,0],"size":[100,100],"workspace":{"id":5},"title":"other ws","class":"c"},
            {"at":[1930,10],"size":[100,100],"workspace":{"id":3},"hidden":true,"title":"hidden","class":"d"}
        ]"#,
        )
        .unwrap();
        let w = windows_on(&m, clients);
        assert_eq!(w.iter().map(|w| w.title.as_str()).collect::<Vec<_>>(), ["float", "tiled"]);
        assert_eq!((w[1].x, w[1].y), (10.0, 10.0));
    }
}
