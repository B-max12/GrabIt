pub mod aria2c;
pub mod chunk;
pub mod engine;
pub mod hls;
pub mod manager;
pub mod playlist;
pub mod prealloc;
pub mod progress;
pub mod retry;
pub mod scribd;
pub mod task;
pub mod throttle;
pub mod verify;
pub mod ytdlp;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod chunk_tests;

pub use chunk::ChunkEngine;
pub use engine::execute_download;
pub use manager::DownloadManager;
pub use playlist::execute_playlist_download;
pub use progress::{ChunkProgress, ProgressPayload, SpeedTracker};
pub use scribd::execute_scribd_download;
pub use task::ActiveTask;
pub use ytdlp::execute_ytdlp_download;
