export const en = {
  // Navigation & Shell
  "nav.downloads": "Downloads",
  "nav.history": "History",
  "nav.queues": "Queues",
  "nav.statistics": "Statistics",
  "nav.settings": "Settings",
  "nav.browserExtension": "Browser Extension",
  "nav.newDownload": "New Download",

  // Common Actions
  "action.download": "Download",
  "action.pause": "Pause",
  "action.resume": "Resume",
  "action.cancel": "Cancel",
  "action.delete": "Delete",
  "action.remove": "Remove",
  "action.retry": "Retry",
  "action.verify": "Verify Hash",
  "action.clear": "Clear",
  "action.save": "Save",
  "action.apply": "Apply",
  "action.export": "Export",
  "action.import": "Import",
  "action.browse": "Browse",
  "action.copyUrl": "Copy URL",
  "action.copyPath": "Copy Path",
  "action.openFile": "Open File",
  "action.openFolder": "Open Folder",
  "action.speedLimit": "Speed Limit",

  // Downloads Page
  "downloads.title": "Downloads",
  "downloads.description": "Manage and monitor your high-speed streams.",
  "downloads.pauseAll": "Pause All",
  "downloads.resumeAll": "Resume All",
  "downloads.searchPlaceholder": "Search downloads (Ctrl+F)...",
  "downloads.emptyActive": "No active downloads.",
  "downloads.emptyAll": "No downloads in queue.",
  "downloads.speed": "Speed",
  "downloads.eta": "ETA",
  "downloads.size": "Size",
  "downloads.status": "Status",

  // Categories
  "category.all": "All",
  "category.videos": "Videos",
  "category.audio": "Audio",
  "category.documents": "Documents",
  "category.images": "Images",
  "category.archives": "Archives",
  "category.software": "Software",
  "category.other": "Other",

  // Statuses
  "status.queued": "Queued",
  "status.analyzing": "Analyzing",
  "status.waiting": "Waiting",
  "status.downloading": "Downloading",
  "status.paused": "Paused",
  "status.retrying": "Retrying",
  "status.verifying": "Verifying",
  "status.merging": "Merging",
  "status.completed": "Completed",
  "status.failed": "Failed",
  "status.cancelled": "Cancelled",

  // History Page
  "history.title": "Download History",
  "history.description": "Completed and archived download logs.",
  "history.clearAll": "Clear History",
  "history.empty": "History is empty.",
  "history.searchPlaceholder": "Search completed downloads...",

  // Settings Page
  "settings.title": "Settings",
  "settings.description": "Configure appearance, networking, storage, and privacy.",
  "settings.general": "General",
  "settings.appearance": "Appearance",
  "settings.theme": "Theme",
  "settings.language": "Language",
  "settings.accent": "Accent Color",
  "settings.density": "Layout Density",
  "settings.downloads": "Downloads",
  "settings.defaultLocation": "Default Location",
  "settings.maxConcurrent": "Maximum Concurrent Downloads",
  "settings.connectionsPerDownload": "Connections per Download",
  "settings.conflictBehavior": "File Conflict Behavior",
  "settings.network": "Speed & Network",
  "settings.globalSpeedLimit": "Global Speed Limit",
  "settings.aria2Engine": "Aria2 High-Performance Engine",
  "settings.proxy": "Proxy Network Routing",

  // Dialogs & Universal Import/Export
  "dialog.importTitle": "Import Downloads",
  "dialog.importDescription": "Import download links from IDM (.ef2), JDownloader (.crawljob), CSV, or text list.",
  "dialog.exportTitle": "Export Downloads",
  "dialog.exportDescription": "Export your downloads list to Grabit JSON, CSV, Wget script, or Aria2 input file.",
  "dialog.deleteTitle": "Delete file?",
  "dialog.deleteDescription": "This file and its record will be permanently deleted.",
};

export type TranslationKey = keyof typeof en;
export type Translations = Record<TranslationKey, string>;
