-- Phase 1: Dynamic Adaptive Chunk Splitting
ALTER TABLE download_parts ADD COLUMN speed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE download_parts ADD COLUMN worker_id INTEGER NOT NULL DEFAULT 0;

ALTER TABLE downloads ADD COLUMN supports_ranges INTEGER NOT NULL DEFAULT 0;
ALTER TABLE downloads ADD COLUMN total_connections INTEGER NOT NULL DEFAULT 1;
