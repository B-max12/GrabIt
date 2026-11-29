import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Copy, Download, FolderOpen, Upload, ShieldCheck, Volume2 } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { SettingRow, SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ConnectBrowserDialog } from "@/components/dialogs/ConnectBrowserDialog";
import { ToolchainCard } from "@/components/settings/ToolchainCard";
import { Aria2cCard } from "@/components/settings/Aria2cCard";
import { AutomationCard } from "@/components/settings/AutomationCard";
import { PluginsCard } from "@/components/settings/PluginsCard";
import { WebRemoteCard } from "@/components/settings/WebRemoteCard";
import { ProxyCard } from "@/components/settings/ProxyCard";
import { playSound } from "@/utils/audio";
import { useSettings } from "@/hooks/useSettings";
import { ACCENTS } from "@/lib/accents";
import { toast } from "@/stores/notificationStore";
import { settingsImportSchema } from "@/utils/validators";
import { isTauri, tauriCommandError, tauriInvoke } from "@/services/tauri";
import { pickFolder } from "@/services/systemService";
import {
  disconnectBrowser,
  getBrowserStatus,
  getExtensionInfo,
  openExtensionFolder,
  subscribeBrowserConnected,
  type BrowserKind,
  type BrowserStatus,
  type ExtensionInfo,
} from "@/services/browserService";
import type { Settings } from "@/types/settings";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nContext";
import { SUPPORTED_LOCALES, type LocaleCode } from "@/i18n/types";
import { useDownloadStore } from "@/stores/downloadStore";
import { ImportDownloadsDialog } from "@/components/dialogs/ImportDownloadsDialog";
import { ExportDownloadsDialog } from "@/components/dialogs/ExportDownloadsDialog";

function num(val: string, fallback: number): number {
  const n = parseInt(val, 10);
  return Number.isNaN(n) ? fallback : n;
}

