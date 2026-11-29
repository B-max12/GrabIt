use std::fs::File;
use std::io::Read;
use std::path::Path;
use md5::Md5;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256, Sha512};

use crate::errors::{GrabitError, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HashAlgorithm {
    Md5,
    Sha1,
    Sha256,
    Sha512,
}

impl HashAlgorithm {
    pub fn from_str_loose(s: &str) -> Option<Self> {
        match s.trim().to_lowercase().replace(['-', '_'], "").as_str() {
            "md5" => Some(Self::Md5),
            "sha1" => Some(Self::Sha1),
            "sha256" => Some(Self::Sha256),
            "sha512" => Some(Self::Sha512),
            _ => None,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Md5 => "md5",
            Self::Sha1 => "sha1",
            Self::Sha256 => "sha256",
            Self::Sha512 => "sha512",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerificationResult {
    pub algorithm: String,
    pub computed: String,
    pub expected: String,
    pub matches: bool,
    pub bytes_hashed: u64,
}

/// Computes the cryptographic digest of a file in 64 KB chunks without loading it into RAM.
pub fn compute_file_hash(
    path: &Path,
    algorithm: HashAlgorithm,
    on_progress: Option<&dyn Fn(u64, u64)>,
) -> Result<(String, u64)> {
    let mut file = File::open(path).map_err(|e| GrabitError::Io(e))?;
    let total_size = file.metadata().map(|m| m.len()).unwrap_or(0);

    let mut buffer = [0u8; 65536]; // 64 KB streaming buffer
    let mut total_read = 0u64;

    match algorithm {
        HashAlgorithm::Md5 => {
            let mut hasher = Md5::new();
            loop {
                let n = file.read(&mut buffer).map_err(|e| GrabitError::Io(e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
                total_read += n as u64;
                if let Some(cb) = on_progress {
                    cb(total_read, total_size);
                }
            }
            let digest = hasher.finalize();
            Ok((format!("{:x}", digest), total_read))
        }
        HashAlgorithm::Sha1 => {
            let mut hasher = Sha1::new();
            loop {
                let n = file.read(&mut buffer).map_err(|e| GrabitError::Io(e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
                total_read += n as u64;
                if let Some(cb) = on_progress {
                    cb(total_read, total_size);
                }
            }
            let digest = hasher.finalize();
            Ok((format!("{:x}", digest), total_read))
        }
        HashAlgorithm::Sha256 => {
            let mut hasher = Sha256::new();
            loop {
                let n = file.read(&mut buffer).map_err(|e| GrabitError::Io(e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
                total_read += n as u64;
                if let Some(cb) = on_progress {
                    cb(total_read, total_size);
                }
            }
            let digest = hasher.finalize();
            Ok((format!("{:x}", digest), total_read))
        }
        HashAlgorithm::Sha512 => {
            let mut hasher = Sha512::new();
            loop {
                let n = file.read(&mut buffer).map_err(|e| GrabitError::Io(e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
                total_read += n as u64;
                if let Some(cb) = on_progress {
                    cb(total_read, total_size);
                }
            }
            let digest = hasher.finalize();
            Ok((format!("{:x}", digest), total_read))
        }
    }
}

/// Verifies a file against an expected hash string.
pub fn verify_file_hash(
    path: &Path,
    algorithm: HashAlgorithm,
    expected: &str,
    on_progress: Option<&dyn Fn(u64, u64)>,
) -> Result<VerificationResult> {
    let (computed, bytes_hashed) = compute_file_hash(path, algorithm, on_progress)?;
    let clean_expected = expected.trim().to_lowercase();
    let matches = computed.eq_ignore_ascii_case(&clean_expected);

    Ok(VerificationResult {
        algorithm: algorithm.as_str().to_string(),
        computed,
        expected: clean_expected,
        matches,
        bytes_hashed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_hash_algorithms() {
        let temp_path = std::env::temp_dir().join(format!(
            "grabit_test_hash_{}.tmp",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut file = std::fs::File::create(&temp_path).unwrap();
        file.write_all(b"Hello Grabit Download Manager!").unwrap();
        file.flush().unwrap();
        drop(file);

        // MD5 of "Hello Grabit Download Manager!"
        let (md5_hash, _) = compute_file_hash(&temp_path, HashAlgorithm::Md5, None).unwrap();
        assert_eq!(md5_hash, "6d97ff9f7ecffe9b54e57d9d011b1207");

        // SHA256 of "Hello Grabit Download Manager!"
        let (sha256_hash, bytes) =
            compute_file_hash(&temp_path, HashAlgorithm::Sha256, None).unwrap();
        assert_eq!(
            sha256_hash,
            "6f3869a91e6371b406f98395eaee169f8f063a08d1286054aa05fc522f8024f5"
        );
        assert_eq!(bytes, 30);

        // Verification check
        let res = verify_file_hash(
            &temp_path,
            HashAlgorithm::Sha256,
            "6F3869A91E6371B406F98395EAEE169F8F063A08D1286054AA05FC522F8024F5",
            None,
        )
        .unwrap();
        assert!(res.matches);

        let _ = std::fs::remove_file(temp_path);
    }
}
