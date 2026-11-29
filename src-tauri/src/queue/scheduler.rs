//! Capacity dispatcher: launches queued downloads while
//! active-count < max_concurrent. Woken by terminal engine events and queue
//! mutations; a periodic tick is the safety net. Time-window scheduling
//! arrives in Phase 9.

use std::{sync::Arc, time::Duration};

use super::manager::QueueInner;

const TICK: Duration = Duration::from_secs(2);

pub(crate) fn spawn(inner: Arc<QueueInner>) {
    tokio::spawn(async move {
        // interval's first tick completes immediately — leftover queued items
        // from a previous session start processing right away.
        let mut timer = tokio::time::interval(TICK);
        timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            tokio::select! {
                _ = inner.wake.notified() => {}
                _ = timer.tick() => {}
            }
            if let Err(error) = super::manager::tick(&inner).await {
                tracing::warn!(target: "grabit::queue", %error, "scheduler tick failed");
            }
        }
    });
}
