-- Phase 2 Initial Schema
CREATE TABLE IF NOT EXISTS downloads (
    id TEXT PRIMARY KEY NOT NULL,
    url TEXT NOT NULL,
    filename TEXT NOT NULL,
    destination TEXT NOT NULL,
    file_size INTEGER,
    downloaded_bytes INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'queued',
    category TEXT NOT NULL DEFAULT 'other',
    mime_type TEXT,
    etag TEXT,
    last_modified TEXT,
    error_message TEXT,
    error_code TEXT,
    retries INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 3,
    connections INTEGER NOT NULL DEFAULT 4,
    speed INTEGER NOT NULL DEFAULT 0,
    eta INTEGER,
    checksum_algorithm TEXT,
    checksum_expected TEXT,
    checksum_verified INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
);

CREATE TABLE IF NOT EXISTS download_parts (
    id TEXT PRIMARY KEY NOT NULL,
    download_id TEXT NOT NULL REFERENCES downloads(id) ON DELETE CASCADE,
    part_index INTEGER NOT NULL,
    start_byte INTEGER NOT NULL,
    end_byte INTEGER NOT NULL,
    current_byte INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    UNIQUE(download_id, part_index)
);

CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    path TEXT NOT NULL,
    extensions TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS queues (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    max_concurrent INTEGER NOT NULL DEFAULT 3,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS queue_items (
    queue_id TEXT NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
    download_id TEXT NOT NULL REFERENCES downloads(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY(queue_id, download_id)
);

CREATE TABLE IF NOT EXISTS statistics (
    date TEXT PRIMARY KEY NOT NULL,
    bytes_downloaded INTEGER NOT NULL DEFAULT 0,
    files_completed INTEGER NOT NULL DEFAULT 0,
    files_failed INTEGER NOT NULL DEFAULT 0
);
