-- BitTorrent columns and file mapping
ALTER TABLE downloads ADD COLUMN torrent_info_hash TEXT;
ALTER TABLE downloads ADD COLUMN torrent_total_pieces INTEGER;
ALTER TABLE downloads ADD COLUMN torrent_completed_pieces INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS torrent_files (
    id TEXT PRIMARY KEY NOT NULL,
    download_id TEXT NOT NULL REFERENCES downloads(id) ON DELETE CASCADE,
    file_index INTEGER NOT NULL,
    path TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    selected INTEGER NOT NULL DEFAULT 1,
    progress_bytes INTEGER NOT NULL DEFAULT 0
);
