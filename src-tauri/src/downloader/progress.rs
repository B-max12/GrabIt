use serde::{Deserialize, Serialize};
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkProgress {
    pub index: usize,
    pub start_byte: u64,
    pub end_byte: u64,
    pub current_byte: u64,
    pub speed: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressPayload {
    pub id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub speed: u64,
    pub eta: Option<u64>,
    pub percent: f64,
    #[serde(default)]
    pub active_connections: u8,
    #[serde(default)]
    pub chunks: Vec<ChunkProgress>,
}

pub struct SpeedTracker {
    last_instant: Instant,
    last_bytes: u64,
    current_speed: u64,
}

impl SpeedTracker {
    pub fn new(initial_bytes: u64) -> Self {
        Self {
            last_instant: Instant::now(),
            last_bytes: initial_bytes,
            current_speed: 0,
        }
    }

    pub fn update(&mut self, current_bytes: u64) -> u64 {
        let elapsed = self.last_instant.elapsed().as_secs_f64();
        if elapsed >= 0.5 {
            let delta = current_bytes.saturating_sub(self.last_bytes);
            self.current_speed = (delta as f64 / elapsed) as u64;
            self.last_bytes = current_bytes;
            self.last_instant = Instant::now();
        }
        self.current_speed
    }

    pub fn calculate_eta(&self, current_bytes: u64, total_bytes: Option<u64>) -> Option<u64> {
        let total = total_bytes?;
        if current_bytes >= total || self.current_speed == 0 {
            return None;
        }
        let remaining = total - current_bytes;
        Some(remaining / self.current_speed)
    }
}
