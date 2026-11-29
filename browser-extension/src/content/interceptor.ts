// Network & Media Stream Interceptor
// Intercepts media playlist URLs (.m3u8, .mpd) and direct video streams.

export interface CapturedStream {
  url: string;
  kind: "video" | "audio";
  type: "hls" | "dash" | "direct";
  label: string;
  timestamp: number;
}

const capturedStreams = new Map<string, CapturedStream>();

export function getCapturedStreams(): CapturedStream[] {
  return Array.from(capturedStreams.values()).sort((a, b) => b.timestamp - a.timestamp);
}

export function registerStream(url: string): CapturedStream | null {
  if (!url || !url.startsWith("http")) return null;
  const lower = url.toLowerCase();

  let type: "hls" | "dash" | "direct" | null = null;
  let kind: "video" | "audio" = "video";
  let label = "Media Stream";

  if (lower.includes(".m3u8") || lower.includes("/hls/")) {
    type = "hls";
    label = "HLS Stream (.m3u8)";
  } else if (lower.includes(".mpd") || lower.includes("/dash/")) {
    type = "dash";
    label = "DASH Manifest (.mpd)";
  } else if (lower.match(/\.(mp4|webm|mkv|mov)(\?|$)/)) {
    type = "direct";
    label = "Direct Video";
  } else if (lower.match(/\.(mp3|m4a|aac|opus|flac|wav)(\?|$)/)) {
    type = "direct";
    kind = "audio";
    label = "Audio Track";
  }

  if (!type) return null;

  const stream: CapturedStream = {
    url,
    kind,
    type,
    label,
    timestamp: Date.now(),
  };

  capturedStreams.set(url, stream);

  // Notify active grab bar and page
  window.dispatchEvent(new CustomEvent("grabit:stream-captured", { detail: stream }));
  return stream;
}

export function initNetworkInterceptor(): void {
  // 1. Observe dynamically added video and audio sources
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of Array.from(mutation.addedNodes)) {
        if (node instanceof HTMLMediaElement) {
          if (node.src) registerStream(node.src);
          if (node.currentSrc) registerStream(node.currentSrc);
        } else if (node instanceof HTMLSourceElement && node.src) {
          registerStream(node.src);
        } else if (node instanceof HTMLElement) {
          const medias = node.querySelectorAll<HTMLMediaElement>("video, audio, source");
          medias.forEach((m) => {
            if ("src" in m && m.src) registerStream(m.src);
            if ("currentSrc" in m && m.currentSrc) registerStream(m.currentSrc);
          });
        }
      }
    }
  });

  observer.observe(document.documentElement || document.body, {
    childList: true,
    subtree: true,
  });

  // 2. Scan existing media elements immediately
  document.querySelectorAll<HTMLMediaElement>("video, audio, source").forEach((m) => {
    if ("src" in m && m.src) registerStream(m.src);
    if ("currentSrc" in m && m.currentSrc) registerStream(m.currentSrc);
  });

  // 3. Listen to media play events (which populates currentSrc after MSE / blob initialization)
  document.addEventListener(
    "play",
    (e) => {
      const target = e.target;
      if (target instanceof HTMLMediaElement) {
        if (target.currentSrc && !target.currentSrc.startsWith("blob:")) {
          registerStream(target.currentSrc);
        } else if (target.src && !target.src.startsWith("blob:")) {
          registerStream(target.src);
        }
      }
    },
    true
  );

  // 4. PerformanceObserver: sniff .m3u8, .mpd, .mp4, .mp3, .webm streams loaded via fetch/XHR/MSE
  try {
    const existing = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    for (const entry of existing) {
      if (entry.name) registerStream(entry.name);
    }

    if (typeof PerformanceObserver !== "undefined") {
      const perfObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name) registerStream(entry.name);
        }
      });
      perfObserver.observe({ type: "resource", buffered: true });
    }
  } catch {
    // PerformanceObserver not supported or restricted on this origin
  }
}
