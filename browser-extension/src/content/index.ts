// Content script: computes resources locally (nothing leaves the browser) and
// hands them to the background script for storage.session.
import { detectResources } from "../detection/detector";
import { ext, storageGet, sendMessage } from "../messaging/webext";
import { initNetworkInterceptor } from "./interceptor";
import { initGrabBar } from "./grabbar";
import { scanPageMedia } from "./batchGrabber";

// Initialize network stream interceptor and IDM-style floating Grab Bar
initNetworkInterceptor();
initGrabBar();

async function runDetection() {
  try {
    if (!/^https?:/i.test(location.href)) return null;
    const options = await storageGet<{ detectionEnabled: boolean }>({ detectionEnabled: true });
    if (!options.detectionEnabled) return null;
    const result = detectResources(document, location.href);
    if (result.resources.length > 0) {
      await sendMessage({
        type: "detect.found",
        url: location.href,
        title: result.title,
        resources: result.resources.slice(0, 5),
      });
    }
    return result;
  } catch {
    return null;
  }
}

// 1. Initial detection
void runDetection();
setTimeout(runDetection, 800);
setTimeout(runDetection, 2500);

// 2. SPA navigation hooks (YouTube yt-navigate-finish, popstate, etc.)
window.addEventListener("yt-navigate-finish", () => {
  setTimeout(runDetection, 500);
});
window.addEventListener("popstate", () => {
  setTimeout(runDetection, 500);
});
window.addEventListener("hashchange", () => {
  setTimeout(runDetection, 500);
});

// Alt+Click bypasses Grabit download auto-interception for that single click
document.addEventListener(
  "click",
  (e) => {
    if (!e.altKey) return;
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (anchor?.href && /^https?:\/\//i.test(anchor.href)) {
      void sendMessage({ type: "ext.bypassUrl", url: anchor.href });
    }
  },
  true
);

// 3. Listen for on-demand scan or batch scan from the popup
ext.runtime.onMessage.addListener((message: unknown, _sender: unknown, sendResponse: (res: unknown) => void) => {
  if (typeof message === "object" && message !== null) {
    const msg = message as { type: string };
    if (msg.type === "detect.scan") {
      const result = detectResources(document, location.href);
      sendResponse(result);
      return true;
    }
    if (msg.type === "detect.batch") {
      const items = scanPageMedia();
      sendResponse({ items, pageTitle: document.title });
      return true;
    }
  }
  return false;
});
