-- Phase 2 Settings Storage
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- Seed default settings snapshot
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (
    'app_settings',
    '{"theme":"dark","accentColor":"aureate","sidebarCollapsed":false,"notificationsEnabled":true,"soundEnabled":false,"defaultDownloadDir":"Downloads","maxConcurrentDownloads":3,"speedLimitEnabled":false,"speedLimitBytesPerSec":0,"autoStart":false,"minimizeToTray":true,"closeToTray":false,"clearCompletedOnExit":false,"checkClipboard":true,"darkThemeOverride":null,"duplicateAction":"ask","userCategories":[],"networkTimeoutSec":30,"maxRetries":3,"retryDelaySec":5,"proxyEnabled":false,"proxyType":"http","proxyHost":"","proxyPort":8080,"proxyAuth":false,"proxyUser":"","proxyPass":"","userAgentPreset":"default","customUserAgent":"","rateLimitWindowSec":1,"logLevel":"info","diskMinFreeBytes":104857600,"autoResumeOnLaunch":true,"soundVolume":0.5,"notificationEvents":{"downloadComplete":true,"downloadFailed":true,"queueComplete":true,"diskSpaceWarning":true},"scheduleEnabled":false,"scheduleStart":"02:00","scheduleEnd":"06:00","telemetryDisabled":true}',
    unixepoch()
);
