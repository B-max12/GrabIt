use super::protocol::{self, Envelope, Response};

fn envelope(kind: &str, payload: serde_json::Value) -> Envelope {
    Envelope {
        v: 1,
        id: format!("req_{kind}"),
        kind: kind.into(),
        payload,
        auth: Some(serde_json::json!({ "channel": "native-messaging" })),
    }
}

#[test]
fn test_envelope_validation() {
    for kind in protocol::KNOWN_TYPES {
        let env = envelope(kind, serde_json::json!({}));
        assert_eq!(protocol::validate(&env).unwrap(), *kind);
    }
}

#[test]
fn test_envelope_rejections() {
    let mut bad_v = envelope("ping", serde_json::json!({}));
    bad_v.v = 99;
    assert_eq!(protocol::validate(&bad_v).unwrap_err().error.unwrap().code, protocol::ERR_VERSION);

    let bad_type = envelope("invalid_cmd", serde_json::json!({}));
    assert_eq!(protocol::validate(&bad_type).unwrap_err().error.unwrap().code, protocol::ERR_TYPE);

    let mut no_auth = envelope("download.request", serde_json::json!({}));
    no_auth.auth = None;
    assert_eq!(protocol::validate(&no_auth).unwrap_err().error.unwrap().code, protocol::ERR_ENVELOPE);
}

#[test]
fn test_frame_encoding_and_decoding() {
    let response = Response::ok("req_1", "ping.response", serde_json::json!({ "test": 123 }));
    let bytes = protocol::encode_frame(&response);
    let mut cursor = std::io::Cursor::new(bytes);
    let decoded = protocol::read_frame(&mut cursor).unwrap().unwrap();
    let parsed: Response = serde_json::from_str(&decoded).unwrap();
    assert_eq!(parsed, response);
}
