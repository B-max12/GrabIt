import urllib.request
import re

req = urllib.request.Request(
    "https://audiomack.com/bollywood-songs/song/bandeya-rey-bandeya-simmba",
    headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
)

with urllib.request.urlopen(req, timeout=10) as resp:
    html = resp.read().decode("utf-8", errors="ignore")
    # Search for all strings ending in .mp3, .m3u8, .mp4, .m4a or audiomack stream
    streams = re.findall(r"https?://[^\s\"\'\\]+?\.(?:mp3|m4a|m3u8|mp4|aac|flac|wav)", html)
    print("Direct media matches:", set(streams))
    # Also search for streaming domain patterns
    matches = set()
    for m in re.finditer(r"https?://[^\s\"\'\\]*?(?:stream|audio|song|music)[^\s\"\'\\]*", html):
        val = m.group(0)
        if any(ext in val for ext in [".mp3", ".m4a", ".m3u8", "stream", "hls", "audio"]):
            matches.add(val)
    print("Matches count:", len(matches))
    for m in list(matches)[:10]:
        print("  ->", m)
