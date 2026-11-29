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
    status TEXT NOT NULL DEFAULT 'running',
    max_concurrent_downloads INTEGER NOT NULL DEFAULT 3,
    scheduled_start_at TEXT,
    scheduled_stop_at TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO queues (id, name, status, max_concurrent_downloads, created_at, updated_at)
VALUES ('main', 'Main', 'running', 3, unixepoch(), unixepoch());

CREATE TABLE IF NOT EXISTS queue_items (
    id TEXT PRIMARY KEY NOT NULL,
    queue_id TEXT NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
    download_id TEXT NOT NULL REFERENCES downloads(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal',
    created_at INTEGER NOT NULL,
    UNIQUE(queue_id, download_id)
);

CREATE TABLE IF NOT EXISTS statistics (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT UNIQUE NOT NULL,
    downloaded_bytes INTEGER NOT NULL DEFAULT 0,
    completed_downloads INTEGER NOT NULL DEFAULT 0,
    failed_downloads INTEGER NOT NULL DEFAULT 0,
    average_speed INTEGER NOT NULL DEFAULT 0,
    peak_speed INTEGER NOT NULL DEFAULT 0
);

