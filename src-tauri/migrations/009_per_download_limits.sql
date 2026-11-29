-- Migration 009: Per-download speed limit in bytes per second (NULL = unlimited)
ALTER TABLE downloads ADD COLUMN speed_limit_bytes INTEGER;
