import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Download, Upload, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { SettingRow, SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useSettings } from "@/hooks/useSettings";
import { ACCENTS } from "@/lib/accents";
import { toast } from "@/stores/notificationStore";
import { settingsImportSchema } from "@/utils/validators";
import { isTauri, tauriInvoke } from "@/services/tauri";
import type { Settings } from "@/types/settings";

function num(val: string, fallback: number): number {
  const n = parseInt(val, 10);
  return Number.isNaN(n) ? fallback : n;
}

export default function SettingsPage() {
  const { settings, update, reset } = useSettings();
  const [resetOpen, setResetOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  // Live database info shown in Advanced (native builds only).
  const [dbInfo, setDbInfo] = useState<{ path: string; migrationsApplied: number } | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    tauriInvoke<{ path: string; migrationsApplied: number }>("get_database_info")
      .then(setDbInfo)
      .catch(() => setDbInfo(null));
  }, []);

  const exportSettings = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aurelis-settings-${new Date().toISOString().slice(0, 10)}.json`;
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
        {/* 1. Appearance */}
        <SettingsSection id="appearance" title="Appearance" description="Personalize theme, accent color, and density.">
          <SettingRow label="Theme" description="Choose light, dark, or follow system.">
            <Select
              className="w-36"
              value={settings.theme}
              onChange={(e) => update({ theme: e.target.value as Settings["theme"] })}
              aria-label="Theme"
            >
              <option value="dark">Dark</option>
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

        {/* 2. Downloads */}
        <SettingsSection id="downloads" title="Downloads" description="Default paths and file organization.">
          <SettingRow label="Default Location" description="Base folder where downloads are saved.">
            <Input
              className="w-64 sm:w-80"
              value={settings.defaultPath}
              onChange={(e) => update({ defaultPath: e.target.value })}
              aria-label="Default path"
            />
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
              <option value="ask">Ask every time</option>
              <option value="rename">Rename (add number)</option>
              <option value="overwrite">Overwrite existing</option>
              <option value="skip">Skip download</option>
            </Select>
          </SettingRow>
        </SettingsSection>

        {/* 3. Speed & Limits */}
        <SettingsSection id="speed" title="Speed & Limits" description="Bandwidth throttling.">
          <SettingRow label="Limit download speed" description="Cap total throughput to prevent network congestion.">
            <div className="flex items-center gap-3">
              <Switch
                checked={settings.speedLimitEnabled}
                onCheckedChange={(v) => update({ speedLimitEnabled: v })}
                aria-label="Enable speed limit"
              />
              <Input
                className="w-28 text-right"
                type="number"
                disabled={!settings.speedLimitEnabled}
                value={settings.speedLimitKBs}
                onChange={(e) => update({ speedLimitKBs: num(e.target.value, 20480) })}
                aria-label="Speed limit in KB/s"
              />
              <span className="text-xs text-muted-foreground">KB/s</span>
            </div>
          </SettingRow>
        </SettingsSection>

        {/* 4. Network */}
        <SettingsSection id="network" title="Network" description="Timeouts, retries, and connection tuning.">
          <SettingRow label="Connection timeout" description="Abort connecting after this duration.">
            <div className="flex items-center gap-2">
              <Input
                className="w-20 text-right"
                type="number"
                value={settings.timeoutSeconds}
                onChange={(e) => update({ timeoutSeconds: num(e.target.value, 30) })}
                aria-label="Timeout seconds"
              />
              <span className="text-xs text-muted-foreground">seconds</span>
            </div>
          </SettingRow>

          <SettingRow label="Retry attempts" description="Number of times to retry failed transfers.">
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
              <strong className="text-foreground font-medium">Zero Telemetry Promise:</strong> AURELIS does not collect analytics, track downloads, or phone home. Your data remains strictly on your local computer.
            </div>
          </div>
        </SettingsSection>

        {/* 7. Browser Integration */}
        <SettingsSection id="browser" title="Browser Integration" description="Companion extension communication.">
          <SettingRow label="Google Chrome & Chromium" description="Accept downloads routed from the Chrome extension.">
            <Switch
              checked={settings.browserIntegration.chrome}
              onCheckedChange={(v) => update({ browserIntegration: { ...settings.browserIntegration, chrome: v } })}
              aria-label="Chrome integration"
            />
          </SettingRow>

          <SettingRow label="Mozilla Firefox" description="Accept downloads routed from the Firefox add-on.">
            <Switch
              checked={settings.browserIntegration.firefox}
              onCheckedChange={(v) => update({ browserIntegration: { ...settings.browserIntegration, firefox: v } })}
              aria-label="Firefox integration"
            />
          </SettingRow>

          <SettingRow label="Microsoft Edge" description="Accept downloads routed from Edge.">
            <Switch
              checked={settings.browserIntegration.edge}
              onCheckedChange={(v) => update({ browserIntegration: { ...settings.browserIntegration, edge: v } })}
              aria-label="Edge integration"
            />
          </SettingRow>
        </SettingsSection>

        {/* 8. Advanced */}
        <SettingsSection id="advanced" title="Advanced" description="Proxy, custom headers, and data management.">
          {dbInfo && (
            <SettingRow
              label="Database"
              description={`${dbInfo.migrationsApplied} migrations applied. Local SQLite — your data never leaves this device.`}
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
              onChange={(e) => update({ maxTotalConnections: num(e.target.value, 16) })}
              aria-label="Max total connections"
            >
              {[8, 16, 32, 64, 128].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </SettingRow>

          <SettingRow label="Custom HTTP headers" description="Sent with all download requests. Credentials (Authorization, Cookie) are prohibited.">
            <Input
              className="w-64 sm:w-80 font-mono text-xs"
              placeholder="Header-Name: value"
              value={settings.customHeaders}
              onChange={(e) => update({ customHeaders: e.target.value })}
              aria-label="Custom headers"
            />
          </SettingRow>

          <SettingRow label="Proxy configuration" description="Route traffic through HTTP, HTTPS, or SOCKS5 proxy.">
            <div className="flex flex-wrap items-center gap-2">
              <Switch
                checked={settings.proxyEnabled}
                onCheckedChange={(v) => update({ proxyEnabled: v })}
                aria-label="Enable proxy"
              />
              <Select
                className="w-24"
                value={settings.proxyType}
                onChange={(e) => update({ proxyType: e.target.value as Settings["proxyType"] })}
                aria-label="Proxy type"
                disabled={!settings.proxyEnabled}
              >
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="socks5">SOCKS5</option>
              </Select>
              <Input
                className="w-32"
                placeholder="Host"
                aria-label="Proxy host"
                value={settings.proxyHost}
                onChange={(e) => update({ proxyHost: e.target.value })}
                disabled={!settings.proxyEnabled}
              />
              <Input
                className="w-20"
                type="number"
                placeholder="Port"
                aria-label="Proxy port"
                value={settings.proxyPort || ""}
                onChange={(e) => update({ proxyPort: num(e.target.value, 0) })}
                disabled={!settings.proxyEnabled}
              />
            </div>
          </SettingRow>

          <SettingRow label="Debug logging" description="Writes verbose logs to local disk. Sensitive credentials are never logged.">
            <Switch
              checked={settings.debugLogging}
              onCheckedChange={(v) => update({ debugLogging: v })}
              aria-label="Debug logging"
            />
          </SettingRow>

          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs text-muted-foreground">Export, import, or reset your settings.</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={exportSettings}>
                <Download className="h-4 w-4" /> Export
              </Button>
              <Button variant="secondary" size="sm" onClick={() => importRef.current?.click()}>
                <Upload className="h-4 w-4" /> Import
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
