use std::collections::HashMap;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, RANGE};

pub const DEFAULT_USER_AGENT: &str = "Grabit/2.4 (Desktop; Privacy-First Download Manager)";
pub const CHROME_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
pub const FIREFOX_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0";
pub const SAFARI_USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
pub const CURL_USER_AGENT: &str = "curl/8.7.1";

pub fn resolve_user_agent(preset: &str, custom: &str) -> String {
    match preset {
        "chrome" => CHROME_USER_AGENT.to_string(),
        "firefox" => FIREFOX_USER_AGENT.to_string(),
        "safari" => SAFARI_USER_AGENT.to_string(),
        "curl" => CURL_USER_AGENT.to_string(),
        "custom" => {
            if custom.trim().is_empty() {
                DEFAULT_USER_AGENT.to_string()
            } else {
                custom.to_string()
            }
        }
        _ => DEFAULT_USER_AGENT.to_string(),
    }
}

pub fn create_range_header(start_byte: u64, end_byte: Option<u64>) -> HeaderMap {
    let mut map = HeaderMap::new();
    let val = match end_byte {
        Some(end) => format!("bytes={}-{}", start_byte, end),
        None => format!("bytes={}-", start_byte),
    };
    if let Ok(hv) = HeaderValue::from_str(&val) {
        map.insert(RANGE, hv);
    }
    map
}

/// Converts per-download browser headers (`Cookie`, `Referer`, `User-Agent`, `Authorization`)
/// into a validated reqwest `HeaderMap`.
pub fn build_extra_headers(extra: &HashMap<String, String>) -> HeaderMap {
    let mut map = HeaderMap::new();
    for (k, v) in extra {
        let trimmed_val = v.trim();
        if trimmed_val.is_empty() {
            continue;
        }
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.trim().as_bytes()),
            HeaderValue::from_str(trimmed_val),
        ) {
            map.insert(name, val);
        }
    }
    map
}