export default function SettingsPage() {
  const [searchParams] = useSearchParams();
  const focusToolchain = searchParams.get("focus") === "toolchain";
  const { settings, update, reset } = useSettings();
  const { locale, setLocale, t } = useI18n();
  const downloads = useDownloadStore((s) => s.downloads);
  const [resetOpen, setResetOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectTargetBrowser, setConnectTargetBrowser] = useState<BrowserKind | undefined>(undefined);
  const [exportDownloadsOpen, setExportDownloadsOpen] = useState(false);
  const [importDownloadsOpen, setImportDownloadsOpen] = useState(false);
  const [browserStatus, setBrowserStatus] = useState<BrowserStatus | null>(null);
  const [extInfo, setExtInfo] = useState<ExtensionInfo | null>(null);
  const [extPathCopied, setExtPathCopied] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusToolchain) {
      const timer = setTimeout(() => {
        const el = document.getElementById("toolchain-card");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [focusToolchain]);

  // Live database info shown in Advanced (native builds only).
  const [dbInfo, setDbInfo] = useState<{ path: string; migrationsApplied: number } | null>(null);

  const refreshBrowserStatus = () => {
    void getBrowserStatus().then(setBrowserStatus);
    void getExtensionInfo("chrome").then((info) => {
      if (info) setExtInfo(info);
    });
  };

  useEffect(() => {
    if (!isTauri()) return;
    tauriInvoke<{ path: string; migrationsApplied: number }>("get_database_info")
      .then(setDbInfo)
      .catch(() => setDbInfo(null));

    refreshBrowserStatus();
    const timer = setInterval(refreshBrowserStatus, 2_000);
    const unsub = subscribeBrowserConnected(() => {
      refreshBrowserStatus();
    });
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, []);

  const disconnect = async (browser: BrowserKind) => {
    try {
      await disconnectBrowser(browser);
      toast({ title: "Browser integration removed", description: browser });
      refreshBrowserStatus();
    } catch (err) {
      toast({
        title: "Could not disconnect",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    }
  };

  const exportSettings = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grabit-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Settings exported", variant: "success" });
  };

  const onImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const parsed = JSON.parse(text);
        const valid = settingsImportSchema.safeParse(parsed);
        if (!valid.success) {
          toast({ title: "Invalid settings file", description: "Format not recognized.", variant: "error" });
          return;
        }
        update(valid.data);
        toast({ title: "Settings imported", variant: "success" });
      } catch {
        toast({ title: "Failed to read file", variant: "error" });
      } finally {
        if (importRef.current) importRef.current.value = "";
      }
    };
    reader.readAsText(file);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Settings"
        description="Configure appearance, networking, storage, and privacy."
      />

      <div className="space-y-8">
        {/* 1. General (System Citizenship) */}
        <SettingsSection id="general" title="General" description="System integration, autostart, and window lifecycle.">
          <SettingRow label="Start with system" description="Launch Grabit automatically when you sign in. Applies immediately.">
            <Switch
              checked={settings.startWithSystem}
              onCheckedChange={(v) => update({ startWithSystem: v })}
              aria-label="Start with system"
            />
          </SettingRow>
          <SettingRow label="Start minimized" description="Start hidden in the tray. Applied on the next launch.">
            <Switch
              checked={settings.startMinimized}
              onCheckedChange={(v) => update({ startMinimized: v })}
              aria-label="Start minimized"
            />
          </SettingRow>
          <SettingRow label="System tray" description="Keep Grabit in the system tray. Closing the window hides it to the tray; Quit lives in the tray menu.">
            <Switch
              checked={settings.systemTray}
              onCheckedChange={(v) => update({ systemTray: v })}
              aria-label="System tray"
            />
          </SettingRow>
        </SettingsSection>

        {/* 2. Appearance */}
        <SettingsSection id="appearance" title={t("settings.appearance")} description="Personalize theme, accent color, density, and language.">
          <SettingRow label={t("settings.language")} description="Display language and layout direction (RTL supported for Arabic and Urdu).">
            <Select
              className="w-48"
              value={locale}
              onChange={(e) => {
                const next = e.target.value as LocaleCode;
                setLocale(next);
                update({ language: next });
              }}
              aria-label={t("settings.language")}
            >
              {SUPPORTED_LOCALES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} ({l.name}){l.rtl ? " [RTL]" : ""}
                </option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="Theme" description="Choose light, dark, or follow system.">
            <Select
              className="w-36"
              value={settings.theme}
              onChange={(e) => update({ theme: e.target.value as Settings["theme"] })}
              aria-label="Theme"
            >
              <option value="dark">Dark</option>
              <option value="oled">OLED Pitch Black</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </Select>
          </SettingRow>

          <SettingRow label="Accent Color" description="Signature accent tint.">
            <div className="flex gap-2">
              {ACCENTS.map((acc) => (
                <button
                  key={acc.id}
                  onClick={() => update({ accent: acc.id })}
                  title={acc.label}
                  aria-label={acc.label}
                  className={`h-7 w-7 rounded-full border-2 transition-all ${
                    settings.accent === acc.id ? "scale-110 border-white ring-2 ring-accent" : "border-transparent"
                  }`}
                  style={{ backgroundColor: `hsl(${acc.h} ${acc.s}% ${acc.l}%)` }}
                />
              ))}
            </div>
          </SettingRow>

          <SettingRow label="Layout Density" description="Adjust row padding in lists.">
            <RadioGroup
              className="flex gap-4"
              value={settings.density}
              onValueChange={(v) => update({ density: v as Settings["density"] })}
            >
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <RadioGroupItem value="comfortable" id="r-comf" /> Comfortable
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <RadioGroupItem value="compact" id="r-comp" /> Compact
              </label>
            </RadioGroup>
          </SettingRow>

          <SettingRow label="Animations" description="Motion effects throughout the UI.">
            <Select
              className="w-36"
              value={settings.animations}
              onChange={(e) => update({ animations: e.target.value as Settings["animations"] })}
              aria-label="Animations"
            >
              <option value="full">Full</option>
              <option value="reduced">Reduced</option>
              <option value="off">Off</option>
            </Select>
          </SettingRow>
        </SettingsSection>

        {/* 3. Downloads */}
        <SettingsSection id="downloads" title="Downloads" description="Default paths and file organization.">
          <SettingRow label="Default Location" description="Base folder where downloads are saved.">
            <div className="flex items-center gap-2">
              <Input
                className="w-64 sm:w-80"
                value={settings.defaultPath}
                onChange={(e) => update({ defaultPath: e.target.value })}
                aria-label="Default path"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void pickFolder()
                    .then((folder) => {
                      if (folder) {
                        update({ defaultPath: folder });
                        toast({ title: "Download folder updated", description: folder });
                      }
                    })
                    .catch(() => toast({ title: "Could not pick a folder", variant: "error" }));
                }}
              >
                Browse
              </Button>
            </div>
          </SettingRow>

          <SettingRow label="Ask download location" description="Prompt for a destination folder before starting each download.">
            <Switch
              checked={settings.askLocation}
              onCheckedChange={(v) => update({ askLocation: v })}
              aria-label="Ask location"
            />
          </SettingRow>

          <SettingRow label="Auto-categorize" description="Organize completed files into Video, Audio, and Document subfolders.">
            <Switch
              checked={settings.autoCategorize}
              onCheckedChange={(v) => update({ autoCategorize: v })}
              aria-label="Auto-categorize"
            />
          </SettingRow>

          <SettingRow label="Maximum concurrent downloads" description="How many downloads stream at the same time.">
            <Select
              className="w-24"
              value={String(settings.maxConcurrent)}
              onChange={(e) => update({ maxConcurrent: num(e.target.value, 3) })}
              aria-label="Max concurrent"
            >
              {[1, 2, 3, 5, 8, 12].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="Connections per download" description="Parallel TCP connections per file.">
            <Select
              className="w-24"
              value={String(settings.maxConnectionsPerDownload)}
              onChange={(e) => update({ maxConnectionsPerDownload: num(e.target.value, 8) })}
              aria-label="Connections per download"
            >
              {[1, 2, 4, 8, 16, 32].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="File conflict behavior" description="When a destination file already exists.">
            <Select
              className="w-36"
              value={settings.duplicateBehavior}
              onChange={(e) => update({ duplicateBehavior: e.target.value as Settings["duplicateBehavior"] })}
              aria-label="Conflict behavior"
            >
              <option value="ask">Ask</option>
              <option value="rename">Rename (add suffix)</option>
              <option value="overwrite">Overwrite</option>
              <option value="skip">Skip</option>
            </Select>
          </SettingRow>
        </SettingsSection>

        {/* Media Tools & Dependencies */}
        <ToolchainCard focused={focusToolchain} />

        {/* Aria2 High-Performance Acceleration */}
        <Aria2cCard settings={settings} update={update} />

        {/* Post-Download Automation */}
        <AutomationCard />

        {/* Custom Community QuickJS Extractors */}
        <PluginsCard />

        {/* 4. Speed & Network */}
        <SettingsSection id="network" title="Speed & Network" description="Bandwidth throttling, retries, and SSRF redirect guard.">
          <SettingRow label="Global speed limit" description="Cap total download bandwidth across all active tasks.">
            <div className="flex items-center gap-3">
              <Switch
                checked={settings.speedLimitEnabled}
                onCheckedChange={(v) => update({ speedLimitEnabled: v })}
                aria-label="Enable speed limit"
              />
              <Input
                className="w-28"
                type="number"
                min="1"
                value={settings.speedLimitKBs}
                onChange={(e) => update({ speedLimitKBs: num(e.target.value, 1024) })}
                disabled={!settings.speedLimitEnabled}
                aria-label="Speed limit KB/s"
              />
              <span className="text-xs text-muted-foreground">KB/s</span>
            </div>
          </SettingRow>

          <SettingRow label="Network timeout" description="Connection establishment ceiling before timing out.">
            <div className="flex items-center gap-2">
              <Input
                className="w-24"
                type="number"
                min="1"
                max="600"
                value={settings.timeoutSeconds}
                onChange={(e) => update({ timeoutSeconds: num(e.target.value, 30) })}
                aria-label="Timeout seconds"
              />
              <span className="text-xs text-muted-foreground">seconds</span>
            </div>
          </SettingRow>

          <SettingRow label="Retry attempts" description="Automatic retry count on network dropouts.">
            <Select
              className="w-24"
              value={String(settings.retryAttempts)}
              onChange={(e) => update({ retryAttempts: num(e.target.value, 5) })}
              aria-label="Retry attempts"
            >
              {[0, 1, 3, 5, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="Retry delay" description="Backoff pattern between retries.">
            <Select
              className="w-36"
              value={settings.retryDelay}
              onChange={(e) => update({ retryDelay: e.target.value as Settings["retryDelay"] })}
              aria-label="Retry delay"
            >
              <option value="exponential">Exponential</option>
              <option value="linear">Linear</option>
              <option value="fixed">Fixed</option>
            </Select>
          </SettingRow>

          <SettingRow label="Connection strategy" description="How aggressively connections ramp up.">
            <Select
              className="w-36"
              value={settings.connectionStrategy}
              onChange={(e) => update({ connectionStrategy: e.target.value as Settings["connectionStrategy"] })}
              aria-label="Connection strategy"
            >
              <option value="conservative">Conservative</option>
              <option value="balanced">Balanced</option>
              <option value="aggressive">Aggressive</option>
            </Select>
          </SettingRow>

          <SettingRow
            label="Allow local-network redirects"
            description="Permit redirects from public websites to private LAN/loopback addresses (disabled by default for SSRF protection)."
          >
            <Switch
              checked={settings.allowPrivateRedirects ?? false}
              onCheckedChange={(v) => update({ allowPrivateRedirects: v })}
              aria-label="Allow private redirects"
            />
          </SettingRow>
        </SettingsSection>

        {/* 5. Notifications */}
        <SettingsSection id="notifications" title="Notifications" description="Desktop alerts and sounds.">
          <SettingRow label="Download completed" description="Show notification when a file finishes.">
            <Switch
              checked={settings.notifications.completed}
              onCheckedChange={(v) => update({ notifications: { ...settings.notifications, completed: v } })}
              aria-label="Notify completed"
            />
          </SettingRow>

          <SettingRow label="Download failed" description="Show notification when a file encounters an error.">
            <Switch
              checked={settings.notifications.failed}
              onCheckedChange={(v) => update({ notifications: { ...settings.notifications, failed: v } })}
              aria-label="Notify failed"
            />
          </SettingRow>

          <SettingRow label="Queue finished" description="Show notification when the entire queue completes.">
            <Switch
              checked={settings.notifications.queueCompleted}
              onCheckedChange={(v) => update({ notifications: { ...settings.notifications, queueCompleted: v } })}
              aria-label="Notify queue completed"
            />
          </SettingRow>

          <SettingRow label="Attention required" description="Show notification when a file conflict occurs while the window is hidden.">
            <Switch
              checked={settings.notifications.attention}
              onCheckedChange={(v) => update({ notifications: { ...settings.notifications, attention: v } })}
              aria-label="Notify attention required"
            />
          </SettingRow>

          <SettingRow label="Audio cues & sound effects" description="Play subtle chimes on download complete, queue finish, and errors.">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => playSound("complete")}
              >
                <Volume2 className="h-3.5 w-3.5" />
                Test Chime
              </Button>
              <Switch
                checked={settings.soundEnabled ?? true}
                onCheckedChange={(v) => update({ soundEnabled: v })}
                aria-label="Sound enabled"
              />
            </div>
          </SettingRow>

          <SettingRow label="Floating mini drop-target" description="Keep a subtle floating widget on your desktop to easily drop URLs into Grabit.">
            <div className="flex items-center gap-2">
              <Switch
                checked={settings.dropTargetEnabled ?? false}
                onCheckedChange={(v) => {
                  update({ dropTargetEnabled: v });
                  if (v) {
                    window.open("/drop-target", "drop-target", "width=120,height=120");
                  }
                }}
                aria-label="Drop target enabled"
              />
            </div>
          </SettingRow>
        </SettingsSection>

        {/* 6. Privacy */}
        <SettingsSection id="privacy" title="Privacy" description="Local-first controls. No telemetry, ever.">
          <SettingRow label="Clipboard monitor" description="Auto-detect copied URLs matching downloadable formats.">
            <Switch
              checked={settings.clipboardMonitor}
              onCheckedChange={(v) => update({ clipboardMonitor: v })}
              aria-label="Clipboard monitor"
            />
          </SettingRow>

          <SettingRow label="Local download history" description="Record completed and failed items in the local SQLite database.">
            <Switch
              checked={settings.localHistory}
              onCheckedChange={(v) => update({ localHistory: v })}
              aria-label="Local history"
            />
          </SettingRow>

          <div className="flex items-start gap-3 p-4 bg-muted/20">
            <ShieldCheck className="h-5 w-5 text-accent shrink-0 mt-0.5" />
            <div className="text-xs text-muted-foreground leading-relaxed">
              <strong className="text-foreground font-medium">Zero Telemetry Promise:</strong> Grabit does not collect analytics, track downloads, or phone home. Your data remains strictly on your local computer.
            </div>
          </div>
        </SettingsSection>

        {/* 7. Browser Integration */}
        <SettingsSection id="browser" title="Browser" description="Send downloads directly from your browser to Grabit with zero-config localhost bridge & native messaging.">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <p className="text-xs text-muted-foreground">
              Real-time detection shows browsers installed on this computer and live extension connection status.
            </p>
            <Button
              size="sm"
              onClick={() => {
                setConnectTargetBrowser(undefined);
                setConnectOpen(true);
              }}
            >
              Connect Browser
            </Button>
          </div>

          {extInfo?.extensionPath && (
            <div className="mb-3 rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-foreground">Extension Files on Your PC</p>
                  <p className="text-[11px] text-muted-foreground">
                    Load this folder in your browser with Developer mode enabled.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(extInfo.extensionPath);
                      setExtPathCopied(true);
                      setTimeout(() => setExtPathCopied(false), 2_000);
                      toast({ title: "Extension path copied", description: extInfo.extensionPath });
                    }}
                  >
                    {extPathCopied ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                    {extPathCopied ? "Copied" : "Copy Path"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => void openExtensionFolder("chrome")}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open Extension Folder
                  </Button>
                </div>
              </div>
              <p className="font-mono text-[11px] break-all rounded bg-background/70 px-2.5 py-1.5 border border-border/40 select-all">
                {extInfo.extensionPath}
              </p>
            </div>
          )}

          {(browserStatus?.browsers.filter((entry) => entry.osInstalled) ?? []).map((entry) => (
            <SettingRow
              key={entry.browser}
              label={entry.displayName || entry.browser[0].toUpperCase() + entry.browser.slice(1)}
              description={
                entry.connected
                  ? "Connected. Extension is active and talking to Grabit in real time."
                  : "Not connected yet. Click Setup in Browser to load the Grabit extension."
              }
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-2 w-2 rounded-full",
                    entry.connected ? "bg-success" : "bg-muted-foreground/40"
                  )}
                />
                <span
                  className={cn(
                    "text-xs font-medium",
                    entry.connected ? "text-success" : "text-muted-foreground"
                  )}
                >
                  {entry.connected ? "Connected" : "Not Connected"}
                </span>
                {entry.connected ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void disconnect(entry.browser)}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setConnectTargetBrowser(entry.browser);
                      setConnectOpen(true);
                    }}
                  >
                    Setup in Browser
                  </Button>
                )}
              </div>
            </SettingRow>
          ))}

          {browserStatus && browserStatus.browsers.filter((entry) => entry.osInstalled).length === 0 && (
            <p className="py-3 text-xs text-muted-foreground">
              No supported browsers detected on this system yet. Use Connect Browser above to view extension files.
            </p>
          )}
        </SettingsSection>

        {/* 8. Local LAN Remote */}
        <SettingsSection id="remote" title="Remote Access" description="Access Grabit from smartphones or other computers on your home network.">
          <WebRemoteCard />
        </SettingsSection>

        {/* 8. Advanced */}
        <SettingsSection id="advanced" title="Advanced" description="Proxy, custom headers, and data management.">
          {dbInfo && (
            <SettingRow
              label="Database"
              description={`${dbInfo.migrationsApplied} migrations applied. Local SQLite storage. Your data never leaves this device.`}
            >
              <span className="max-w-[240px] truncate font-mono text-xs text-muted-foreground" title={dbInfo.path}>
                {dbInfo.path}
              </span>
            </SettingRow>
          )}

          <SettingRow label="Maximum total connections" description="Global ceiling for concurrent TCP sockets across all downloads.">
            <Select
              className="w-24"
              value={String(settings.maxTotalConnections)}
              onChange={(e) => update({ maxTotalConnections: num(e.target.value, 64) })}
              aria-label="Max total connections"
            >
              {[8, 16, 32, 64, 128].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="Custom HTTP headers" description="Sent with every download request (newline-separated Name: Value).">
            <Input
              className="w-64 sm:w-80"
              placeholder="Authorization: Bearer …"
              value={settings.customHeaders}
              onChange={(e) => update({ customHeaders: e.target.value })}
              aria-label="Custom headers"
            />
          </SettingRow>

          <div className="p-4">
            <ProxyCard settings={settings} update={update} />
          </div>

          <SettingRow label="Debug logging" description="Writes verbose logs to local disk. Sensitive credentials are never logged.">
            <Switch
              checked={settings.debugLogging}
              onCheckedChange={(v) => update({ debugLogging: v })}
              aria-label="Debug logging"
            />
          </SettingRow>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 p-4">
            <div>
              <p className="text-xs font-medium text-foreground">Universal Downloads Backup</p>
              <p className="text-xs text-muted-foreground">Export or import download lists in IDM (.ef2), JDownloader, CSV, JSON, Wget, or Aria2 format.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setExportDownloadsOpen(true)}>
                <Download className="h-4 w-4" /> Export Downloads...
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setImportDownloadsOpen(true)}>
                <Upload className="h-4 w-4" /> Import Downloads...
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs text-muted-foreground">Export, import, or reset your application settings.</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={exportSettings}>
                <Download className="h-4 w-4" /> Export Settings
              </Button>
              <Button variant="outline" size="sm" onClick={() => importRef.current?.click()}>
                <Upload className="h-4 w-4" /> Import Settings
              </Button>
              <input
                ref={importRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={onImportFile}
                aria-label="Import settings file"
              />
              <Button variant="destructive" size="sm" onClick={() => setResetOpen(true)}>
                Reset
              </Button>
            </div>
          </div>
        </SettingsSection>
      </div>

      <ConnectBrowserDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        initialBrowser={connectTargetBrowser}
        prefilledId={browserStatus?.chromeExtensionId ?? null}
        onConnected={refreshBrowserStatus}
      />

      <ExportDownloadsDialog
        open={exportDownloadsOpen}
        onOpenChange={setExportDownloadsOpen}
        downloads={downloads}
      />

      <ImportDownloadsDialog
        open={importDownloadsOpen}
        onOpenChange={setImportDownloadsOpen}
      />

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset settings?"
        description="All settings return to their defaults. Downloaded files are never touched."
        confirmLabel="Reset Settings"
        onConfirm={() => {
          reset();
          toast({ title: "Settings reset" });
        }}
      />
    </PageContainer>
  );
}
