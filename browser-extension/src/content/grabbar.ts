import { sendMessage } from "../messaging/webext";
import { getCapturedStreams } from "./interceptor";

interface ActiveTarget {
  element: HTMLElement;
  url: string;
  filename: string;
  label: string;
  isVideo: boolean;
  isAudio: boolean;
}

interface QualityOption {
  id: string;
  label: string;
  badge: string;
  container: string;
  detail: string;
  sizeText?: string;
  formatSource?: unknown;
}

let hostElement: HTMLDivElement | null = null;
let shadowRoot: ShadowRoot | null = null;
let pillElement: HTMLDivElement | null = null;
let panelElement: HTMLDivElement | null = null;
let currentTarget: ActiveTarget | null = null;
let hideTimer: number | null = null;
let isMenuOpen = false;
let isAnalyzing = false;

const GRAB_BAR_CSS = `
  :host {
    all: initial;
    position: absolute;
    z-index: 2147483647;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }

  .grabit-grab-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    background: rgba(11, 17, 27, 0.94);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(6, 182, 212, 0.52);
    border-radius: 9999px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.55), 0 0 14px rgba(6, 182, 212, 0.22);
    color: #f8fafc;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    pointer-events: auto;
    opacity: 0;
    transform: translateY(-4px) scale(0.96);
    transition: opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background 0.15s, border-color 0.15s;
    user-select: none;
    line-height: 1;
    white-space: nowrap;
  }

  .grabit-grab-pill.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .grabit-grab-pill:hover, .grabit-grab-pill.active {
    background: rgba(17, 25, 39, 0.98);
    border-color: rgba(34, 211, 238, 0.85);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.65), 0 0 18px rgba(6, 182, 212, 0.35);
  }

  .grabit-icon {
    width: 15px;
    height: 15px;
    color: #22d3ee;
    flex-shrink: 0;
  }

  .grabit-spinner {
    animation: grabit-spin 0.85s linear infinite;
  }

  @keyframes grabit-spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  .grabit-text {
    color: #f1f5f9;
  }

  .grabit-badge {
    font-size: 10px;
    padding: 2px 6px;
    background: rgba(249, 115, 22, 0.22);
    color: #fdba74;
    border-radius: 6px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .grabit-chevron {
    width: 12px;
    height: 12px;
    color: #94a3b8;
    transition: transform 0.2s ease;
  }

  .grabit-chevron.open {
    transform: rotate(180deg);
  }

  .grabit-quality-panel {
    display: none;
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 290px;
    background: rgba(11, 17, 27, 0.97);
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    border: 1px solid rgba(6, 182, 212, 0.42);
    border-radius: 12px;
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.75), 0 0 20px rgba(6, 182, 212, 0.16);
    color: #f8fafc;
    padding: 10px;
    box-sizing: border-box;
    pointer-events: auto;
    user-select: none;
    animation: grabit-fadein 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes grabit-fadein {
    from { opacity: 0; transform: translateY(-6px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .grabit-quality-panel.visible {
    display: block;
  }

  .grabit-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 6px 8px 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    margin-bottom: 6px;
  }

  .grabit-panel-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #22d3ee;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .grabit-panel-close {
    background: none;
    border: none;
    color: #94a3b8;
    cursor: pointer;
    padding: 2px 4px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    line-height: 1;
    transition: color 0.15s, background 0.15s;
  }

  .grabit-panel-close:hover {
    color: #f1f5f9;
    background: rgba(255, 255, 255, 0.1);
  }

  .grabit-panel-loading {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 18px 10px;
    justify-content: center;
    font-size: 12px;
    color: #cbd5e1;
  }

  .grabit-options-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 250px;
    overflow-y: auto;
  }

  .grabit-options-list::-webkit-scrollbar {
    width: 4px;
  }

  .grabit-options-list::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.2);
    border-radius: 4px;
  }

  .grabit-option-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 7px 10px;
    border-radius: 8px;
    cursor: pointer;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid transparent;
    transition: background 0.15s, border-color 0.15s, transform 0.1s;
  }

  .grabit-option-item:hover {
    background: rgba(6, 182, 212, 0.12);
    border-color: rgba(34, 211, 238, 0.42);
    transform: translateX(2px);
  }

  .grabit-option-left {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow: hidden;
  }

  .grabit-opt-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    background: rgba(6, 182, 212, 0.22);
    color: #67e8f9;
    letter-spacing: 0.4px;
    flex-shrink: 0;
  }

  .grabit-opt-badge.audio {
    background: rgba(249, 115, 22, 0.22);
    color: #fdba74;
  }

  .grabit-opt-info {
    display: flex;
    flex-direction: column;
    gap: 1px;
    overflow: hidden;
  }

  .grabit-opt-label {
    font-size: 12px;
    font-weight: 500;
    color: #f1f5f9;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  .grabit-opt-detail {
    font-size: 10px;
    color: #94a3b8;
  }

  .grabit-opt-right {
    font-size: 11px;
    color: #cbd5e1;
    font-weight: 500;
    flex-shrink: 0;
    margin-left: 8px;
  }

  .grabit-success {
    color: #4ade80 !important;
  }
`;

