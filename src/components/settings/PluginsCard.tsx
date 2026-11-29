import { useEffect, useState, useRef, type ChangeEvent } from "react";
import {
  Puzzle,
  Plus,
  RefreshCw,
  Trash2,
  Play,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Upload,
  Globe,
  Sliders,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "@/stores/notificationStore";
import {
  getPlugins,
  togglePlugin,
  reloadPlugins,
  installPlugin,
  installPluginZip,
  deletePlugin,
  testPluginExtractor,
} from "@/services/pluginService";
import type { PluginMetadata } from "@/types/plugin";
import type { AnalyzedResource, AnalyzedFormat } from "@/types/media";
import { formatBytes } from "@/utils/formatBytes";

const STARTER_MANIFEST = `{
  "id": "my-site-extractor",
  "name": "My Custom Site Extractor",
  "version": "1.0.0",
  "author": "Community Developer",
  "description": "Extracts direct 1080p stream links from my-site.com",
  "urlPatterns": [
    "^https?://(?:www\\\\.)?my-site\\\\.com/watch/.*"
  ],
  "enabled": true
}`;

const STARTER_SCRIPT = `/**
 * Custom Grabit QuickJS Extractor
 * ctx parameters:
 * - ctx.url: string (target URL)
 * - ctx.fetch(url): string (fetches text/HTML synchronously)
 * - ctx.log(msg): void (logs to Grabit console)
 */
function extract(ctx) {
  ctx.log("Extracting media for: " + ctx.url);

  // Fetch page HTML
  // const html = ctx.fetch(ctx.url);

  return {
    title: "Extracted Video Title",
    filename: "video.mp4",
    url: ctx.url,
    mimeType: "video/mp4",
    formats: [
      {
        id: "1080p",
        label: "1080p Full HD",
        url: ctx.url,
        container: "mp4",
        group: "videos"
      }
    ]
  };
}
`;

export function PluginsCard() {
  const [plugins, setPlugins] = useState<PluginMetadata[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  // Install Dialog State
  const [installOpen, setInstallOpen] = useState(false);
  const [installTab, setInstallTab] = useState<"code" | "zip">("code");
  const [manifestText, setManifestText] = useState(STARTER_MANIFEST);
  const [scriptText, setScriptText] = useState(STARTER_SCRIPT);
  const [installing, setInstalling] = useState(false);
  const zipInputRef = useRef<HTMLInputElement>(null);

  // Test Extractor Dialog State
  const [testPlugin, setTestPlugin] = useState<PluginMetadata | null>(null);
  const [testUrl, setTestUrl] = useState("");
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState<AnalyzedResource | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const fetchPlugins = async () => {
    setLoading(true);
    try {
      const list = await getPlugins();
      setPlugins(list);
    } catch (err: any) {
      toast({ title: "Failed to load plugins", description: err?.message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPlugins();
  }, []);

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await togglePlugin(id, !current);
      setPlugins((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !current } : p)));
      toast({ title: !current ? "Plugin enabled" : "Plugin disabled" });
    } catch (err: any) {
      toast({ title: "Could not toggle plugin", description: err?.message, variant: "error" });
    }
  };

  const handleReload = async () => {
    setLoading(true);
    try {
      const list = await reloadPlugins();
      setPlugins(list);
      toast({ title: "Plugins reloaded", variant: "success" });
    } catch (err: any) {
      toast({ title: "Failed to reload plugins", description: err?.message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePlugin(id);
      setPlugins((prev) => prev.filter((p) => p.id !== id));
      toast({ title: "Plugin removed", variant: "success" });
    } catch (err: any) {
      toast({ title: "Could not delete plugin", description: err?.message, variant: "error" });
    }
  };

  const handleInstallCode = async () => {
    setInstalling(true);
    try {
      const created = await installPlugin(manifestText, scriptText);
      setPlugins((prev) => [...prev.filter((p) => p.id !== created.id), created]);
      setInstallOpen(false);
      toast({ title: "Plugin installed successfully", description: created.name, variant: "success" });
    } catch (err: any) {
      toast({ title: "Plugin installation failed", description: err?.message, variant: "error" });
    } finally {
      setInstalling(false);
    }
  };

  const handleZipFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setInstalling(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = (reader.result as string).split(",")[1];
        const created = await installPluginZip(base64);
        setPlugins((prev) => [...prev.filter((p) => p.id !== created.id), created]);
        setInstallOpen(false);
        toast({ title: "Plugin zip installed", description: created.name, variant: "success" });
      } catch (err: any) {
        toast({ title: "Zip installation failed", description: err?.message, variant: "error" });
      } finally {
        setInstalling(false);
        if (zipInputRef.current) zipInputRef.current.value = "";
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunTest = async () => {
    if (!testPlugin || !testUrl.trim()) return;
    setTestRunning(true);
    setTestResult(null);
    setTestError(null);

    try {
      const res = await testPluginExtractor(testPlugin.id, testUrl.trim());
      setTestResult(res);
      toast({ title: "Extraction successful!", variant: "success" });
    } catch (err: any) {
      setTestError(err?.message || "Extraction failed");
    } finally {
      setTestRunning(false);
    }
  };

  const filteredPlugins = plugins.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.id.toLowerCase().includes(search.toLowerCase()) ||
      p.description.toLowerCase().includes(search.toLowerCase()) ||
      p.urlPatterns.some((pattern) => pattern.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Puzzle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-foreground">Custom Extractors & Plugins</h3>
              <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Sandboxed QuickJS
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Write or install community JavaScript plugins to extract direct high-speed streams from custom sites.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleReload}
            disabled={loading}
            className="gap-1.5"
            title="Hot reload plugins from disk"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Reload
          </Button>
          <Button size="sm" onClick={() => setInstallOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Install Plugin
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Input
          placeholder="Filter plugins by name or pattern..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm text-xs"
        />
        <span className="text-xs text-muted-foreground">
          {filteredPlugins.length} {filteredPlugins.length === 1 ? "plugin" : "plugins"} available
        </span>
      </div>

      <div className="divide-y divide-border rounded-lg border border-border bg-surface-raised/40">
        {filteredPlugins.length > 0 ? (
          filteredPlugins.map((plugin) => (
            <div key={plugin.id} className="flex flex-wrap items-start justify-between gap-4 p-4 transition-colors hover:bg-muted/15">
              <div className="space-y-1.5 min-w-[280px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-foreground">{plugin.name}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                    v{plugin.version}
                  </span>
                  {plugin.builtin ? (
                    <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400">
                      Built-in Sample
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                      Community Plugin
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground/70">by {plugin.author}</span>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">{plugin.description}</p>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-medium text-muted-foreground/80 flex items-center gap-1">
                    <Globe className="h-3 w-3" /> Patterns:
                  </span>
                  {plugin.urlPatterns.map((pat, idx) => (
                    <code
                      key={idx}
                      className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground border border-border/40"
                    >
                      {pat}
                    </code>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTestPlugin(plugin);
                    setTestUrl(plugin.urlPatterns[0]?.replace(/^\^|\.\*|\$$/g, "") || "https://example.com/watch/video");
                    setTestResult(null);
                    setTestError(null);
                  }}
                  className="gap-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5 text-accent" /> Test
                </Button>

                <div className="flex items-center gap-2">
                  <Switch
                    checked={plugin.enabled}
                    onCheckedChange={() => handleToggle(plugin.id, plugin.enabled)}
                    aria-label={`Toggle ${plugin.name}`}
                  />
                  <span className="text-xs font-medium text-muted-foreground">
                    {plugin.enabled ? "Active" : "Disabled"}
                  </span>
                </div>

                {!plugin.builtin && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(plugin.id)}
                    className="h-8 w-8 text-muted-foreground hover:text-danger hover:bg-danger/10"
                    title="Delete plugin"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No custom plugins match your search filter.
          </div>
        )}
      </div>

      {/* INSTALL PLUGIN MODAL */}
      <Dialog open={installOpen} onOpenChange={setInstallOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-accent" /> Install Custom Extractor Plugin
            </DialogTitle>
          </DialogHeader>

          <div className="flex items-center gap-2 border-b border-border pb-3">
            <Button
              variant={installTab === "code" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setInstallTab("code")}
              className="gap-1.5"
            >
              <FileCode className="h-4 w-4" /> Manifest & Code
            </Button>
            <Button
              variant={installTab === "zip" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setInstallTab("zip")}
              className="gap-1.5"
            >
              <Upload className="h-4 w-4" /> Upload .zip Package
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            {installTab === "code" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">plugin.json Manifest</label>
                  <textarea
                    rows={7}
                    value={manifestText}
                    onChange={(e) => setManifestText(e.target.value)}
                    className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">extractor.js Script</label>
                  <textarea
                    rows={12}
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-10 text-center space-y-3">
                <Upload className="h-8 w-8 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium text-foreground">Select Plugin Archive</p>
                  <p className="text-xs text-muted-foreground">
                    Must contain <code className="text-accent">plugin.json</code> and{" "}
                    <code className="text-accent">extractor.js</code>
                  </p>
                </div>
                <input
                  ref={zipInputRef}
                  type="file"
                  accept=".zip"
                  onChange={handleZipFile}
                  className="hidden"
                />
                <Button variant="secondary" onClick={() => zipInputRef.current?.click()} disabled={installing}>
                  Browse .zip File...
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border">
            <Button variant="ghost" onClick={() => setInstallOpen(false)}>
              Cancel
            </Button>
            {installTab === "code" && (
              <Button onClick={handleInstallCode} disabled={installing} className="gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> {installing ? "Installing..." : "Install & Activate"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TEST EXTRACTOR MODAL */}
      <Dialog open={!!testPlugin} onOpenChange={(open) => !open && setTestPlugin(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-accent" /> Test Extractor: {testPlugin?.name}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 flex-1 overflow-y-auto">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Target Test URL</label>
              <div className="flex gap-2">
                <Input
                  value={testUrl}
                  onChange={(e) => setTestUrl(e.target.value)}
                  placeholder="https://sample-media.org/watch/123"
                  className="font-mono text-xs"
                />
                <Button onClick={handleRunTest} disabled={testRunning} className="gap-1.5 shrink-0">
                  <Play className={`h-4 w-4 ${testRunning ? "animate-pulse" : ""}`} />
                  {testRunning ? "Executing..." : "Run"}
                </Button>
              </div>
            </div>

            {testError && (
              <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="break-all">{testError}</div>
              </div>
            )}

            {testResult && (
              <div className="rounded-lg border border-border bg-surface-raised/40 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                  <CheckCircle2 className="h-4 w-4" /> Extraction Succeeded
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Title:</span>
                    <span className="font-medium text-foreground truncate max-w-[280px]">{testResult.title}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Filename:</span>
                    <span className="font-mono text-foreground">{testResult.filename}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">MIME Type:</span>
                    <span className="font-mono text-muted-foreground">{testResult.mimeType || "auto"}</span>
                  </div>
                </div>

                {testResult.formats && testResult.formats.length > 0 && (
                  <div className="space-y-1.5 border-t border-border pt-2">
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground">Resolved Formats</span>
                    <div className="divide-y divide-border/60 rounded border border-border/40">
                      {testResult.formats.map((fmt: AnalyzedFormat) => (
                        <div key={fmt.id} className="flex items-center justify-between p-2 text-xs">
                          <div>
                            <span className="font-medium text-foreground">{fmt.label}</span>
                            <span className="ml-2 text-[10px] uppercase font-mono text-muted-foreground">
                              {fmt.container}
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground font-mono">
                            {fmt.sizeBytes ? formatBytes(fmt.sizeBytes) : "Live Stream"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="secondary" onClick={() => setTestPlugin(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
