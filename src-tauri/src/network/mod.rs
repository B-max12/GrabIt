pub mod client;
pub mod headers;
pub mod validation;

pub use client::{build_client, build_client_with_headers};
pub use headers::{build_extra_headers, create_range_header, resolve_user_agent};
pub use validation::validate_download_url;
