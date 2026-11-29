use std::collections::HashMap;
use std::time::Duration;
use reqwest::{Client, Proxy};

use super::headers::{build_extra_headers, resolve_user_agent};
use crate::errors::Result;
use crate::settings::AppSettings;

pub fn build_client(settings: &AppSettings) -> Result<Client> {
    build_client_with_headers(settings, &HashMap::new())
}

pub fn build_client_with_headers(
    settings: &AppSettings,
    extra_headers: &HashMap<String, String>,
) -> Result<Client> {
    let custom_ua = extra_headers
        .iter()
        .find(|(k, v)| k.eq_ignore_ascii_case("user-agent") && !v.trim().is_empty())
        .map(|(_, v)| v.clone());

    let ua = custom_ua.unwrap_or_else(|| {
        resolve_user_agent(&settings.user_agent_preset, &settings.custom_user_agent)
    });

    let read_timeout_secs = (settings.network_timeout_sec as u64).max(30);

    let mut builder = Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(read_timeout_secs))
        .tcp_nodelay(true)
        .tcp_keepalive(Some(Duration::from_secs(30)))
        .pool_max_idle_per_host(32)
        .user_agent(ua)
        .redirect(reqwest::redirect::Policy::limited(10));

    let header_map = build_extra_headers(extra_headers);
    if !header_map.is_empty() {
        builder = builder.default_headers(header_map);
    }

    if settings.proxy_enabled && !settings.proxy_host.trim().is_empty() {
        let proxy_scheme = if settings.proxy_type == "socks5" {
            "socks5"
        } else {
            "http"
        };

        let proxy_url = if settings.proxy_auth && !settings.proxy_user.is_empty() {
            format!(
                "{}://{}:{}@{}:{}",
                proxy_scheme,
                settings.proxy_user,
                settings.proxy_pass,
                settings.proxy_host,
                settings.proxy_port
            )
        } else {
            format!(
                "{}://{}:{}",
                proxy_scheme, settings.proxy_host, settings.proxy_port
            )
        };

        if let Ok(proxy) = Proxy::all(&proxy_url) {
            builder = builder.proxy(proxy);
        }
    }

    let client = builder.build()?;
    Ok(client)
}
