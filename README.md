# Oma AI

**Double-tap Right Ctrl** anywhere on your Omarchy desktop: the screen freezes, you select anything, and Claude tells you about it. Like "Circle to Search" on a phone, for a Hyprland desktop.

> A community project, not an official Omarchy app.

- **Drag** a rectangle (resize it from its handles, drag inside to move it), or **click** a window to select it.
- **Type a question**, or press Enter with nothing selected to ask about the whole screen. Follow-ups keep the conversation.
- **Quick actions**: Explain, Translate, Copy text (local OCR), Search (opens the browser), Save (appends the image and conversation to `~/Documents/Oma AI/YYYY-MM-DD.md`).
- **Esc** clears the selection, or closes Oma AI.

Claude runs through the **Claude Code CLI** (`claude`), on your own subscription: no API key. Each open starts one `claude -p` process with no tools, MCP servers, settings or hooks, so it can only look at what you selected and answer. Screenshots stay in `$XDG_RUNTIME_DIR/oma-ai` (RAM) and are dropped when Oma AI closes; nothing is sent until you ask.

## Requirements

- [Omarchy](https://omarchy.org) (or Hyprland 0.57+ with its Lua config; see below)
- [Claude Code](https://claude.com/claude-code), logged in (`claude` on your `PATH`)
- `grim`, `tesseract`, `wl-clipboard`, `gtk-layer-shell` (`sudo pacman -S grim tesseract tesseract-data-eng wl-clipboard gtk-layer-shell`)
- To build: Rust, Node.js, and Tauri's Linux dependencies (`webkit2gtk-4.1`)

## Install

```sh
git clone https://github.com/RobiAbebe/oma-ai && cd oma-ai
npm install
bin/install        # build, install to ~/.local/bin/oma-ai, bind Right Ctrl, autostart
```

`bin/install` adds one marked block to `~/.config/hypr/bindings.lua` and one line to `autostart.lua` (backing both up first). On plain Hyprland without Omarchy's Lua helpers, bind Right Ctrl yourself to run `oma-ai tap` on release, and start `oma-ai daemon` at login.

Without `gtk-layer-shell`, Oma AI falls back to a fullscreen window, which can blink on open.

## Commands

```sh
oma-ai daemon      # the resident overlay (started at login)
oma-ai tap         # what each Right Ctrl tap runs; two quick taps toggle
oma-ai toggle      # open or close at once
oma-ai open | close | quit
```

## Config

`~/.config/oma-ai/config.toml`, every key optional:

```toml
model = "sonnet"                                 # passed to `claude --model` (haiku is faster)
notes_dir = "~/Documents/Oma AI"
search_url = "https://www.google.com/search?q="
double_tap_ms = 400                              # how quick the two Right Ctrl taps must be
```

## Develop

```sh
bin/test           # Rust tests, typecheck, UI tests
npm run tauri dev  # then: target/debug/oma-ai toggle
npm run dev        # UI preview in a browser, over a fake desktop:
                   # http://localhost:1420/preview.html?state=answer  (idle, hover, select, answer)
```

## Layout

```
src-tauri/src/lib.rs       daemon: open/close flow, commands, shot:// protocol
src-tauri/src/control.rs   the socket `oma-ai toggle` talks to
src-tauri/src/capture.rs   grim screenshots, crops, tesseract OCR
src-tauri/src/claude.rs    the Claude CLI process and its stream-json
src-tauri/src/layer.rs     layer-shell overlay (loaded at run time)
src-tauri/src/hypr.rs      focused monitor and windows from hyprctl
src/Overlay.tsx            the overlay UI; Selection, AnswerCard, AskBar
```

## License

[MIT](LICENSE). Bundles the [Lexend](https://www.lexend.com) font (SIL Open Font License 1.1).
