//! Moved to `security::url_validation` (Phase 10 hardening). Re-exported so
//! engine/resolver/queue/browser call sites stay unchanged.

pub use crate::security::url_validation::validate_download_url;
