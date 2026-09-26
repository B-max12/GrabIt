use super::headers::resolve_user_agent;
use crate::errors::Result;
use crate::settings::AppSettings;
use reqwest::{Client, Proxy};
use std::time::Duration;

pub fn build_client(settings: &AppSettings) -> Result<Client> {
    let mut builder = Client::builder()
        .timeout(Duration::from_secs(settings.network_timeout_sec as u64))
        .connect_timeout(Duration::from_secs(15))
        .pool_max_idle_per_host(8)
        .user_agent(resolve_user_agent(
            &settings.user_agent_preset,
            &settings.custom_user_agent,
        ))
        .redirect(reqwest::redirect::Policy::limited(10));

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
