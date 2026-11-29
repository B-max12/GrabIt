pub mod authentication;
pub mod bridge;
pub mod bundle;
pub mod host;
pub mod messages;
pub mod protocol;
pub mod registration;

#[cfg(test)]
mod tests;

pub use authentication::{valid_chrome_extension_id, BROWSERS};
pub use registration::{get_manifest_path, is_manifest_installed, register_manifest, unregister_manifest, BrowserTarget};

pub fn connect_manifest(
    target: BrowserTarget,
    host_exe_path: &std::path::Path,
    extension_id: Option<&str>,
) -> crate::errors::Result<std::path::PathBuf> {
    registration::register_manifest(target, host_exe_path, extension_id)
}
