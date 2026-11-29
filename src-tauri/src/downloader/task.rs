use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

#[derive(Clone)]
pub struct ActiveTask {
    pub download_id: String,
    pub cancel_token: CancellationToken,
    pub speed_limit_bps: Arc<AtomicU64>,
}

impl ActiveTask {
    pub fn new(download_id: String, initial_limit_bps: u64) -> Self {
        Self {
            download_id,
            cancel_token: CancellationToken::new(),
            speed_limit_bps: Arc::new(AtomicU64::new(initial_limit_bps)),
        }
    }

    pub fn cancel(&self) {
        self.cancel_token.cancel();
    }

    pub fn set_speed_limit(&self, limit_bps: u64) {
        self.speed_limit_bps.store(limit_bps, Ordering::SeqCst);
    }
}

