//! Oma AI: double-tap Right Ctrl, select anything on screen, ask Claude.
//!
//! A resident daemon keeps one hidden, transparent overlay window. On `open`
//! it captures the focused monitor, hands the screenshot to the web UI
//! through the `shot://` protocol, starts a warm Claude CLI process, and
//! shows the overlay at once (the live screen shows through until the frozen
//! copy paints).

pub mod capture;
pub mod claude;
pub mod config;
pub mod control;
pub mod hypr;
mod layer;
pub mod notes;
pub mod theme;

use std::io::Write;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use capture::PxRect;
use claude::Brain;
use config::Config;
use hypr::WindowBox;
use image::RgbaImage;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

const WINDOW: &str = "overlay";

struct Shot {
    session: u64,
    png: Arc<Vec<u8>>,
    decoded: OnceLock<Result<RgbaImage, String>>,
}

impl Shot {
    fn image(&self) -> Result<&RgbaImage, String> {
        self.decoded
            .get_or_init(|| capture::decode(&self.png))
            .as_ref()
            .map_err(Clone::clone)
    }
}

pub struct OmaAi {
    app: AppHandle,
    open: AtomicBool,
    session: AtomicU64,
    shown: AtomicU64,
    last_tap: Mutex<Option<Instant>>,
    layer: bool,
    shot: Mutex<Option<Arc<Shot>>>,
    brain: Mutex<Option<Brain>>,
    config: Mutex<Config>,
}

type G<'a> = State<'a, Arc<OmaAi>>;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenInfo {
    session: u64,
    /// Screenshot size in physical pixels.
    width: u32,
    height: u32,
    windows: Vec<WindowBox>,
    theme: theme::Theme,
}

/// Width and height from a PNG's header, without decoding it.
fn png_size(png: &[u8]) -> (u32, u32) {
    let be = |i: usize| png.get(i..i + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]])).unwrap_or(0);
    (be(16), be(20))
}

fn log(msg: &str) {
    eprintln!("oma-ai: {msg}");
}

fn notify(msg: &str) {
    log(msg);
    let _ = Command::new("notify-send").args(["-a", "Oma AI", "Oma AI", msg]).spawn();
}

fn current_theme() -> theme::Theme {
    let mut t = theme::load(&dirs::home_dir().unwrap_or_default());
    t.radius = hypr::rounding();
    t
}

impl OmaAi {
    /// Right Ctrl taps: two within the double-tap window toggle the overlay.
    fn tap(self: &Arc<Self>) {
        let window = Duration::from_millis(self.config.lock().unwrap().double_tap_ms);
        let mut last = self.last_tap.lock().unwrap();
        let now = Instant::now();
        if is_double_tap(*last, now, window) {
            *last = None;
            drop(last);
            self.toggle();
        } else {
            *last = Some(now);
        }
    }

    fn toggle(self: &Arc<Self>) {
        if self.open.load(Ordering::SeqCst) {
            self.close();
        } else {
            self.open();
        }
    }

    fn open(self: &Arc<Self>) {
        if self.open.swap(true, Ordering::SeqCst) {
            return;
        }
        let t0 = std::time::Instant::now();
        let config = config::load();
        *self.config.lock().unwrap() = config.clone();

        let Some(mon) = hypr::focused_monitor() else {
            self.open.store(false, Ordering::SeqCst);
            return notify("Could not find the focused monitor (is Hyprland running?)");
        };
        let png = match capture::grab(&mon.name) {
            Ok(p) => p,
            Err(e) => {
                self.open.store(false, Ordering::SeqCst);
                return notify(&format!("Screenshot failed: {e}"));
            }
        };
        let session = self.session.fetch_add(1, Ordering::SeqCst) + 1;
        let (width, height) = png_size(&png);
        log(&format!("open #{session}: {} {width}x{height} captured in {:?}", mon.name, t0.elapsed()));
        let shot = Arc::new(Shot { session, png: Arc::new(png), decoded: OnceLock::new() });
        *self.shot.lock().unwrap() = Some(shot.clone());
        // Decode now, while the user is still drawing, so crops are instant.
        std::thread::spawn(move || {
            let _ = shot.image();
        });
        self.start_brain(session, &config.model);

        let info = OpenInfo { session, width, height, windows: hypr::windows(&mon), theme: current_theme() };
        let _ = self.app.emit("oma-ai://open", info);

        // Shown at once: the window is transparent, so until the frozen
        // screenshot paints, the live (identical) screen shows through and
        // nothing blinks.
        self.show(session);
    }

