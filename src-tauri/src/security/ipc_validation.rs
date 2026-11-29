use crate::errors::{GrabitError, Result};

pub const MAX_ID_BYTES: usize = 128;

fn is_id_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || c == '_'
}

pub fn validate_id(raw: &str) -> Result<()> {
    if raw.is_empty() || raw.len() > MAX_ID_BYTES || !raw.chars().all(is_id_char) {
        return Err(GrabitError::SettingsInvalid(
            "The request identifier is not valid.".into(),
        ));
    }
    Ok(())
}

pub fn log_safe(raw: &str) -> String {
    raw.chars().filter(|c| !c.is_control()).take(200).collect()
}
