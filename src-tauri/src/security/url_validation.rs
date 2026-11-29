use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use reqwest::Url;

use crate::errors::{GrabitError, Result};

pub const MAX_URL_BYTES: usize = 8 * 1024;

const METADATA_HOSTS: &[&str] = &[
    "169.254.169.254", // AWS/GCP/Azure/OpenStack IMDS
    "169.254.170.2",   // AWS ECS task metadata
    "metadata.google.internal",
    "metadata.goog",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostClass {
    Private,
    Name,
    Public,
    Metadata,
}

pub type PrivateRedirectFlag = Arc<AtomicBool>;

pub fn private_flag(initial: bool) -> PrivateRedirectFlag {
    Arc::new(AtomicBool::new(initial))
}

pub fn read_flag(flag: &PrivateRedirectFlag) -> bool {
    flag.load(Ordering::SeqCst)
}

pub fn classify_host(host: &str) -> HostClass {
    let lower = host.trim().to_lowercase();

    if METADATA_HOSTS.contains(&lower.as_str()) {
        return HostClass::Metadata;
    }

    if lower == "localhost" || lower.ends_with(".localhost") {
        return HostClass::Private;
    }

    if let Ok(ip) = lower.parse::<IpAddr>() {
        match ip {
            IpAddr::V4(ipv4) => {
                if ipv4.is_loopback() || ipv4.is_private() || ipv4.is_link_local() {
                    HostClass::Private
                } else {
                    HostClass::Public
                }
            }
            IpAddr::V6(ipv6) => {
                if ipv6.is_loopback() {
                    HostClass::Private
                } else {
                    HostClass::Public
                }
            }
        }
    } else {
        HostClass::Name
    }
}

pub fn redirect_hop_error(
    origin: HostClass,
    target: HostClass,
    allow_private: bool,
) -> Option<&'static str> {
    if target == HostClass::Metadata {
        return Some("redirect to cloud metadata service is forbidden");
    }

    if !allow_private && (origin == HostClass::Public || origin == HostClass::Name) && target == HostClass::Private {
        return Some("redirect from public host to private network address is forbidden");
    }

    None
}

pub fn validate_download_url(raw: &str) -> Result<Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(GrabitError::InvalidUrl("The URL cannot be empty.".into()));
    }

    if trimmed.len() > MAX_URL_BYTES {
        return Err(GrabitError::InvalidUrl(
            "The URL exceeds the maximum permitted length.".into(),
        ));
    }

    let parsed = Url::parse(trimmed)
        .map_err(|e| GrabitError::InvalidUrl(format!("Invalid URL syntax: {}", e)))?;

    match parsed.scheme() {
        "http" | "https" => {}
        other => {
            return Err(GrabitError::InvalidUrl(format!(
                "Unsupported scheme '{}'. Only HTTP and HTTPS are permitted.",
                other
            )));
        }
    }

    let host = parsed.host_str().ok_or_else(|| {
        GrabitError::InvalidUrl("The URL does not contain a valid host.".into())
    })?;

    if classify_host(host) == HostClass::Metadata {
        return Err(GrabitError::InvalidUrl(
            "URLs pointing to cloud metadata endpoints are forbidden.".into(),
        ));
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(GrabitError::InvalidUrl(
            "Embedded credentials in URLs are not permitted.".into(),
        ));
    }

    Ok(parsed)
}
