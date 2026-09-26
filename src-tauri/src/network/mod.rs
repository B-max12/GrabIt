pub mod client;
pub mod headers;
pub mod validation;

pub use client::build_client;
pub use headers::{create_range_header, resolve_user_agent};
pub use validation::validate_download_url;
