#!/usr/bin/env bash
set -e

PREFIX="${PREFIX:-$HOME/.local}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=========================================="
echo "         Installing Grabit v2.5.0"
echo "=========================================="
echo "Installing to $PREFIX..."
mkdir -p "$PREFIX/bin" "$PREFIX/share/applications" "$PREFIX/share/icons/hicolor/128x128/apps"

if [ -f "$ROOT_DIR/src-tauri/target/release/grabit" ]; then
    install -Dm755 "$ROOT_DIR/src-tauri/target/release/grabit" "$PREFIX/bin/grabit"
    install -Dm755 "$ROOT_DIR/src-tauri/target/release/grabit-host" "$PREFIX/bin/grabit-host"
fi

if [ -f "$ROOT_DIR/grabit.desktop" ]; then
    install -Dm644 "$ROOT_DIR/grabit.desktop" "$PREFIX/share/applications/grabit.desktop"
fi

if [ -f "$ROOT_DIR/src-tauri/icons/128x128.png" ]; then
    install -Dm644 "$ROOT_DIR/src-tauri/icons/128x128.png" "$PREFIX/share/icons/hicolor/128x128/apps/grabit.png"
fi

rm -f "$PREFIX/bin/aurelis" "$PREFIX/bin/aurelis-host" "$PREFIX/share/applications/aurelis.desktop"

echo "Grabit installed successfully to $PREFIX/bin/grabit."
echo ""

# Check for media toolchain dependencies
HAS_FFMPEG=false
HAS_YTDLP=false

command -v ffmpeg &>/dev/null && HAS_FFMPEG=true
command -v yt-dlp &>/dev/null && HAS_YTDLP=true

if [ "$HAS_FFMPEG" = false ] || [ "$HAS_YTDLP" = false ]; then
    echo "--------------------------------------------------"
    echo "Media Engines Notice (FFmpeg & yt-dlp):"
    echo "To download YouTube/web videos and extract audio,"
    echo "FFmpeg and yt-dlp are recommended."
    echo "--------------------------------------------------"

    if command -v pacman &>/dev/null; then
        read -p "Would you like to install ffmpeg and yt-dlp via pacman now? [y/N] " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            sudo pacman -S --needed ffmpeg yt-dlp
        else
            echo "Skipped system packages. Grabit will manage them automatically inside the app."
        fi
    else
        echo "Grabit will offer to download and manage these packages automatically when launched."
    fi
fi

echo "All done! Run Grabit from your app launcher or by running: grabit"
