-- FTS5 virtual table for fast full-text search across downloads
CREATE VIRTUAL TABLE IF NOT EXISTS downloads_fts USING fts5(
  filename, url, category,
  content='downloads',
  content_rowid='rowid'
);

-- Triggers to keep FTS index in sync
CREATE TRIGGER IF NOT EXISTS downloads_ai AFTER INSERT ON downloads BEGIN
  INSERT INTO downloads_fts(rowid, filename, url, category)
    VALUES (new.rowid, new.filename, new.url, new.category);
END;

CREATE TRIGGER IF NOT EXISTS downloads_ad AFTER DELETE ON downloads BEGIN
  INSERT INTO downloads_fts(downloads_fts, rowid, filename, url, category)
    VALUES ('delete', old.rowid, old.filename, old.url, old.category);
END;

CREATE TRIGGER IF NOT EXISTS downloads_au AFTER UPDATE ON downloads BEGIN
  INSERT INTO downloads_fts(downloads_fts, rowid, filename, url, category)
    VALUES ('delete', old.rowid, old.filename, old.url, old.category);
  INSERT INTO downloads_fts(rowid, filename, url, category)
    VALUES (new.rowid, new.filename, new.url, new.category);
END;

-- Populate existing rows
INSERT INTO downloads_fts(rowid, filename, url, category)
  SELECT rowid, filename, url, category FROM downloads
  WHERE rowid NOT IN (SELECT rowid FROM downloads_fts);
