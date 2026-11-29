use std::path::Path;
use crate::errors::{GrabitError, Result};

const FORBIDDEN_FIRST_COMPONENTS: &[&str] = &[
    "etc", "bin", "sbin", "boot", "sys", "proc", "dev", "run",
    "windows", "program files", "program files (x86)", "programdata",
    "$recycle.bin", "system volume information",
];

pub fn is_forbidden_system_dir(path: &Path) -> bool {
    if path.parent().is_none() {
        return true; // root "/" or "C:\"
    }

    let mut depth = 0usize;
    for component in path.components() {
        match component {
            std::path::Component::RootDir | std::path::Component::Prefix(_) => {}
            std::path::Component::Normal(name) => {
                depth += 1;
                let lower = name.to_string_lossy().to_ascii_lowercase();
                if depth == 1 && FORBIDDEN_FIRST_COMPONENTS.contains(&lower.as_str()) {
                    return true;
                }
            }
            std::path::Component::ParentDir => return true,
            _ => {}
        }
    }

    false
}

pub fn validate_destination_dir(path: &Path) -> Result<()> {
    if is_forbidden_system_dir(path) {
        return Err(GrabitError::InvalidFilename(
            "The destination folder is in a protected system directory.".into(),
        ));
    }
    Ok(())
}
