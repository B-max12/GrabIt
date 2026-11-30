import type { AccentId } from "@/lib/accents";

export interface Settings {
  theme: "light" | "dark" | "oled" | "system";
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
  allowPrivateRedirects?: boolean;
  // Notifications & Sound
  notifications: {
    completed: boolean;
    failed: boolean;
    queueCompleted: boolean;
    attention: boolean;
  };
  soundEnabled?: boolean;
  soundVolume?: number;
  // Floating Drop Target
  dropTargetEnabled?: boolean;
  // LAN Remote
  webRemoteEnabled?: boolean;
  webRemotePort?: number;
  webRemotePin?: string;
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
  proxyAuth?: boolean;
  proxyUser?: string;
  proxyPass?: string;
  maxTotalConnections: number;
  // Aria2 engine
  aria2Enabled?: boolean;
  aria2Connections?: number;
  aria2SplitSizeMb?: number;
  // Media tools
  extractSubtitles?: boolean;
  subtitleLanguages?: string;
  embedThumbnails?: boolean;
  embedMetadata?: boolean;
  sponsorblockEnabled?: boolean;
  cookiesBrowser?: string;
  useDownloadArchive?: boolean;
  autoUpdateYtdlpOnError?: boolean;
  toolchainPromptDismissed?: boolean;
  // Post-download automation
  autoExtractArchives?: boolean;
  autoExtractDeleteArchive?: boolean;
  postDownloadScript?: string;
  smartRoutingRules?: import("./schedule").RoutingRule[];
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
  allowPrivateRedirects: false,
  notifications: { completed: true, failed: true, queueCompleted: true, attention: true },
  soundEnabled: true,
  soundVolume: 0.7,
  dropTargetEnabled: false,
  webRemoteEnabled: false,
  webRemotePort: 9876,
  webRemotePin: "1234",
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
  proxyAuth: false,
  proxyUser: "",
  proxyPass: "",
  maxTotalConnections: 16,
  aria2Enabled: false,
  aria2Connections: 16,
  aria2SplitSizeMb: 5,
  embedMetadata: true,
  sponsorblockEnabled: false,
  cookiesBrowser: "",
  useDownloadArchive: false,
  autoUpdateYtdlpOnError: true,
  autoExtractArchives: false,
  autoExtractDeleteArchive: false,
  postDownloadScript: "",
  smartRoutingRules: [],
  toolchainPromptDismissed: false,
};
