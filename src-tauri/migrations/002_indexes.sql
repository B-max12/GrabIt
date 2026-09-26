-- Phase 2 Performance Indexes
CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
CREATE INDEX IF NOT EXISTS idx_downloads_category ON downloads(category);
CREATE INDEX IF NOT EXISTS idx_downloads_created_at ON downloads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_download_parts_download_id ON download_parts(download_id);
CREATE INDEX IF NOT EXISTS idx_queue_items_queue_pos ON queue_items(queue_id, position ASC);
