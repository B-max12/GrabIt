use std::fs;
use std::path::PathBuf;

fn main() {
    // Ensure the sidecar path referenced by tauri.conf.json ("externalBin": ["binaries/grabit-host"])
    // exists on clean checkouts so `cargo build --bin grabit-host` and `cargo test` can bootstrap
    // before `scripts/prepare-host.mjs` copies the compiled sidecar into place.
    if let Ok(target) = std::env::var("TARGET") {
        let ext = if target.contains("windows") { ".exe" } else { "" };
        let sidecar = PathBuf::from("binaries").join(format!("grabit-host-{}{}", target, ext));
        if !sidecar.exists() {
            if let Some(parent) = sidecar.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::write(&sidecar, b"");
        }
    }

    tauri_build::build()
}