function createShadowDom() {
  if (hostElement) return;

  hostElement = document.createElement("div");
  hostElement.id = "grabit-grab-bar-root";
  shadowRoot = hostElement.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = GRAB_BAR_CSS;
  shadowRoot.appendChild(style);

  pillElement = document.createElement("div");
  pillElement.className = "grabit-grab-pill";
  pillElement.innerHTML = `
    <svg class="grabit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
      <polyline points="7 10 12 15 17 10"></polyline>
      <line x1="12" y1="15" x2="12" y2="3"></line>
    </svg>
    <span class="grabit-text">Grab with Grabit</span>
    <span class="grabit-badge">HD</span>
    <svg class="grabit-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>
  `;

  panelElement = document.createElement("div");
  panelElement.className = "grabit-quality-panel";

  // Prevent click propagation from grab bar to video player
  pillElement.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    handlePillClick();
  });

  pillElement.addEventListener("mouseenter", () => {
    clearHideTimer();
  });

  pillElement.addEventListener("mouseleave", () => {
    if (!isMenuOpen) scheduleHide();
  });

  panelElement.addEventListener("mouseenter", () => {
    clearHideTimer();
  });

  panelElement.addEventListener("mouseleave", () => {
    scheduleHide();
  });

  shadowRoot.appendChild(pillElement);
  shadowRoot.appendChild(panelElement);
  document.documentElement.appendChild(hostElement);

  // Close panel on Esc or outside click
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isMenuOpen) {
      closeQualityPanel();
    }
  });

  document.addEventListener("click", (e) => {
    if (isMenuOpen && hostElement && !hostElement.contains(e.target as Node)) {
      closeQualityPanel();
    }
  });
}

function clearHideTimer() {
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function closeQualityPanel() {
  isMenuOpen = false;
  if (panelElement) panelElement.classList.remove("visible");
  if (pillElement) {
    pillElement.classList.remove("active");
    const chevron = pillElement.querySelector(".grabit-chevron");
    if (chevron) chevron.classList.remove("open");
  }
}

async function handlePillClick() {
  if (!currentTarget || !pillElement || !panelElement) return;

  if (isMenuOpen) {
    closeQualityPanel();
    return;
  }

  isMenuOpen = true;
  pillElement.classList.add("active");
  const chevron = pillElement.querySelector(".grabit-chevron");
  if (chevron) chevron.classList.add("open");

  // Show panel in analyzing / loading state
  panelElement.innerHTML = `
    <div class="grabit-panel-header">
      <div class="grabit-panel-title">
        <svg class="grabit-icon grabit-spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
          <path d="M12 2a10 10 0 0 1 10 10"></path>
        </svg>
        Analyzing media...
      </div>
      <button class="grabit-panel-close" title="Close">✕</button>
    </div>
    <div class="grabit-panel-loading">
      <span>Probing formats & qualities...</span>
    </div>
  `;
  panelElement.classList.add("visible");

  const closeBtn = panelElement.querySelector(".grabit-panel-close");
  closeBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeQualityPanel();
  });

  await loadAndDisplayQualities();
}

