import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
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
import { useTheme } from "@/hooks/useTheme";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useSettingsStore } from "@/stores/settingsStore";
import { startMockSimulation } from "@/stores/downloadStore";

export default function App() {
  useTheme();
  useKeyboardShortcuts();

  useEffect(() => {
    // PHASE 2: settings hydrate from SQLite (native) / localStorage (web preview).
    void useSettingsStore.getState().hydrate();
    startMockSimulation(); // PHASE 1 MOCK — removed in Phase 4.
  }, []);

  return (
    <Routes>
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
  );
}
