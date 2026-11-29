use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlatformOs {
    Linux,
    Windows,
    MacOS,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlatformArch {
    X86_64,
    Aarch64,
    Unknown,
}

pub fn current_os() -> PlatformOs {
    match std::env::consts::OS {
        "linux" => PlatformOs::Linux,
        "windows" => PlatformOs::Windows,
        "macos" => PlatformOs::MacOS,
        _ => PlatformOs::Unknown,
    }
}

pub fn current_arch() -> PlatformArch {
    match std::env::consts::ARCH {
        "x86_64" => PlatformArch::X86_64,
        "aarch64" => PlatformArch::Aarch64,
        _ => PlatformArch::Unknown,
    }
}

pub fn binary_filename(base: &str) -> String {
    if current_os() == PlatformOs::Windows {
        format!("{}.exe", base)
    } else {
        base.to_string()
    }
}

pub fn candidate_app_data_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let p = PathBuf::from(appdata);
        dirs.push(p.join("app.grabit.desktop"));
        dirs.push(p.join("grabit"));
    }
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
        let p = PathBuf::from(xdg);
        dirs.push(p.join("app.grabit.desktop"));
        dirs.push(p.join("grabit"));
    }
    if let Ok(home) = std::env::var("HOME") {
        let h = PathBuf::from(home);
        #[cfg(target_os = "macos")]
        {
            dirs.push(h.join("Library/Application Support/app.grabit.desktop"));
            dirs.push(h.join("Library/Application Support/grabit"));
        }
        #[cfg(not(target_os = "macos"))]
        {
            dirs.push(h.join(".local/share/app.grabit.desktop"));
            dirs.push(h.join(".local/share/grabit"));
        }
    }
    dirs
}

pub fn standard_app_data_dir() -> Option<PathBuf> {
    candidate_app_data_dirs().into_iter().next()
}

pub fn ytdlp_download_url() -> Option<&'static str> {
    match (current_os(), current_arch()) {
        (PlatformOs::Linux, PlatformArch::X86_64) => {
            Some("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux")
        }
        (PlatformOs::Linux, PlatformArch::Aarch64) => {
            Some("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64")
        }
        (PlatformOs::MacOS, _) => {
            Some("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos")
        }
        (PlatformOs::Windows, _) => {
            Some("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe")
        }
        _ => Some("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"),
    }
}

pub fn ffmpeg_download_url() -> Option<&'static str> {
    match (current_os(), current_arch()) {
        (PlatformOs::Linux, PlatformArch::X86_64) => {
            Some("https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz")
        }
        (PlatformOs::Linux, PlatformArch::Aarch64) => {
            Some("https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linuxarm64-gpl.tar.xz")
        }
        (PlatformOs::Windows, _) => {
            Some("https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip")
        }
        (PlatformOs::MacOS, _) => {
            Some("https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-macos-gpl.tar.xz")
        }
        _ => None,
    }
}

pub fn find_in_path(binary_name: &str) -> Option<PathBuf> {
    if let Some(paths) = std::env::var_os("PATH") {
        for path in std::env::split_paths(&paths) {
            let p = path.join(binary_name);
            if p.is_file() {
                return Some(p);
            }
            #[cfg(windows)]
            {
                let exe = path.join(format!("{}.exe", binary_name));
                if exe.is_file() {
                    return Some(exe);
                }
            }
        }
    }
    None
}
