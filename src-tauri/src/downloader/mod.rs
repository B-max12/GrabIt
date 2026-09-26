pub mod engine;
pub mod manager;
pub mod progress;
pub mod task;
#[cfg(test)]
mod tests;

pub use engine::execute_download;
pub use manager::DownloadManager;
pub use progress::{ProgressPayload, SpeedTracker};
pub use task::ActiveTask;
