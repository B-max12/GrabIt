use crate::errors::GrabitError;

/// Determines whether a download error is transient/retriable or permanent.
pub fn is_retriable_error(err: &GrabitError) -> bool {
    match err {
        GrabitError::Network(_) => true,
        GrabitError::ConnectionFailed(_) => true,
        GrabitError::Custom { code, .. } => {
            matches!(
                code.as_str(),
                "NETWORK_ERROR"
                    | "TIMEOUT"
                    | "CONNECTION_DROPPED"
                    | "ERR_INCOMPLETE"
                    | "ERR_HTTP_408"
                    | "ERR_HTTP_429"
                    | "ERR_HTTP_500"
                    | "ERR_HTTP_502"
                    | "ERR_HTTP_503"
                    | "ERR_HTTP_504"
            )
        }
        GrabitError::Cancelled => false,
        GrabitError::ChecksumMismatch { .. } => false,
        GrabitError::InsufficientDiskSpace { .. } => false,
        GrabitError::ResourceProtected(_) => false,
        GrabitError::InvalidUrl(_) => false,
        _ => false,
    }
}

/// Calculates exponential backoff delay in seconds: base_sec * 2^attempt capped at max_seconds (default 60s).
pub fn calculate_backoff_delay(attempt: u32, base_sec: u32) -> u64 {
    let base = base_sec.max(1) as u64;
    let factor = 2u64.saturating_pow(attempt.min(6));
    (base * factor).min(60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_backoff_calculation() {
        assert_eq!(calculate_backoff_delay(0, 2), 2);
        assert_eq!(calculate_backoff_delay(1, 2), 4);
        assert_eq!(calculate_backoff_delay(2, 2), 8);
        assert_eq!(calculate_backoff_delay(3, 2), 16);
        assert_eq!(calculate_backoff_delay(4, 2), 32);
        assert_eq!(calculate_backoff_delay(5, 2), 60); // capped at 60
    }

    #[test]
    fn test_error_classification() {
        assert!(!is_retriable_error(&GrabitError::Cancelled));
        assert!(!is_retriable_error(&GrabitError::InsufficientDiskSpace {
            required: 100,
            available: 10
        }));
        assert!(!is_retriable_error(&GrabitError::ResourceProtected(
            "DRM".into()
        )));
    }
}
