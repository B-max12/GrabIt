use crate::errors::{AurelisError, Result};

pub fn validate_download_url(raw: &str) -> Result<reqwest::Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AurelisError::InvalidUrl("URL cannot be empty".to_string()));
    }

    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| AurelisError::InvalidUrl(format!("Invalid URL syntax: {}", e)))?;

    match parsed.scheme() {
        "http" | "https" => {}
        other => {
            return Err(AurelisError::InvalidUrl(format!(
                "Unsupported scheme '{}'. Only HTTP and HTTPS are permitted.",
                other
            )));
        }
    }

    if parsed.host_str().is_none() {
        return Err(AurelisError::InvalidUrl(
            "URL does not contain a valid host".to_string(),
        ));
    }

    Ok(parsed)
}
