use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

#[derive(Clone)]
pub struct TokenBucketLimiter {
    rate_bps: Arc<AtomicU64>,
    state: Arc<Mutex<LimiterState>>,
}

struct LimiterState {
    last_check: Instant,
    allowance: f64,
}

impl TokenBucketLimiter {
    pub fn new(rate_bps: Arc<AtomicU64>) -> Self {
        Self {
            rate_bps,
            state: Arc::new(Mutex::new(LimiterState {
                last_check: Instant::now(),
                allowance: 0.0,
            })),
        }
    }

    pub fn rate_bps(&self) -> u64 {
        self.rate_bps.load(Ordering::Relaxed)
    }

    pub fn set_rate_bps(&self, rate: u64) {
        self.rate_bps.store(rate, Ordering::SeqCst);
    }

    pub async fn throttle(&self, bytes: usize) {
        let rate = self.rate_bps.load(Ordering::Relaxed);
        if rate == 0 {
            return;
        }

        let mut state = self.state.lock().await;
        let now = Instant::now();
        let elapsed = now.duration_since(state.last_check).as_secs_f64();
        state.last_check = now;

        state.allowance += elapsed * (rate as f64);
        let max_burst = (rate as f64) * 0.5;
        if state.allowance > max_burst {
            state.allowance = max_burst;
        }

        state.allowance -= bytes as f64;
        if state.allowance < 0.0 {
            let sleep_sec = -state.allowance / (rate as f64);
            let sleep_dur = Duration::from_secs_f64(sleep_sec.min(2.0));
            drop(state);
            tokio::time::sleep(sleep_dur).await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_token_bucket_unlimited() {
        let rate = Arc::new(AtomicU64::new(0));
        let limiter = TokenBucketLimiter::new(rate);
        let start = Instant::now();
        limiter.throttle(100_000).await;
        assert!(start.elapsed() < Duration::from_millis(10));
    }

    #[tokio::test]
    async fn test_token_bucket_rate_change() {
        let rate = Arc::new(AtomicU64::new(1000));
        let limiter = TokenBucketLimiter::new(rate);
        assert_eq!(limiter.rate_bps(), 1000);
        limiter.set_rate_bps(5000);
        assert_eq!(limiter.rate_bps(), 5000);
    }
}
