pub mod engine;
pub mod magnet;
pub mod models;

pub use engine::TorrentEngine;
pub use magnet::{is_magnet_url, parse_magnet};
pub use models::{PeerInfo, TorrentFileEntry, TorrentInfo};
