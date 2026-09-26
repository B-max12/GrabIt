import type { AccentId } from "@/lib/accents";

export interface Settings {
  theme: "light" | "dark" | "system";
  accent: AccentId;
  density: "comfortable" | "compact";
  animations: "full" | "reduced" | "off";
  language: string;
  // System / General
  startWithSystem: boolean;
  startMinimized: boolean;
  systemTray: boolean;
  defaultPath: string;
  askLocation: boolean;
  autoCategorize: boolean;
  // Downloads
  maxConcurrent: number;
  maxConnectionsPerDownload: number;
  duplicateBehavior: "ask" | "rename" | "overwrite" | "skip";
  speedLimitEnabled: boolean;
  speedLimitKBs: number;
  // Network
  timeoutSeconds: number;
  retryAttempts: number;
  retryDelay: "exponential" | "fixed" | "linear";
  connectionStrategy: "conservative" | "balanced" | "aggressive";
  // Notifications
  notifications: {
    completed: boolean;
    failed: boolean;
    queueCompleted: boolean;
    attention: boolean;
  };
  // Privacy
  clipboardMonitor: boolean;
  localHistory: boolean;
  telemetry: boolean;
  // Browser
  browserIntegration: { chrome: boolean; edge: boolean; firefox: boolean };
  // Advanced
  debugLogging: boolean;
  customHeaders: string;
  proxyEnabled: boolean;
  proxyType: "http" | "https" | "socks5";
  proxyHost: string;
  proxyPort: number;
  maxTotalConnections: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  accent: "aureate",
  density: "comfortable",
  animations: "full",
  language: "en",
  startWithSystem: false,
  startMinimized: false,
  systemTray: true,
  defaultPath: "~/Downloads",
  askLocation: true,
  autoCategorize: true,
  maxConcurrent: 3,
  maxConnectionsPerDownload: 8,
  duplicateBehavior: "ask",
  speedLimitEnabled: false,
  speedLimitKBs: 20480,
  timeoutSeconds: 30,
  retryAttempts: 5,
  retryDelay: "exponential",
  connectionStrategy: "balanced",
  notifications: { completed: true, failed: true, queueCompleted: true, attention: true },
  clipboardMonitor: false,
  localHistory: true,
  telemetry: false,
  browserIntegration: { chrome: false, edge: false, firefox: false },
  debugLogging: false,
  customHeaders: "",
  proxyEnabled: false,
  proxyType: "http",
  proxyHost: "",
  proxyPort: 0,
  maxTotalConnections: 16,
};
