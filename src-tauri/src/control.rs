//! A Unix socket in the runtime directory: `oma-ai toggle` writes one word to
//! the running daemon, or starts it (opening at once) when none is running.
//! The CLI path never loads Tauri, so a key press costs a few milliseconds.

use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};

/// `$XDG_RUNTIME_DIR/oma-ai`: private to the user and kept in RAM, so
/// screenshots written here never reach the disk.
pub fn runtime_dir() -> PathBuf {
    let base = std::env::var_os("XDG_RUNTIME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("oma-ai");
    if std::fs::create_dir_all(&dir).is_ok() {
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    }
    dir
}

pub fn socket_path() -> PathBuf {
    runtime_dir().join("oma-ai.sock")
}

/// Env var a freshly started daemon reads to open the overlay right away.
pub const OPEN_ON_START: &str = "OMA_AI_OPEN_ON_START";

pub fn send(cmd: &str) -> i32 {
    if let Ok(mut s) = UnixStream::connect(socket_path()) {
        return match writeln!(s, "{cmd}") {
            Ok(()) => 0,
            Err(e) => {
                eprintln!("oma-ai: {e}");
                1
            }
        };
    }
    if cmd == "close" || cmd == "quit" {
        return 0;
    }
    // A tap with no daemon starts it without opening; the next double tap works.
    let open_now = cmd != "tap";
    let exe = std::env::current_exe().unwrap_or_else(|_| "oma-ai".into());
    let mut command = Command::new(exe);
    command.arg("daemon");
    if open_now {
        command.env(OPEN_ON_START, "1");
    }
    let spawned = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn();
    match spawned {
        Ok(_) => 0,
        Err(e) => {
            eprintln!("oma-ai: could not start the daemon: {e}");
            1
        }
    }
}

/// Binds the socket and calls `handle` with each command on its own thread.
/// Fails if another daemon already answers on it.
pub fn listen(handle: impl Fn(&str) + Send + 'static) -> std::io::Result<()> {
    let path = socket_path();
    if UnixStream::connect(&path).is_ok() {
        return Err(std::io::Error::new(
            std::io::ErrorKind::AddrInUse,
            "oma-ai is already running",
        ));
    }
    let _ = std::fs::remove_file(&path); // stale, from a daemon that died
    let listener = UnixListener::bind(&path)?;
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let mut line = String::new();
            if BufReader::new(stream).read_line(&mut line).is_ok() {
                handle(line.trim());
            }
        }
    });
    Ok(())
}
