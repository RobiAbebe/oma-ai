//! Shows the overlay as a Wayland layer-shell surface on the overlay layer,
//! above every window (fullscreen video included), with the keyboard to
//! itself. libgtk-layer-shell is loaded at run time: without it Glance falls
//! back to an ordinary fullscreen window.

use std::ffi::{CString, c_char, c_int, c_void};
use std::sync::OnceLock;

use glib::translate::ToGlibPtr;
use gtk::prelude::*;
use libloading::Library;

const LAYER_OVERLAY: c_int = 3;
const KEYBOARD_EXCLUSIVE: c_int = 1;

fn library() -> Option<&'static Library> {
    static LIB: OnceLock<Option<Library>> = OnceLock::new();
    LIB.get_or_init(|| unsafe { Library::new("libgtk-layer-shell.so.0").ok() }).as_ref()
}

/// Turns the window into a full-screen overlay layer surface. Must run on
/// the GTK thread before the window is first shown. Returns false (and
/// changes nothing) when layer shell is unavailable.
pub fn make_overlay(win: &gtk::ApplicationWindow) -> bool {
    let Some(lib) = library() else { return false };
    unsafe {
        type IsSupported = unsafe extern "C" fn() -> c_int;
        type WinFn = unsafe extern "C" fn(*mut c_void);
        type WinInt = unsafe extern "C" fn(*mut c_void, c_int);
        type WinIntInt = unsafe extern "C" fn(*mut c_void, c_int, c_int);
        type WinStr = unsafe extern "C" fn(*mut c_void, *const c_char);

        let Ok(is_supported) = lib.get::<IsSupported>(b"gtk_layer_is_supported\0") else { return false };
        if is_supported() == 0 {
            return false;
        }
        let (Ok(init), Ok(set_layer), Ok(set_anchor), Ok(set_zone), Ok(set_ns)) = (
            lib.get::<WinFn>(b"gtk_layer_init_for_window\0"),
            lib.get::<WinInt>(b"gtk_layer_set_layer\0"),
            lib.get::<WinIntInt>(b"gtk_layer_set_anchor\0"),
            lib.get::<WinInt>(b"gtk_layer_set_exclusive_zone\0"),
            lib.get::<WinStr>(b"gtk_layer_set_namespace\0"),
        ) else {
            return false;
        };

        // Layer shell must be set up on a window that is not yet realized.
        if win.is_realized() {
            win.unrealize();
        }
        let gtk_win: *mut gtk::ffi::GtkWindow = win.upcast_ref::<gtk::Window>().to_glib_none().0;
        let w = gtk_win as *mut c_void;
        init(w);
        set_layer(w, LAYER_OVERLAY);
        for edge in 0..4 {
            set_anchor(w, edge, 1);
        }
        set_zone(w, -1); // cover panels and bars too
        let ns = CString::new("glance").unwrap();
        set_ns(w, ns.as_ptr());
        if let Ok(set_kb) = lib.get::<WinInt>(b"gtk_layer_set_keyboard_mode\0") {
            set_kb(w, KEYBOARD_EXCLUSIVE);
        } else if let Ok(set_kb) = lib.get::<WinInt>(b"gtk_layer_set_keyboard_interactivity\0") {
            set_kb(w, 1);
        }
    }
    true
}
