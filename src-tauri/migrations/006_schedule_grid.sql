-- 7-day x 24-hour visual schedule grid and alternate speed limit
ALTER TABLE queues ADD COLUMN schedule_grid TEXT;
ALTER TABLE queues ADD COLUMN alt_speed_limit_bytes INTEGER NOT NULL DEFAULT 0;
