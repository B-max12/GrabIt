pub mod codes;

use serde::{Serialize, Serializer};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AurelisError {
    #[error("Database error: {0}")]
    Database(#[from] sqlx::Error),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Network error: {0}")]
    Network(#[from] reqwest::Error),

    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("Invalid URL: {0}")]
    InvalidUrl(String),

    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Insufficient disk space: required {required} bytes, available {available} bytes")]
    InsufficientDiskSpace { required: u64, available: u64 },

    #[error("Checksum mismatch: expected {expected}, actual {actual}")]
    ChecksumMismatch { expected: String, actual: String },

    #[error("Download cancelled")]
    Cancelled,

    #[error("Custom error [{code}]: {message}")]
    Custom { code: String, message: String },
}

impl AurelisError {
    pub fn code(&self) -> &str {
        match self {
            Self::Database(_) => codes::DATABASE_ERROR,
            Self::Io(_) => codes::IO_ERROR,
            Self::Network(err) => {
                if err.is_timeout() {
                    codes::TIMEOUT
                } else if err.is_connect() {
                    codes::HOST_UNREACHABLE
                } else if let Some(status) = err.status() {
                    if status.as_u16() == 401 {
                        codes::AUTH_REQUIRED
                    } else if status.as_u16() == 403 {
                        codes::HTTP_FORBIDDEN
                    } else if status.as_u16() == 404 {
                        codes::HTTP_NOT_FOUND
                    } else if status.is_server_error() {
                        codes::HTTP_SERVER_ERROR
                    } else {
                        codes::HOST_UNREACHABLE
                    }
                } else {
                    codes::HOST_UNREACHABLE
                }
            }
            Self::Serialization(_) => codes::UNKNOWN,
            Self::InvalidUrl(_) => codes::URL_INVALID,
            Self::NotFound(_) => codes::HTTP_NOT_FOUND,
            Self::InsufficientDiskSpace { .. } => codes::NO_SPACE_LEFT,
            Self::ChecksumMismatch { .. } => codes::CHECKSUM_MISMATCH,
            Self::Cancelled => codes::CANCELLED_BY_USER,
            Self::Custom { code, .. } => code.as_str(),
        }
    }
}

impl Serialize for AurelisError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("AurelisError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub type Result<T> = std::result::Result<T, AurelisError>;
