-- Phase 3: Media Options (Subtitles, Thumbnails, Playlist batching)
ALTER TABLE downloads ADD COLUMN subtitle_path TEXT;
ALTER TABLE downloads ADD COLUMN thumbnail_path TEXT;