function formatBytesSimple(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `~${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

async function loadAndDisplayQualities() {
  if (!currentTarget || !panelElement) return;

  isAnalyzing = true;
  let options: QualityOption[] = [];

  try {
    // 1. Request deep format analysis via background / native host
    const res = (await sendMessage({
      type: "ext.analyze",
      url: currentTarget.url,
    })) as {
      ok: boolean;
      resource?: {
        formats?: Array<{
          id?: string;
          label?: string;
          group?: string;
          container?: string;
          sizeBytes?: number;
          source?: unknown;
        }>;
        title?: string;
      };
    };

    if (res?.ok && Array.isArray(res.resource?.formats) && res.resource.formats.length > 0) {
      const rawFormats = res.resource.formats;
      for (const fmt of rawFormats) {
        const isAudioOnly = fmt.group === "audio" || fmt.container === "mp3" || fmt.container === "m4a";
        options.push({
          id: fmt.id || `${fmt.container}_${fmt.label}`,
          label: fmt.label || (isAudioOnly ? "Audio Track" : "Video Format"),
          badge: isAudioOnly ? "AUDIO" : fmt.label?.toUpperCase() || fmt.container?.toUpperCase() || "HD",
          container: fmt.container?.toUpperCase() || "MP4",
          detail: isAudioOnly ? "Audio Stream" : `${fmt.container?.toUpperCase() || "MP4"} Video`,
          sizeText: formatBytesSimple(fmt.sizeBytes),
          formatSource: fmt.source,
        });
      }
    }
  } catch {
    // Fall back to stream inspection
  }

  // 2. Synthesize smart options if backend returned few or none
  if (options.length === 0) {
    if (currentTarget.isVideo) {
      options = [
        {
          id: "1080p",
          label: "1080p Full HD",
          badge: "1080P",
          container: "MP4",
          detail: "Best 1080p Video + Audio",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080]/best",
            convertToAudio: false,
          },
        },
        {
          id: "720p",
          label: "720p HD",
          badge: "720P",
          container: "MP4",
          detail: "Standard HD Video",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720]/best",
            convertToAudio: false,
          },
        },
        {
          id: "480p",
          label: "480p Standard",
          badge: "480P",
          container: "MP4",
          detail: "Balanced Quality & Size",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[height<=480]/best",
            convertToAudio: false,
          },
        },
        {
          id: "360p",
          label: "360p Compact",
          badge: "360P",
          container: "MP4",
          detail: "Compact / Fast Download",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360]/best",
            convertToAudio: false,
          },
        },
        {
          id: "best_auto",
          label: "Best Quality (Auto)",
          badge: "BEST",
          container: "AUTO",
          detail: "Maximum Available Resolution",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestvideo+bestaudio/best",
            convertToAudio: false,
          },
        },
        {
          id: "audio_mp3",
          label: "Audio Only (MP3)",
          badge: "AUDIO",
          container: "MP3",
          detail: "High Quality Audio Track",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "bestaudio/best",
            convertToAudio: true,
            audioFormat: "mp3",
          },
        },
      ];
    } else if (currentTarget.isAudio) {
      options = [
        {
          id: "audio_hq",
          label: "High Quality MP3",
          badge: "AUDIO",
          container: "MP3",
          detail: "320 kbps Audio",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "ba/b",
            convertToAudio: true,
            audioFormat: "mp3",
          },
        },
        {
          id: "audio_orig",
          label: "Original Audio Stream",
          badge: "STREAM",
          container: "ORIG",
          detail: "Direct Source Stream",
          formatSource: {
            kind: "mediaExtractor",
            url: currentTarget.url,
            formatSpec: "ba/b",
            convertToAudio: true,
            audioFormat: "m4a",
          },
        },
      ];
    } else {
      options = [
        {
          id: "direct_orig",
          label: "Direct Download",
          badge: "ORIG",
          container: currentTarget.filename.split(".").pop()?.toUpperCase() || "FILE",
          detail: "Original Media File",
        },
      ];
    }
  }

  // 3. Always merge live sniffed HLS / DASH / Direct network streams (cross-iframe + in-page)
  try {
    const bgStreamsRes = (await sendMessage({ type: "ext.getTabStreams" }).catch(() => null)) as
      | { streams?: Array<{ url: string; kind: string; type: string; label: string; sizeBytes?: number }> }
      | null;
    const mergedStreams: Array<{ url: string; kind: string; type: string; label: string; sizeBytes?: number }> = [];
    const seenStreamUrls = new Set<string>();
    for (const s of bgStreamsRes?.streams ?? []) {
      if (s.url && !seenStreamUrls.has(s.url)) {
        seenStreamUrls.add(s.url);
        mergedStreams.push(s);
      }
    }
    for (const c of getCapturedStreams()) {
      if (c.url && !seenStreamUrls.has(c.url)) {
        seenStreamUrls.add(c.url);
        mergedStreams.push(c);
      }
    }
    const filtered = currentTarget.isAudio && !currentTarget.isVideo
      ? mergedStreams.filter((s) => s.kind === "audio" || s.type === "hls")
      : mergedStreams;
    const streamOptions: QualityOption[] = filtered.slice(0, 6).map((c, idx) => ({
      id: `stream_${c.type}_${idx}`,
      label: c.label,
      badge: c.type.toUpperCase(),
      container: c.type === "direct" ? (c.kind === "audio" ? "MP3" : "MP4") : c.type.toUpperCase(),
      detail: c.type === "hls" ? "Sniffed HLS Stream" : c.type === "dash" ? "Sniffed DASH Stream" : "Sniffed Direct Stream",
      sizeText: formatBytesSimple(c.sizeBytes),
      formatSource:
        c.type === "hls"
          ? { kind: "hls", playlistUrl: c.url }
          : c.type === "dash"
          ? { kind: "dash", mpdUrl: c.url, representationId: "" }
          : { kind: "direct", url: c.url },
    }));
    if (streamOptions.length > 0) {
      options = [...streamOptions, ...options];
    }
  } catch {
    /* ignore stream merge failures */
  }

  isAnalyzing = false;
  renderQualityOptions(options);
}

function renderQualityOptions(options: QualityOption[]) {
  if (!panelElement || !currentTarget) return;

  panelElement.innerHTML = `
    <div class="grabit-panel-header">
      <div class="grabit-panel-title">
        <svg class="grabit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="5 3 19 12 5 21 5 3"></polygon>
        </svg>
        Select Download Quality
      </div>
      <button class="grabit-panel-close" title="Close">✕</button>
    </div>
    <div class="grabit-options-list"></div>
  `;

  const closeBtn = panelElement.querySelector(".grabit-panel-close");
  closeBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeQualityPanel();
  });

  const listEl = panelElement.querySelector(".grabit-options-list");
  if (!listEl) return;

  for (const opt of options) {
    const item = document.createElement("div");
    item.className = "grabit-option-item";
    const isAudio = opt.badge.toLowerCase().includes("audio");
    item.innerHTML = `
      <div class="grabit-option-left">
        <span class="grabit-opt-badge ${isAudio ? "audio" : ""}">${opt.badge}</span>
        <div class="grabit-opt-info">
          <span class="grabit-opt-label">${opt.label}</span>
          <span class="grabit-opt-detail">${opt.detail}</span>
        </div>
      </div>
      <div class="grabit-opt-right">${opt.sizeText || ""}</div>
    `;

    item.addEventListener("click", (e) => {
      e.stopPropagation();
      executeDownload(opt);
    });

    listEl.appendChild(item);
  }
}

async function executeDownload(opt: QualityOption) {
  if (!currentTarget || !pillElement) return;

  const textEl = pillElement.querySelector(".grabit-text");
  const badgeEl = pillElement.querySelector(".grabit-badge") as HTMLElement;
  if (textEl) textEl.textContent = `Starting ${opt.label}...`;

  closeQualityPanel();

  try {
    let chosenFilename = currentTarget.filename;
    if (opt.badge.toLowerCase().includes("audio") && !chosenFilename.endsWith(".mp3")) {
      chosenFilename = chosenFilename.replace(/\.[^/.]+$/, "") + ".mp3";
    }

    const res = (await sendMessage({
      type: "ext.download",
      url: currentTarget.url,
      filename: chosenFilename,
      formatSource: opt.formatSource,
    })) as { ok: boolean; id?: string; appRunning?: boolean; message?: string };

    if (res?.ok) {
      if (textEl) {
        textEl.textContent = "Sent to Grabit ✓";
        textEl.classList.add("grabit-success");
      }
      if (badgeEl) badgeEl.style.display = "none";
    } else {
      if (textEl) textEl.textContent = res?.message || "Failed to send";
    }
  } catch {
    if (textEl) textEl.textContent = "Error connecting";
  }

  setTimeout(() => {
    hide();
  }, 1600);
}

function show(target: ActiveTarget) {
  createShadowDom();
  if (!hostElement || !pillElement) return;

  clearHideTimer();
  currentTarget = target;

  const rect = target.element.getBoundingClientRect();
  const scrollX = window.scrollX || window.pageXOffset;
  const scrollY = window.scrollY || window.pageYOffset;

  // Position pill at top-right of element with 12px margin
  const top = scrollY + Math.max(rect.top + 10, 10);
  const left = scrollX + Math.max(rect.right - 230, 10);

  hostElement.style.top = `${top}px`;
  hostElement.style.left = `${left}px`;

  const textEl = pillElement.querySelector(".grabit-text");
  const badgeEl = pillElement.querySelector(".grabit-badge") as HTMLElement;
  if (textEl) {
    textEl.textContent = target.label;
    textEl.classList.remove("grabit-success");
  }
  if (badgeEl) {
    badgeEl.style.display = "inline-block";
    const ext = target.filename.split(".").pop()?.toUpperCase() || (target.isVideo ? "HD" : "MEDIA");
    badgeEl.textContent = ext;
  }

  pillElement.classList.add("visible");
}

function scheduleHide() {
  if (isMenuOpen || isAnalyzing) return;
  clearHideTimer();
  hideTimer = window.setTimeout(() => {
    hide();
  }, 450);
}

function hide() {
  if (isMenuOpen || isAnalyzing) return;
  if (pillElement) {
    pillElement.classList.remove("visible");
  }
  closeQualityPanel();
  currentTarget = null;
}

function isBlockedEmbedUrl(src: string): boolean {
  const lower = src.toLowerCase();
  return (
    !lower.startsWith("http") ||
    lower.includes("recaptcha") ||
    lower.includes("doubleclick.net") ||
    lower.includes("googlesyndication") ||
    lower.includes("googletagmanager") ||
    lower.includes("adservice") ||
    lower.includes("facebook.com/plugins/like") ||
    lower.includes("accounts.google.com") ||
    lower.includes("stripe.com") ||
    lower.includes("hcaptcha") ||
    lower.includes("challenges.cloudflare.com")
  );
}

function sanitizeMediaTitle(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/^\(\d+\)\s*/, "")
    .replace(/ - YouTube$/i, "")
    .replace(/[|\\/?%*:|"<>_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100)
    .trim();
  return cleaned || fallback;
}

function isYouTubeNonVideoPage(): boolean {
  if (!window.location.hostname.includes("youtube.com")) return false;
  const p = window.location.pathname.replace(/\/+$/, "");
  return p === "" || p === "/results" || p.startsWith("/feed");
}

function extractTargetFromElement(el: HTMLElement, clientX?: number, clientY?: number): ActiveTarget | null {
  // 1. YouTube player hook (never grab the homepage feed itself)
  if (window.location.hostname.includes("youtube.com")) {
    if (isYouTubeNonVideoPage()) {
      const cardLink = el.closest("a[href*='/watch?v='], a[href*='/shorts/']") as HTMLAnchorElement | null;
      if (cardLink?.href) {
        const cardContainer = cardLink.closest(
          "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer"
        );
        const titleNode = cardContainer?.querySelector("#video-title, h3 a[title]");
        const cardTitle =
          titleNode?.getAttribute("title") ||
          titleNode?.textContent ||
          cardLink.getAttribute("title") ||
          cardLink.getAttribute("aria-label") ||
          "YouTube Video";
        return {
          element: cardLink,
          url: cardLink.href,
          filename: `${sanitizeMediaTitle(cardTitle, "YouTube Video")}.mp4`,
          label: "Download YouTube Video",
          isVideo: true,
          isAudio: false,
        };
      }
      return null;
    }
    const player = el.closest("#movie_player, .html5-video-player");
    if (player) {
      const title = document.title.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/i, "").trim() || "YouTube Video";
      return {
        element: player as HTMLElement,
        url: window.location.href,
        filename: `${sanitizeMediaTitle(title, "YouTube Video")}.mp4`,
        label: "Download YouTube Video",
        isVideo: true,
        isAudio: false,
      };
    }
  }

  // 1b. Piercing overlay detection: custom players (Video.js, JWPlayer, Plyr, TikTok, Vimeo, etc.)
  // place transparent control <div>s above <video> or <iframe>. Check elementsFromPoint!
  let videoEl: HTMLVideoElement | null =
    el instanceof HTMLVideoElement
      ? el
      : (el.closest("video") as HTMLVideoElement | null) || el.querySelector("video");
  let iframeEl: HTMLIFrameElement | null =
    el instanceof HTMLIFrameElement
      ? el
      : (el.closest("iframe") as HTMLIFrameElement | null);

  if (!videoEl && !iframeEl && typeof clientX === "number" && typeof clientY === "number") {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const node of stack) {
      if (node instanceof HTMLVideoElement) {
        videoEl = node;
        break;
      }
      if (node instanceof HTMLIFrameElement) {
        iframeEl = node;
        break;
      }
    }
  }

  // 2. Generic Video Element (supports ALL 1800+ websites via yt-dlp + captured HLS/DASH streams!)
  if (videoEl) {
    const rect = videoEl.getBoundingClientRect();
    if (rect.width >= 120 && rect.height >= 90) {
      let src = videoEl.currentSrc || videoEl.src;
      if (!src || src.startsWith("blob:")) {
        const captured = getCapturedStreams();
        if (captured.length > 0) {
          src = captured[0].url;
        } else {
          // Universal fallback: pass page URL so Grabit's 1800+ site engine extracts it
          src = window.location.href;
        }
      }

      if (src) {
        const cleanTitle = sanitizeMediaTitle(document.title, "Video");
        return {
          element: videoEl,
          url: src,
          filename: `${cleanTitle}.mp4`,
          label: "Grab with Grabit",
          isVideo: true,
          isAudio: false,
        };
      }
    }
  }

  // 2b. Embedded Player Iframe (<iframe src="...">)
  if (iframeEl) {
    const rect = iframeEl.getBoundingClientRect();
    if (rect.width >= 200 && rect.height >= 140) {
      const rawSrc = iframeEl.src || iframeEl.getAttribute("data-src") || "";
      if (rawSrc && !isBlockedEmbedUrl(rawSrc)) {
        const cleanTitle = sanitizeMediaTitle(document.title, "Embedded Media");
        return {
          element: iframeEl,
          url: rawSrc,
          filename: `${cleanTitle}.mp4`,
          label: "Download Embedded Media",
          isVideo: true,
          isAudio: false,
        };
      }
    }
  }

  // 3. Audio Element
  if (el instanceof HTMLAudioElement || el.querySelector("audio")) {
    const audio = (el instanceof HTMLAudioElement ? el : el.querySelector("audio")) as HTMLAudioElement;
    let src = audio.currentSrc || audio.src;
    if (!src || src.startsWith("blob:")) {
      const captured = getCapturedStreams().find((s) => s.kind === "audio");
      src = captured?.url || window.location.href;
    }
    if (src) {
      return {
        element: audio,
        url: src,
        filename: `${sanitizeMediaTitle(document.title, "Audio")}.mp3`,
        label: "Download Audio",
        isVideo: false,
        isAudio: true,
      };
    }
  }

  // 4. High-Res Image
  if (el instanceof HTMLImageElement) {
    const rect = el.getBoundingClientRect();
    if (rect.width >= 300 && rect.height >= 250) {
      const src = el.currentSrc || el.src;
      if (src && /^https?:/i.test(src)) {
        const ext = src.split(".").pop()?.split("?")[0] || "jpg";
        return {
          element: el,
          url: src,
          filename: `${sanitizeMediaTitle(el.alt || "", "Image")}.${ext}`,
          label: "Download Image",
          isVideo: false,
          isAudio: false,
        };
      }
    }
  }

  return null;
}

export function initGrabBar(): void {
  let moveThrottle = 0;

  document.addEventListener(
    "mousemove",
    (e) => {
      const now = Date.now();
      if (now - moveThrottle < 60) return;
      moveThrottle = now;

      const target = e.target as HTMLElement;
      if (!target) return;

      // If over pill or open menu, keep visible
      if (hostElement && hostElement.contains(target)) return;
      if (isMenuOpen) return;

      const active = extractTargetFromElement(target, e.clientX, e.clientY);
      if (active) {
        show(active);
      } else if (currentTarget && !currentTarget.element.contains(target)) {
        scheduleHide();
      }
    },
    { passive: true }
  );

  window.addEventListener(
    "scroll",
    () => {
      if (currentTarget && !isMenuOpen) {
        show(currentTarget);
      }
    },
    { passive: true }
  );
}
