import { ext, sendMessage, storageGet, storageSet } from "../messaging/webext";
import { describeResource, isMediaPlatformUrl } from "../detection/detector";
import type { BridgeDownloadSummary, BridgeStatus } from "../messaging/bridge";

interface DetectionEntry {
  url: string;
  title: string;
  resources: { url: string; kind: "video" | "audio" | "image" | "file"; ext: string; filename: string }[];
}

interface TabStream {
  url: string;
  kind: "video" | "audio";
  type: "hls" | "dash" | "direct";
  label: string;
  ext: string;
  filename: string;
  sizeBytes?: number;
}

interface BatchItem {
  id: string;
  url: string;
  kind: "video" | "audio" | "document" | "image" | "archive";
  ext: string;
  filename: string;
  selected: boolean;
}

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let allBatchItems: BatchItem[] = [];
let activeFilter = "all";

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[i]}`;
}

function formatSpeed(bps?: number): string {
  if (!bps || bps <= 0) return "0 KB/s";
  return `${formatSize(bps)}/s`;
}

function setStatus(status: BridgeStatus) {
  const box = el<HTMLDivElement>("status");
  const text = el<HTMLSpanElement>("status-text");
  box.classList.toggle("connected", Boolean(status.connected && status.appRunning !== false));
  box.classList.toggle("partial", Boolean(status.connected && status.appRunning === false));
  if (!status.connected) {
    text.textContent = "Offline";
  } else if (status.appRunning === false) {
    text.textContent = "Standby";
  } else {
    text.textContent = `Grabit v${status.appVersion ?? "2.7.1"}`;
  }
}

function showResult(message: string, ok: boolean) {
  const result = el<HTMLParagraphElement>("result");
  result.textContent = message;
  result.classList.remove("hidden");
  result.classList.toggle("error", !ok);
}

function renderActiveDownloads(status: BridgeStatus) {
  const list = status.downloads ?? [];
  const activeCount = status.activeCount ?? list.filter((d) => d.status === "downloading").length;
  const badge = el<HTMLSpanElement>("active-count-badge");
  badge.textContent = String(list.length);
  badge.classList.toggle("hidden", list.length === 0);

  el<HTMLSpanElement>("total-speed").textContent = formatSpeed(status.totalSpeed);
  const container = el<HTMLDivElement>("active-list");
  container.innerHTML = "";

  if (list.length === 0) {
    container.innerHTML = `<p class="muted empty-note">No active or recent downloads (${activeCount} running).</p>`;
    return;
  }

  for (const d of list as BridgeDownloadSummary[]) {
    const pct =
      d.fileSize && d.fileSize > 0
        ? Math.min(100, Math.round((d.downloadedBytes / d.fileSize) * 100))
        : d.status === "completed"
          ? 100
          : 0;

    const card = document.createElement("div");
    card.className = "active-card";

    const top = document.createElement("div");
    top.className = "active-top";

    const title = document.createElement("span");
    title.className = "active-title";
    title.textContent = d.filename;
    title.title = d.filename;
    top.appendChild(title);

    if (d.status === "downloading" || d.status === "paused" || d.status === "queued") {
      const btn = document.createElement("button");
      btn.className = "mini-btn ghost";
      btn.textContent = d.status === "downloading" ? "Pause" : "Resume";
      btn.onclick = async () => {
        btn.disabled = true;
        await sendMessage({
          type: "ext.control",
          action: d.status === "downloading" ? "pause" : "resume",
          id: d.id,
        });
        await refreshStatus();
      };
      top.appendChild(btn);
    }

    const meta = document.createElement("div");
    meta.className = "active-meta";
    const sizeText = d.fileSize
      ? `${formatSize(d.downloadedBytes)} / ${formatSize(d.fileSize)}`
      : formatSize(d.downloadedBytes) || d.status;
    meta.innerHTML = `<span>${sizeText}</span><span>${
      d.status === "downloading" ? formatSpeed(d.speed) : d.status.toUpperCase()
    }</span>`;

    const track = document.createElement("div");
    track.className = "prog-track";
    const fill = document.createElement("div");
    fill.className = "prog-fill";
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    card.appendChild(top);
    card.appendChild(meta);
    card.appendChild(track);
    container.appendChild(card);
  }
}

async function refreshStatus() {
  const status = (await sendMessage({ type: "ext.status" })) as BridgeStatus;
  if (status) {
    setStatus(status);
    renderActiveDownloads(status);
  }
}

function updateBatchUI() {
  const filtered =
    activeFilter === "all" ? allBatchItems : allBatchItems.filter((i) => i.kind === activeFilter);
  const listEl = el<HTMLDivElement>("batch-list");
  listEl.innerHTML = "";

  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="muted empty-note">No ${
      activeFilter === "all" ? "" : activeFilter
    } media found.</p>`;
  } else {
    for (const item of filtered) {
      const row = document.createElement("div");
      row.className = "batch-item";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = item.selected;
      cb.onchange = () => {
        item.selected = cb.checked;
        updateSelectedCount();
      };

      const badge = document.createElement("span");
      badge.className = `kind-badge ${item.kind}`;
      badge.textContent = item.ext.toUpperCase() || item.kind.slice(0, 3).toUpperCase();

      const titleSpan = document.createElement("span");
      titleSpan.className = "batch-item-title";
      titleSpan.textContent = item.filename;
      titleSpan.title = item.url;
      titleSpan.onclick = () => {
        cb.checked = !cb.checked;
        item.selected = cb.checked;
        updateSelectedCount();
      };

      row.appendChild(cb);
      row.appendChild(badge);
      row.appendChild(titleSpan);
      listEl.appendChild(row);
    }
  }
  updateSelectedCount();
}

