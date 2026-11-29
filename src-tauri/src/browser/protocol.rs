use serde::{Deserialize, Serialize};
use std::io::Read;

pub const PROTOCOL_VERSION: u32 = 1;
pub const MAX_FRAME_BYTES: usize = 1024 * 1024; // 1 MB max frame

pub const TYPE_HELLO: &str = "hello";
pub const TYPE_PING: &str = "ping";
pub const TYPE_DOWNLOAD: &str = "download.request";
pub const TYPE_ANALYZE: &str = "analyze.request";
pub const TYPE_OPEN_APP: &str = "open.app";
pub const TYPE_STATUS: &str = "status.get";

pub const KNOWN_TYPES: &[&str] = &[
    TYPE_HELLO,
    TYPE_PING,
    TYPE_DOWNLOAD,
    TYPE_ANALYZE,
    TYPE_OPEN_APP,
    TYPE_STATUS,
];

pub const ERR_VERSION: &str = "ERR_VERSION";
pub const ERR_TYPE: &str = "ERR_TYPE";
pub const ERR_ENVELOPE: &str = "ERR_ENVELOPE";
pub const ERR_PAYLOAD: &str = "ERR_PAYLOAD";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope {
    pub v: u32,
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub payload: serde_json::Value,
    #[serde(default)]
    pub auth: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProtocolError {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Response {
    pub v: u32,
    pub id: String,
    pub ok: bool,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payload: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<ProtocolError>,
}

impl Response {
    pub fn ok(id: &str, kind: &str, payload: serde_json::Value) -> Self {
        Self {
            v: PROTOCOL_VERSION,
            id: id.to_string(),
            ok: true,
            kind: kind.to_string(),
            payload: Some(payload),
            error: None,
        }
    }

    pub fn error(id: &str, code: &str, message: &str) -> Self {
        Self {
            v: PROTOCOL_VERSION,
            id: id.to_string(),
            ok: false,
            kind: "error".to_string(),
            payload: None,
            error: Some(ProtocolError {
                code: code.to_string(),
                message: message.to_string(),
            }),
        }
    }
}

pub fn validate(env: &Envelope) -> std::result::Result<&str, Response> {
    if env.v != PROTOCOL_VERSION {
        return Err(Response::error(
            &env.id,
            ERR_VERSION,
            "Unsupported protocol version",
        ));
    }

    if env.id.trim().is_empty() || env.id.len() > 128 {
        return Err(Response::error(&env.id, ERR_ENVELOPE, "Invalid request ID"));
    }

    if !KNOWN_TYPES.contains(&env.kind.as_str()) {
        return Err(Response::error(&env.id, ERR_TYPE, "Unknown message type"));
    }

    if env.kind != TYPE_PING {
        let has_auth = match &env.auth {
            Some(serde_json::Value::Object(map)) => {
                map.get("channel").and_then(|v| v.as_str()) == Some("native-messaging")
            }
            _ => false,
        };
        if !has_auth {
            return Err(Response::error(
                &env.id,
                ERR_ENVELOPE,
                "Missing native-messaging auth context",
            ));
        }
    }

    Ok(&env.kind)
}

pub fn encode_frame(response: &Response) -> Vec<u8> {
    let json_bytes = serde_json::to_vec(response).unwrap_or_default();
    let len = json_bytes.len() as u32;
    let mut out = Vec::with_capacity(4 + json_bytes.len());
    out.extend_from_slice(&len.to_ne_bytes());
    out.extend_from_slice(&json_bytes);
    out
}

pub fn read_frame<R: Read>(reader: &mut R) -> std::io::Result<Option<String>> {
    let mut len_bytes = [0u8; 4];
    match reader.read_exact(&mut len_bytes) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(e) => return Err(e),
    }

    let len = u32::from_ne_bytes(len_bytes) as usize;
    if len > MAX_FRAME_BYTES {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "frame length exceeds maximum limit",
        ));
    }

    let mut buf = vec![0u8; len];
    reader.read_exact(&mut buf)?;
    Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
}
