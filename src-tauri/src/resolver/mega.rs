use reqwest::Url;
use serde_json::Value;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use aes::cipher::{BlockDecryptMut, KeyIvInit};
type Aes128CbcDec = cbc::Decryptor<aes::Aes128>;

use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct MegaResolver;

pub fn is_mega_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("mega.nz") || host.contains("mega.co.nz")
}

pub fn extract_mega_file_info(url: &Url) -> Option<(String, String)> {
    let url_str = url.as_str();

    // 1. https://mega.nz/file/{id}#{key}
    if let Some(pos) = url_str.find("/file/") {
        let rest = &url_str[pos + 6..];
        let mut parts = rest.split('#');
        let id = parts.next()?;
        let key = parts.next()?;
        if !id.is_empty() && !key.is_empty() {
            return Some((id.to_string(), key.to_string()));
        }
    }

    // 2. https://mega.nz/#!{id}!{key}
    if let Some(pos) = url_str.find("/#!") {
        let rest = &url_str[pos + 3..];
        let mut parts = rest.split('!');
        let id = parts.next()?;
        let key = parts.next()?;
        if !id.is_empty() && !key.is_empty() {
            return Some((id.to_string(), key.to_string()));
        }
    }

    None
}

pub fn decrypt_mega_attributes(encrypted_at_b64: &str, key_b64: &str) -> Option<String> {
    let mut key_bytes = URL_SAFE_NO_PAD.decode(key_b64).ok()?;
    if key_bytes.len() < 32 {
        // Pad with zeros if needed
        key_bytes.resize(32, 0);
    }

    // Derived AES-128 key: key[0..16] ^ key[16..32]
    let mut aes_key = [0u8; 16];
    for i in 0..16 {
        aes_key[i] = key_bytes[i] ^ key_bytes[16 + i];
    }

    let mut cipher_text = URL_SAFE_NO_PAD.decode(encrypted_at_b64).ok()?;
    if cipher_text.len() % 16 != 0 || cipher_text.is_empty() {
        return None;
    }

    let iv = [0u8; 16];
    let cipher = Aes128CbcDec::new(&aes_key.into(), &iv.into());
    let decrypted = cipher.decrypt_padded_mut::<cbc::cipher::block_padding::ZeroPadding>(&mut cipher_text).ok()?;

    let text = String::from_utf8_lossy(decrypted);
    if let Some(json_start) = text.find('{') {
        let json_part = &text[json_start..];
        if let Ok(val) = serde_json::from_str::<Value>(json_part) {
            if let Some(name) = val.get("n").and_then(|n| n.as_str()) {
                return Some(name.to_string());
            }
        }
    }

    None
}

impl Resolver for MegaResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_mega_url(input.url) && extract_mega_file_info(input.url).is_some()
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let (id, key) = extract_mega_file_info(input.url).ok_or_else(|| {
            GrabitError::UnsupportedResource("Could not extract Mega file ID and decryption key".into())
        })?;

        let payload = serde_json::json!([
            {
                "a": "g",
                "g": 1,
                "p": id
            }
        ]);

        let res = input
            .client
            .post("https://g.api.mega.co.nz/cs")
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(payload.to_string())
            .send()
            .await?;

        if !res.status().is_success() {
            return Err(GrabitError::UnsupportedResource(format!(
                "Mega API error: HTTP {}",
                res.status()
            )));
        }

        let body_str = res.text().await?;
        let body: Value = serde_json::from_str(&body_str)?;

        // Mega responses are arrays: [ { "s": size, "at": "...", "g": "direct_url" } ] or negative error code [ -9 ]
        let file_obj = body.as_array().and_then(|a| a.first()).ok_or_else(|| {
            GrabitError::UnsupportedResource("Empty response from Mega API".into())
        })?;

        if let Some(err_code) = file_obj.as_i64() {
            let msg = match err_code {
                -9 => "File does not exist or has been removed from Mega",
                -11 => "Access denied or bandwidth limit exceeded on Mega",
                -14 => "Decryption key invalid or corrupted",
                _ => "Mega server error",
            };
            return Err(GrabitError::UnsupportedResource(format!("Mega error {}: {}", err_code, msg)));
        }

        let size_bytes = file_obj.get("s").and_then(|s| s.as_u64());
        let encrypted_at = file_obj.get("at").and_then(|at| at.as_str()).unwrap_or("");
        let download_url = file_obj.get("g").and_then(|g| g.as_str()).unwrap_or("");

        if download_url.is_empty() {
            return Err(GrabitError::UnsupportedResource(
                "Mega file download URL not provided (file may be temporarily unavailable)".into(),
            ));
        }

        let filename = decrypt_mega_attributes(encrypted_at, &key)
            .unwrap_or_else(|| format!("{}.bin", id));

        let ext = filename.split('.').last().unwrap_or("bin").to_lowercase();
        let group = match ext.as_str() {
            "mp4" | "mkv" | "avi" | "mov" | "webm" => FormatGroup::Video,
            "mp3" | "flac" | "wav" | "m4a" | "aac" => FormatGroup::Audio,
            "pdf" | "doc" | "docx" | "txt" | "epub" => FormatGroup::Document,
            "zip" | "rar" | "7z" | "tar" | "gz" | "iso" => FormatGroup::Archive,
            "exe" | "msi" | "deb" | "dmg" | "appimage" => FormatGroup::Software,
            "png" | "jpg" | "jpeg" | "gif" | "webp" => FormatGroup::Image,
            _ => FormatGroup::Other,
        };

        let format = ResourceFormat {
            id: "mega-stream".to_string(),
            group,
            label: filename.clone(),
            container: ext,
            size_bytes,
            size_is_estimate: false,
            tag: Some("mega".to_string()),
            duration_seconds: None,
            source: FormatSource::Direct {
                url: download_url.to_string(),
            },
        };

        Ok(ResourceInfo {
            title: filename.clone(),
            filename,
            mime_type: None,
            final_url: download_url.to_string(),
            duration_seconds: None,
            formats: vec![format],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_mega_file_info() {
        let u1 = Url::parse("https://mega.nz/file/abc12345#xyz9876543210zyxwvutsrqponmlkjihgfedcba").unwrap();
        assert_eq!(
            extract_mega_file_info(&u1),
            Some(("abc12345".to_string(), "xyz9876543210zyxwvutsrqponmlkjihgfedcba".to_string()))
        );

        let u2 = Url::parse("https://mega.nz/#!abc12345!xyz9876543210zyxwvutsrqponmlkjihgfedcba").unwrap();
        assert_eq!(
            extract_mega_file_info(&u2),
            Some(("abc12345".to_string(), "xyz9876543210zyxwvutsrqponmlkjihgfedcba".to_string()))
        );
    }
}