    /// Starts the CLI in the background so the first question finds it ready.
    fn start_brain(self: &Arc<Self>, session: u64, model: &str) {
        *self.brain.lock().unwrap() = None;
        let me = self.clone();
        let model = model.to_string();
        std::thread::spawn(move || {
            let app = me.app.clone();
            let spawned = Brain::spawn(&model, &control::runtime_dir(), session, move |p| {
                let _ = app.emit("oma-ai://claude", p);
            });
            let mut slot = me.brain.lock().unwrap();
            match spawned {
                Ok(b) if me.session.load(Ordering::SeqCst) == session && me.open.load(Ordering::SeqCst) => {
                    // `ask` may have started one already while we were spawning.
                    if slot.is_none() {
                        *slot = Some(b);
                    }
                }
                Ok(_) => {}
                Err(e) => {
                    let _ = me.app.emit("oma-ai://claude", claude::Payload { session, kind: "exit", text: e });
                }
            }
        });
    }

    fn show(&self, session: u64) {
        if self.session.load(Ordering::SeqCst) != session
            || !self.open.load(Ordering::SeqCst)
            || self.shown.swap(session, Ordering::SeqCst) == session
        {
            return;
        }
        if let Some(w) = self.app.get_webview_window(WINDOW) {
            let _ = w.show();
            if !self.layer {
                let _ = w.set_fullscreen(true);
            }
            let _ = w.set_focus();
            // Give the page itself the keyboard, so typing reaches the ask
            // box without a click first.
            let _ = w.with_webview(|wv| {
                use gtk::prelude::WidgetExt;
                wv.inner().grab_focus();
            });
        }
    }

    fn close(&self) {
        if !self.open.swap(false, Ordering::SeqCst) {
            return;
        }
        // Empty the page first, then hide, so the last frame the compositor
        // keeps is a transparent one and the next open never flashes it.
        let _ = self.app.emit("oma-ai://closed", ());
        let app = self.app.clone();
        let session = self.session.load(Ordering::SeqCst);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(80));
            let g = app.state::<Arc<OmaAi>>();
            if !g.open.load(Ordering::SeqCst) && g.session.load(Ordering::SeqCst) == session {
                if let Some(w) = app.get_webview_window(WINDOW) {
                    let _ = w.hide();
                }
            }
        });
        *self.brain.lock().unwrap() = None;
        *self.shot.lock().unwrap() = None;
    }

    fn shot(&self, session: u64) -> Result<Arc<Shot>, String> {
        self.shot
            .lock()
            .unwrap()
            .clone()
            .filter(|s| s.session == session)
            .ok_or_else(|| "This screenshot is gone; open Oma AI again.".to_string())
    }

    fn region_png(&self, session: u64, rect: Option<PxRect>, max_side: Option<u32>) -> Result<Vec<u8>, String> {
        let shot = self.shot(session)?;
        let mut img = capture::crop(shot.image()?, rect);
        if let Some(max) = max_side {
            img = capture::fit(img, max);
        }
        capture::encode_png(&img)
    }
}

fn is_double_tap(last: Option<Instant>, now: Instant, window: Duration) -> bool {
    last.is_some_and(|t| now.duration_since(t) <= window)
}

fn wl_copy(text: &str) -> Result<(), String> {
    let mut child = Command::new("wl-copy")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("wl-copy: {e}"))?;
    child.stdin.take().ok_or("wl-copy: no stdin")?.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    child.wait().map_err(|e| e.to_string())?;
    Ok(())
}

fn url_encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            b' ' => "+".to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[tauri::command]
fn ready(g: G<'_>, session: u64) {
    g.show(session);
}

#[tauri::command]
fn close(g: G<'_>) {
    g.close();
}

/// Sends a question to Claude. With `attach`, the selection (or the whole
/// screen when `rect` is None) goes along as an image.
#[tauri::command]
async fn ask(g: G<'_>, session: u64, question: String, rect: Option<PxRect>, attach: bool) -> Result<(), String> {
    let pngs = if attach { vec![g.region_png(session, rect, Some(capture::MAX_SIDE))?] } else { vec![] };
    let mut slot = g.brain.lock().unwrap();
    if !slot.as_mut().is_some_and(Brain::alive) {
        let model = g.config.lock().unwrap().model.clone();
        let app = g.app.clone();
        *slot = Some(Brain::spawn(&model, &control::runtime_dir(), session, move |p| {
            let _ = app.emit("oma-ai://claude", p);
        })?);
    }
    slot.as_mut().unwrap().ask(&question, &pngs)
}

