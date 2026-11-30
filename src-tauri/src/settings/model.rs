use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NotificationEvents {
    pub download_complete: bool,
    pub download_failed: bool,
    pub queue_complete: bool,
    pub disk_space_warning: bool,
}

impl Default for NotificationEvents {
    fn default() -> Self {
        Self {
            download_complete: true,
            download_failed: true,
            queue_complete: true,
            disk_space_warning: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UserCategory {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub path: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutingRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub match_category: Option<String>,
    pub match_extensions: Vec<String>,
    pub target_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub accent_color: String,
    pub sidebar_collapsed: bool,
    pub notifications_enabled: bool,
    pub sound_enabled: bool,
    pub default_download_dir: String,
    pub max_concurrent_downloads: u32,
    pub speed_limit_enabled: bool,
    pub speed_limit_bytes_per_sec: u64,
    pub auto_start: bool,
    pub minimize_to_tray: bool,
    pub close_to_tray: bool,
    pub clear_completed_on_exit: bool,
    pub check_clipboard: bool,
    pub dark_theme_override: Option<String>,
    pub duplicate_action: String,
    pub user_categories: Vec<UserCategory>,
    pub network_timeout_sec: u32,
    pub max_retries: u32,
    pub retry_delay_sec: u32,
    pub proxy_enabled: bool,
    pub proxy_type: String,
    pub proxy_host: String,
    pub proxy_port: u16,
    pub proxy_auth: bool,
    pub proxy_user: String,
    pub proxy_pass: String,
    pub user_agent_preset: String,
    pub custom_user_agent: String,
    pub rate_limit_window_sec: u32,
    pub log_level: String,
    pub disk_min_free_bytes: u64,
    pub auto_resume_on_launch: bool,
    pub sound_volume: f32,
    pub notification_events: NotificationEvents,
    pub schedule_enabled: bool,
    pub schedule_start: String,
    pub schedule_end: String,
    pub telemetry_disabled: bool,
    #[serde(default)]
    pub extract_subtitles: bool,
    #[serde(default = "default_subtitle_languages")]
    pub subtitle_languages: String,
    #[serde(default)]
    pub embed_thumbnails: bool,
    #[serde(default)]
    pub auto_extract_archives: bool,
    #[serde(default)]
    pub auto_extract_delete_archive: bool,
    #[serde(default)]
    pub post_download_script: String,
    #[serde(default)]
    pub smart_routing_rules: Vec<RoutingRule>,
    #[serde(default)]
    pub web_remote_enabled: bool,
    #[serde(default = "default_web_remote_port")]
    pub web_remote_port: u16,
    #[serde(default = "default_web_remote_pin")]
    pub web_remote_pin: String,
    #[serde(default)]
    pub aria2_enabled: bool,
    #[serde(default = "default_aria2_connections")]
    pub aria2_connections: u32,
    #[serde(default = "default_aria2_split_size")]
    pub aria2_split_size_mb: u32,
    #[serde(default)]
    pub cookies_browser: String,
    #[serde(default)]
    pub sponsorblock_enabled: bool,
    #[serde(default = "default_true")]
    pub embed_metadata: bool,
    #[serde(default)]
    pub use_download_archive: bool,
    #[serde(default = "default_true")]
    pub auto_update_ytdlp_on_error: bool,
}

fn default_true() -> bool {
    true
}

fn default_aria2_connections() -> u32 {
    16
}

fn default_aria2_split_size() -> u32 {
    1
}

fn default_subtitle_languages() -> String {
    "en".to_string()
}

fn default_web_remote_port() -> u16 {
    9876
}

fn default_web_remote_pin() -> String {
    "1234".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent_color: "aureate".to_string(),
            sidebar_collapsed: false,
            notifications_enabled: true,
            sound_enabled: false,
            default_download_dir: "Downloads".to_string(),
            max_concurrent_downloads: 3,
            speed_limit_enabled: false,
            speed_limit_bytes_per_sec: 0,
            auto_start: false,
            minimize_to_tray: true,
            close_to_tray: false,
            clear_completed_on_exit: false,
            check_clipboard: true,
            dark_theme_override: None,
            duplicate_action: "ask".to_string(),
            user_categories: Vec::new(),
            network_timeout_sec: 30,
            max_retries: 3,
            retry_delay_sec: 5,
            proxy_enabled: false,
            proxy_type: "http".to_string(),
            proxy_host: String::new(),
            proxy_port: 8080,
            proxy_auth: false,
            proxy_user: String::new(),
            proxy_pass: String::new(),
            user_agent_preset: "default".to_string(),
            custom_user_agent: String::new(),
            rate_limit_window_sec: 1,
            log_level: "info".to_string(),
            disk_min_free_bytes: 104857600, // 100 MB
            auto_resume_on_launch: true,
            sound_volume: 0.5,
            notification_events: NotificationEvents::default(),
            schedule_enabled: false,
            schedule_start: "02:00".to_string(),
            schedule_end: "06:00".to_string(),
            telemetry_disabled: true,
            extract_subtitles: false,
            subtitle_languages: "en".to_string(),
            embed_thumbnails: false,
            auto_extract_archives: false,
            auto_extract_delete_archive: false,
            post_download_script: String::new(),
            smart_routing_rules: Vec::new(),
            web_remote_enabled: false,
            web_remote_port: 9876,
            web_remote_pin: "1234".to_string(),
            aria2_enabled: false,
            aria2_connections: 16,
            aria2_split_size_mb: 1,
            cookies_browser: String::new(),
            sponsorblock_enabled: false,
            embed_metadata: true,
            use_download_archive: false,
            auto_update_ytdlp_on_error: true,
        }
    }
}