function updateSelectedCount() {
  const selectedCount = allBatchItems.filter((i) => i.selected).length;
  el<HTMLSpanElement>("batch-count-label").textContent = `${selectedCount} / ${allBatchItems.length} selected`;
  const downloadBtn = el<HTMLButtonElement>("batch-download-btn");
  downloadBtn.disabled = selectedCount === 0;
  downloadBtn.textContent = `Queue Selected to Grabit (${selectedCount})`;
  const selectAllCb = el<HTMLInputElement>("batch-select-all");
  selectAllCb.checked = selectedCount > 0 && selectedCount === allBatchItems.length;
}

function renderCapturedStreams(streams: TabStream[], tabTitle: string) {
  const section = el<HTMLDivElement>("streams-section");
  const listEl = el<HTMLDivElement>("streams-list");
  const grabBadge = el<HTMLSpanElement>("grab-count-badge");

  grabBadge.textContent = String(streams.length);
  grabBadge.classList.toggle("hidden", streams.length === 0);

  if (streams.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");
  listEl.innerHTML = "";
  const cleanTitle =
    tabTitle
      .replace(/[|\\/?%*:|"<>_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Stream";

  for (const s of streams) {
    const card = document.createElement("div");
    card.className = "stream-card";

    const info = document.createElement("div");
    info.className = "stream-info";
    const name = document.createElement("div");
    name.className = "stream-name";
    name.textContent = s.filename || s.label;
    name.title = s.url;

    const sub = document.createElement("div");
    sub.className = "stream-sub";
    const sizeStr = formatSize(s.sizeBytes);
    sub.innerHTML = `<span class="stream-badge">${s.type.toUpperCase()}</span><span>${s.label}${
      sizeStr ? ` · ${sizeStr}` : ""
    }</span>`;

    info.appendChild(name);
    info.appendChild(sub);

    const btn = document.createElement("button");
    btn.className = "mini-btn";
    btn.textContent = "Grab";
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = "…";
      const formatSource =
        s.type === "hls"
          ? { kind: "hls", playlistUrl: s.url }
          : s.type === "dash"
            ? { kind: "dash", mpdUrl: s.url, representationId: "" }
            : undefined;
      const suggestedName = s.type === "hls" ? `${cleanTitle}.mp4` : s.filename;
      const res = (await sendMessage({
        type: "ext.download",
        url: s.url,
        filename: suggestedName,
        formatSource,
      })) as { ok: boolean; message?: string };
      btn.disabled = false;
      btn.textContent = res?.ok ? "✓" : "Grab";
      showResult(res?.ok ? "Sent to Grabit ✓" : res?.message || "Failed", Boolean(res?.ok));
      void refreshStatus();
    };

    card.appendChild(info);
    card.appendChild(btn);
    listEl.appendChild(card);
  }
}

async function init() {
  // Auto-intercept toggle
  const autoToggle = el<HTMLInputElement>("auto-intercept-toggle");
  const prefs = await storageGet<{ autoIntercept: boolean }>({ autoIntercept: true }, "local");
  autoToggle.checked = prefs.autoIntercept;
  autoToggle.onchange = () => {
    void storageSet({ autoIntercept: autoToggle.checked }, "local");
  };

  await refreshStatus();
  const statusTimer = setInterval(() => void refreshStatus(), 1_500);
  window.addEventListener("unload", () => clearInterval(statusTimer));

  // Tab switching
  const grabTab = el<HTMLButtonElement>("tab-grab-btn");
  const activeTab = el<HTMLButtonElement>("tab-active-btn");
  const batchTab = el<HTMLButtonElement>("tab-batch-btn");
  const grabView = el<HTMLDivElement>("grab-view");
  const activeView = el<HTMLDivElement>("active-view");
  const batchView = el<HTMLDivElement>("batch-view");

  const switchTab = (which: "grab" | "active" | "batch") => {
    grabTab.classList.toggle("active", which === "grab");
    activeTab.classList.toggle("active", which === "active");
    batchTab.classList.toggle("active", which === "batch");
    grabView.classList.toggle("hidden", which !== "grab");
    activeView.classList.toggle("hidden", which !== "active");
    batchView.classList.toggle("hidden", which !== "batch");
  };
  grabTab.onclick = () => switchTab("grab");
  activeTab.onclick = () => switchTab("active");
  batchTab.onclick = () => switchTab("batch");

  // Batch filters
  document.querySelectorAll<HTMLButtonElement>(".filter-chip").forEach((chip) => {
    chip.onclick = () => {
      document.querySelectorAll(".filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.getAttribute("data-filter") || "all";
      updateBatchUI();
    };
  });

  const selectAll = el<HTMLInputElement>("batch-select-all");
  selectAll.onchange = () => {
    const checked = selectAll.checked;
    const filtered =
      activeFilter === "all" ? allBatchItems : allBatchItems.filter((i) => i.kind === activeFilter);
    for (const item of filtered) item.selected = checked;
    updateBatchUI();
  };

  const batchDownloadBtn = el<HTMLButtonElement>("batch-download-btn");
  batchDownloadBtn.onclick = async () => {
    const selected = allBatchItems.filter((i) => i.selected);
    if (selected.length === 0) return;

    batchDownloadBtn.disabled = true;
    batchDownloadBtn.textContent = `Queueing ${selected.length} items…`;
    const res = (await sendMessage({
      type: "ext.batch",
      items: selected.map((i) => ({ url: i.url, filename: i.filename })),
    })) as { ok: boolean; count?: number; message?: string };

    batchDownloadBtn.disabled = false;
    updateSelectedCount();
    if (res?.ok) {
      showResult(`Queued ${res.count ?? selected.length} downloads to Grabit ✓`, true);
      void refreshStatus();
    } else {
      showResult(res?.message || "Could not queue batch. Open Grabit desktop app.", false);
    }
  };

  // Query active tab
  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    const tab = tabs[0];
    if (!tab?.id || !tab.url) return;

    const tabUrl = tab.url;
    const tabTitle = tab.title || "Current Page";

    // Captured webRequest streams (including cross-origin iframes)
    const streamsRes = (await sendMessage({ type: "ext.getTabStreams", tabId: tab.id })) as {
      streams?: TabStream[];
    };
    const capturedStreams = streamsRes?.streams ?? [];
    renderCapturedStreams(capturedStreams, tabTitle);

    // Batch scan from content script
    chrome.tabs.sendMessage(tab.id, { type: "detect.batch" }, (res) => {
      if (!chrome.runtime.lastError && res?.items) {
        allBatchItems = res.items as BatchItem[];
        const badge = el<HTMLSpanElement>("batch-total-badge");
        badge.textContent = String(allBatchItems.length);
        badge.classList.toggle("hidden", allBatchItems.length === 0);
        updateBatchUI();
      }
    });

    // Primary quick scan
    let detection: DetectionEntry | null = null;
    try {
      const liveRes = await new Promise<{ title?: string; resources?: DetectionEntry["resources"] } | null>(
        (resolve) => {
          chrome.tabs.sendMessage(tab.id!, { type: "detect.scan" }, (res) => {
            if (chrome.runtime.lastError || !res) resolve(null);
            else resolve(res as { title?: string; resources?: DetectionEntry["resources"] });
          });
        }
      );
      if (liveRes?.resources?.length) {
        detection = { url: tabUrl, title: liveRes.title || tabTitle, resources: liveRes.resources };
      }
    } catch {
      /* ignore */
    }

    if (!detection) {
      detection = (await sendMessage({
        type: "detection.get",
        tabId: tab.id,
      })) as DetectionEntry | null;
    }

    if ((!detection || detection.resources.length === 0) && isMediaPlatformUrl(tabUrl)) {
      const cleanTitle = tabTitle
        .replace(/ - YouTube$/i, "")
        .replace(/[|\\/?%*:|"<>]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const isAudio =
        tabUrl.includes("soundcloud.com") ||
        tabUrl.includes("audiomack.com") ||
        tabUrl.includes("bandcamp.com");
      detection = {
        url: tabUrl,
        title: cleanTitle || "Media",
        resources: [
          {
            url: tabUrl,
            kind: isAudio ? "audio" : "video",
            ext: isAudio ? "mp3" : "mp4",
            filename: `${cleanTitle || "media"}.${isAudio ? "mp3" : "mp4"}`,
          },
        ],
      };
    }

    if (detection && detection.resources.length > 0) {
      el<HTMLDivElement>("empty-panel").classList.add("hidden");
      const panel = el<HTMLDivElement>("detection-panel");
      panel.classList.remove("hidden");

      el<HTMLSpanElement>("page-title").textContent = detection.title;
      const first = detection.resources[0];
      el<HTMLSpanElement>("res-desc").textContent = describeResource(first.kind, first.ext);

      el<HTMLButtonElement>("download-btn").onclick = async () => {
        const btn = el<HTMLButtonElement>("download-btn");
        btn.disabled = true;
        const res = (await sendMessage({
          type: "ext.download",
          url: first.url,
          filename: first.filename,
        })) as { ok: boolean; message?: string };
        btn.disabled = false;
        showResult(res?.ok ? "Sent to Grabit ✓" : res?.message ?? "Could not send download", Boolean(res?.ok));
        void refreshStatus();
      };
    } else if (capturedStreams.length > 0) {
      el<HTMLDivElement>("empty-panel").classList.add("hidden");
    }

    const downloadTabBtn = el<HTMLButtonElement>("download-page-btn");
    if (downloadTabBtn && /^https?:/i.test(tabUrl)) {
      downloadTabBtn.onclick = async () => {
        downloadTabBtn.disabled = true;
        const cleanTitle = tabTitle.replace(/[|\\/?%*:|"<>]/g, "").trim() || "download";
        const res = (await sendMessage({
          type: "ext.download",
          url: tabUrl,
          filename: `${cleanTitle}.mp4`,
        })) as { ok: boolean; message?: string };
        downloadTabBtn.disabled = false;
        showResult(res?.ok ? "Sent to Grabit ✓" : res?.message ?? "Could not send download", Boolean(res?.ok));
        void refreshStatus();
      };
    }
  });

  el<HTMLButtonElement>("open-app-btn").onclick = () => {
    void sendMessage({ type: "ext.control", action: "focus" });
  };
  el<HTMLButtonElement>("open-folder-btn").onclick = () => {
    void sendMessage({ type: "ext.control", action: "open_folder" });
  };
  el<HTMLButtonElement>("options-btn").onclick = () => {
    if (ext.runtime.openOptionsPage) {
      ext.runtime.openOptionsPage();
    }
  };
}

document.addEventListener("DOMContentLoaded", () => void init());