/// OCR of the selection, put on the clipboard.
#[tauri::command]
async fn copy_text(g: G<'_>, session: u64, rect: Option<PxRect>) -> Result<String, String> {
    let text = capture::ocr(&g.region_png(session, rect, None)?)?;
    if text.is_empty() {
        return Err("No text found in the selection.".into());
    }
    wl_copy(&text)?;
    Ok(text)
}

#[tauri::command]
async fn copy(text: String) -> Result<(), String> {
    wl_copy(&text)
}

#[tauri::command]
async fn search_web(g: G<'_>, session: u64, rect: Option<PxRect>) -> Result<(), String> {
    let text = capture::ocr(&g.region_png(session, rect, None)?)?;
    let query: String = text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(300).collect();
    if query.is_empty() {
        return Err("No text found to search for.".into());
    }
    let url = format!("{}{}", g.config.lock().unwrap().search_url, url_encode(&query));
    Command::new("xdg-open").arg(url).spawn().map_err(|e| format!("xdg-open: {e}"))?;
    g.close();
    Ok(())
}

/// Links in answers open in the browser (the overlay closes); only web links.
#[tauri::command]
fn open_url(g: G<'_>, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened.".into());
    }
    Command::new("xdg-open").arg(url).spawn().map_err(|e| format!("xdg-open: {e}"))?;
    g.close();
    Ok(())
}

#[tauri::command]
async fn save_note(g: G<'_>, session: u64, rect: Option<PxRect>, turns: Vec<notes::Turn>) -> Result<String, String> {
    let png = g.region_png(session, rect, None)?;
    let dir = g.config.lock().unwrap().notes_dir.clone();
    notes::save(&dir, &png, &turns).map(|p| p.display().to_string())
}

pub fn run() {
    if std::os::unix::net::UnixStream::connect(control::socket_path()).is_ok() {
        eprintln!("oma-ai is already running; use `oma-ai toggle`");
        return;
    }

    let app = tauri::Builder::default()
        .register_uri_scheme_protocol("shot", |ctx, _req| {
            let png = ctx
                .app_handle()
                .state::<Arc<OmaAi>>()
                .shot
                .lock()
                .unwrap()
                .as_ref()
                .map(|s| s.png.as_ref().clone())
                .unwrap_or_default();
            tauri::http::Response::builder()
                .header("Content-Type", "image/png")
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*")
                .body(png)
                .unwrap()
        })
        .setup(|app| {
            let win = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::default())
                .title("Oma AI")
                .visible(false)
                .decorations(false)
                .transparent(true)
                .build()?;
            let layer = win.gtk_window().map(|w| layer::make_overlay(&w)).unwrap_or(false);
            if !layer {
                eprintln!("oma-ai: gtk-layer-shell not available; using a fullscreen window");
            }
            let g = Arc::new(OmaAi {
                app: app.handle().clone(),
                open: AtomicBool::new(false),
                session: AtomicU64::new(0),
                shown: AtomicU64::new(0),
                last_tap: Mutex::new(None),
                layer,
                shot: Mutex::new(None),
                brain: Mutex::new(None),
                config: Mutex::new(config::load()),
            });
            app.manage(g.clone());

            let handler = g.clone();
            control::listen(move |cmd| match cmd {
                "tap" => handler.tap(),
                "toggle" => handler.toggle(),
                "open" => handler.open(),
                "close" => handler.close(),
                "quit" => std::process::exit(0),
                _ => {}
            })?;
            if std::env::var_os(control::OPEN_ON_START).is_some() {
                // Give the page a moment to load its listeners first.
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(400));
                    g.open();
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![ready, close, ask, copy_text, copy, search_web, save_note, open_url])
        .build(tauri::generate_context!())
        .expect("error while building oma-ai");

    app.run(|_app, event| {
        // Closing the overlay only hides it; the daemon stays.
        if let RunEvent::ExitRequested { api, code: None, .. } = event {
            api.prevent_exit();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_png_size_from_header() {
        let png = capture::encode_png(&RgbaImage::new(7, 3)).unwrap();
        assert_eq!(png_size(&png), (7, 3));
        assert_eq!(png_size(b"short"), (0, 0));
    }

    #[test]
    fn double_tap_needs_two_taps_close_together() {
        let t = Instant::now();
        let w = Duration::from_millis(400);
        assert!(!is_double_tap(None, t, w));
        assert!(is_double_tap(Some(t), t + Duration::from_millis(250), w));
        assert!(!is_double_tap(Some(t), t + Duration::from_millis(600), w));
    }

    #[test]
    fn url_encodes_queries() {
        assert_eq!(url_encode("a b&c/é"), "a+b%26c%2F%C3%A9");
    }
}
