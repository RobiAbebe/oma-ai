# Glance

**Double-tap Right Ctrl** anywhere on your Omarchy desktop: the screen freezes, you select anything, and Claude tells you about it.

- **Drag** a rectangle (resize it from its handles, drag inside to move it), or **click** a window to select it.
- **Type a question**, or press Enter with nothing selected to ask about the whole screen. Follow-ups keep the conversation.
- **Quick actions**: Explain, Translate, Copy text (local OCR), Search (opens the browser), Save (appends the image and conversation to `~/Documents/Glance/YYYY-MM-DD.md`).
- **Esc** clears the selection, or closes Glance.

Claude runs through the **Claude Code CLI** (`claude`), on your own subscription: no API key. Each open starts one `claude -p` process with no tools, MCP servers, settings or hooks, so it can only look at what you selected and answer. Screenshots stay in `$XDG_RUNTIME_DIR/glance` (RAM) and are dropped when Glance closes; nothing is sent until you ask.

## Install

```sh
npm install
bin/install        # build, install to ~/.local/bin/glance, bind Right Ctrl, autostart
```

Needs `gtk-layer-shell` (`sudo pacman -S gtk-layer-shell`) for a blink-free overlay above everything; without it Glance falls back to a fullscreen window.

## Commands

```sh
glance daemon      # the resident overlay (started at login)
glance tap         # what each Right Ctrl tap runs; two quick taps toggle
glance toggle      # open or close at once
glance open | close | quit
```

## Config

`~/.config/glance/config.toml`, every key optional:

```toml
model = "sonnet"                                 # passed to `claude --model` (haiku is faster)
notes_dir = "~/Documents/Glance"
search_url = "https://www.google.com/search?q="
double_tap_ms = 400                              # how quick the two Right Ctrl taps must be
```

## Develop

```sh
bin/test           # Rust tests, typecheck, UI tests
npm run tauri dev  # then: target/debug/glance toggle
```

## Layout

```
src-tauri/src/lib.rs       daemon: open/close flow, commands, shot:// protocol
src-tauri/src/control.rs   the socket `glance toggle` talks to
src-tauri/src/capture.rs   grim screenshots, crops, tesseract OCR
src-tauri/src/claude.rs    the Claude CLI process and its stream-json
src-tauri/src/layer.rs     layer-shell overlay (loaded at run time)
src-tauri/src/hypr.rs      focused monitor and windows from hyprctl
src/Overlay.tsx            the overlay UI; Selection, AnswerCard, AskBar
```
