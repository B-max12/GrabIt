use super::models::{TorrentFileEntry, TorrentInfo};
use crate::errors::{GrabitError, Result};
use percent_encoding::percent_decode_str;

pub fn is_magnet_url(s: &str) -> bool {
    s.trim().starts_with("magnet:?")
}

pub fn parse_magnet(s: &str) -> Result<TorrentInfo> {
    let trimmed = s.trim();
    if !is_magnet_url(trimmed) {
        return Err(GrabitError::Custom {
            code: "ERR_INVALID_MAGNET".into(),
            message: "Not a valid magnet link".into(),
        });
    }

    let query_str = &trimmed[8..];
    let mut info_hash = String::new();
    let mut name = "Torrent Download".to_string();
    let mut trackers = Vec::new();
    let mut total_size: u64 = 0;

    for part in query_str.split('&') {
        let mut kv = part.splitn(2, '=');
        let k = kv.next().unwrap_or("");
        let v = kv.next().unwrap_or("");
        let normalized_v = v.replace('+', " ");
        let decoded = percent_decode_str(&normalized_v).decode_utf8_lossy().to_string();

        match k {
            "xt" => {
                if let Some(h) = decoded.strip_prefix("urn:btih:") {
                    info_hash = h.to_lowercase();
                } else if let Some(h) = decoded.strip_prefix("urn:btmh:") {
                    info_hash = h.to_lowercase();
                }
            }
            "dn" => {
                if !decoded.trim().is_empty() {
                    name = decoded;
                }
            }
            "tr" => {
                if !decoded.trim().is_empty() {
                    trackers.push(decoded);
                }
            }
            "xl" => {
                if let Ok(sz) = decoded.parse::<u64>() {
                    total_size = sz;
                }
            }
            _ => {}
        }
    }

    if info_hash.is_empty() {
        return Err(GrabitError::Custom {
            code: "ERR_NO_INFO_HASH".into(),
            message: "Magnet link contains no valid BTIH hash (xt parameter)".into(),
        });
    }

    let files = vec![TorrentFileEntry {
        index: 0,
        path: name.clone(),
        size_bytes: total_size,
        selected: true,
    }];

    Ok(TorrentInfo {
        info_hash,
        name,
        total_size,
        piece_length: 262144, // 256 KB standard piece length
        piece_count: if total_size > 0 {
            ((total_size + 262143) / 262144) as u32
        } else {
            0
        },
        files,
        trackers,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_magnet_success() {
        let uri = "magnet:?xt=urn:btih:c12fe1c06bba254a9dc9f519b335380dc1f74c26&dn=Ubuntu+22.04+LTS&tr=udp%3A%2F%2Ftracker.openbittorrent.com%3A80&xl=3654957056";
        assert!(is_magnet_url(uri));
        let info = parse_magnet(uri).unwrap();
        assert_eq!(info.info_hash, "c12fe1c06bba254a9dc9f519b335380dc1f74c26");
        assert_eq!(info.name, "Ubuntu 22.04 LTS");
        assert_eq!(info.total_size, 3654957056);
        assert_eq!(info.trackers.len(), 1);
        assert_eq!(info.trackers[0], "udp://tracker.openbittorrent.com:80");
    }

    #[test]
    fn test_parse_magnet_invalid() {
        assert!(!is_magnet_url("https://example.com/file.torrent"));
        assert!(parse_magnet("https://example.com").is_err());
        assert!(parse_magnet("magnet:?dn=test").is_err()); // missing xt
    }
}
