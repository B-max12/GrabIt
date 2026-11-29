//! Queue item priority (doc §22): higher priorities launch before lower
//! ones; queue position breaks ties within a group.

crate::str_enum! {
    /// Priority of a queued download. Stored in `queue_items.priority`.
    QueuePriority { Low => "low", Normal => "normal", High => "high" }
}
