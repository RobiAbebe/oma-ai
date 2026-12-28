// `oma-ai` runs the resident overlay; `oma-ai toggle|open|close` controls it.
fn main() {
    let arg = std::env::args().nth(1);
    match arg.as_deref() {
        None | Some("daemon") => oma_ai_lib::run(),
        Some(cmd @ ("tap" | "toggle" | "open" | "close" | "quit")) => std::process::exit(oma_ai_lib::control::send(cmd)),
        Some("--version" | "-V") => println!("oma-ai {}", env!("CARGO_PKG_VERSION")),
        _ => {
            eprintln!("usage: oma-ai [daemon | tap | toggle | open | close | quit]");
            std::process::exit(2);
        }
    }
}
