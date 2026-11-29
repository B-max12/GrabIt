import { useEffect } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import AppLayout from "@/layouts/AppLayout";
import OverviewPage from "@/pages/OverviewPage";
import DownloadsPage from "@/pages/DownloadsPage";
import QueuePage from "@/pages/QueuePage";
import CompletedPage from "@/pages/CompletedPage";
import FailedPage from "@/pages/FailedPage";
import CategoriesPage from "@/pages/CategoriesPage";
import StatisticsPage from "@/pages/StatisticsPage";
import SettingsPage from "@/pages/SettingsPage";
import AboutPage from "@/pages/AboutPage";
import DownloadDetailsPage from "@/pages/DownloadDetailsPage";
import DropTargetPage from "@/pages/DropTargetPage";
import MiniDownloadPage from "@/pages/MiniDownloadPage";
import { useTheme } from "@/hooks/useTheme";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useSettingsStore } from "@/stores/settingsStore";
import { useDownloadStore } from "@/stores/downloadStore";
import { useQueueStore } from "@/stores/queueStore";
import { isTauri } from "@/services/tauri";
import { subscribeDownloadEvents } from "@/services/downloadService";
import { subscribeQueueEvents } from "@/services/queueService";
import { subscribeExternalChanges } from "@/services/browserService";
import { getCliLaunchInfo } from "@/services/systemService";
import { getToolchainStatus } from "@/services/toolchainService";
import { playSound } from "@/utils/audio";
import { I18nProvider } from "@/i18n/I18nContext";

export default function App() {
  const navigate = useNavigate();
  useTheme();
  useKeyboardShortcuts();

  useEffect(() => {
    void useSettingsStore.getState().hydrate();
    void useDownloadStore.getState().hydrate();
    void useQueueStore.getState().hydrate();

    if (isTauri()) {
      void getCliLaunchInfo().then((info) => {
        if (info.isMini && info.downloadId) {
          navigate(`/mini-download/${info.downloadId}`);
        } else {
          // Check toolchain status on normal launch: if missing yt-dlp or ffmpeg, redirect to settings & focus toolchain
          void getToolchainStatus(false).then((status) => {
            const missingTools = !status.ytdlp.installed || !status.ffmpeg.installed;
            if (missingTools) {
              navigate("/settings?focus=toolchain");
            }
          });
        }
      });

      import("@tauri-apps/api/event").then(({ listen }) => {
        listen<string>("open:mini-download", (e) => {
          if (e.payload) {
            navigate(`/mini-download/${e.payload}`);
          }
        });
      });
    }
  }, [navigate]);

  useEffect(() => {
    if (!isTauri()) return;

    const unsubscribeDownloads = subscribeDownloadEvents({
      onProgress: (p) => useDownloadStore.getState().applyProgress(p),
      onStatusChange: (s) => {
        useDownloadStore.getState().applyStatusChange(s);
        if (s.status === "failed") {
          playSound("error");
        }
      },
      onComplete: (id) => {
        useDownloadStore.getState().applyComplete(id);
        playSound("complete");
      },
    });

    const unsubscribeQueue = subscribeQueueEvents(() => {
      void useQueueStore.getState().refresh();
    });

    const unsubscribeExternal = subscribeExternalChanges(() => {
      void useDownloadStore.getState().resync();
      void useQueueStore.getState().refresh();
    });

    return () => {
      unsubscribeDownloads();
      unsubscribeQueue();
      unsubscribeExternal();
    };
  }, []);

  return (
    <I18nProvider>
      <Routes>
        <Route path="/drop-target" element={<DropTargetPage />} />
        <Route path="/mini-download/:id" element={<MiniDownloadPage />} />
        <Route path="/mini-download" element={<MiniDownloadPage />} />
        <Route element={<AppLayout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/downloads" element={<DownloadsPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/completed" element={<CompletedPage />} />
          <Route path="/failed" element={<FailedPage />} />
          <Route path="/category/:categoryId" element={<CategoriesPage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/download/:id" element={<DownloadDetailsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </I18nProvider>
  );
}
