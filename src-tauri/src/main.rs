// `glance` runs the resident overlay; `glance toggle|open|close` controls it.
fn main() {
    let arg = std::env::args().nth(1);
    match arg.as_deref() {
        None | Some("daemon") => glance_lib::run(),
        Some(cmd @ ("tap" | "toggle" | "open" | "close" | "quit")) => std::process::exit(glance_lib::control::send(cmd)),
        Some("--version" | "-V") => println!("glance {}", env!("CARGO_PKG_VERSION")),
        _ => {
            eprintln!("usage: glance [daemon | tap | toggle | open | close | quit]");
            std::process::exit(2);
        }
    }
}
