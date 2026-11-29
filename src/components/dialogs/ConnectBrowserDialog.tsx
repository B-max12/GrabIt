import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  connectBrowser,
  getBrowserStatus,
  getExtensionInfo,
  openBrowserExtensionsPage,
  openExtensionFolder,
  registerAllBrowsers,
  subscribeBrowserConnected,
  type BrowserKind,
  type ExtensionInfo,
} from "@/services/browserService";
import { tauriCommandError } from "@/services/tauri";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FolderOpen,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const ALL_CHOICES: { id: BrowserKind; label: string; needsId: boolean }[] = [
  { id: "chrome", label: "Google Chrome", needsId: true },
  { id: "brave", label: "Brave", needsId: true },
  { id: "edge", label: "Microsoft Edge", needsId: true },
  { id: "chromium", label: "Chromium", needsId: true },
  { id: "firefox", label: "Firefox", needsId: false },
];

export function ConnectBrowserDialog({
  open,
  onOpenChange,
  initialBrowser,
  prefilledId,
  onConnected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialBrowser?: BrowserKind;
  prefilledId: string | null;
  onConnected: () => void;
}) {
  const [browser, setBrowser] = useState<BrowserKind>(initialBrowser ?? "chrome");
  const [availableChoices, setAvailableChoices] = useState(ALL_CHOICES);
  const [extensionId, setExtensionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [extInfo, setExtInfo] = useState<ExtensionInfo | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [connectedBrowserName, setConnectedBrowserName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    if (prefilledId) setExtensionId(prefilledId);
  }, [prefilledId]);

  useEffect(() => {
    if (open && initialBrowser) {
      setBrowser(initialBrowser);
    }
  }, [open, initialBrowser]);

  useEffect(() => {
    if (!open) return;

    const refresh = () => {
      void getExtensionInfo(browser).then((info) => {
        if (info) {
          setExtInfo(info);
          if (info.isConnected) {
            setLiveConnected(true);
          }
          if (!prefilledId && info.extensionId && !extensionId) {
            setExtensionId(info.extensionId);
          }
        }
      });
      void getBrowserStatus().then((st) => {
        if (!st) return;
        const installedEntries = st.browsers.filter((b) => b.osInstalled);
        if (installedEntries.length > 0) {
          const filtered = installedEntries.map((entry) => {
            const base = ALL_CHOICES.find((c) => c.id === entry.browser);
            return {
              id: entry.browser,
              label: entry.displayName || base?.label || entry.browser,
              needsId: base?.needsId ?? true,
            };
          });
          setAvailableChoices(filtered);
          if (!initialBrowser && !filtered.some((f) => f.id === browser)) {
            setBrowser(filtered[0].id);
          }
        }
        const hit = installedEntries.find((b) => b.connected);
        if (hit) {
          setLiveConnected(true);
          setConnectedBrowserName(hit.displayName || hit.browser);
        } else {
          setLiveConnected(false);
          setConnectedBrowserName(null);
        }
      });
    };

    refresh();
    const timer = setInterval(refresh, 1_500);
    const unsub = subscribeBrowserConnected((b) => {
      setLiveConnected(true);
      setConnectedBrowserName(b);
      onConnected();
    });

    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [open, browser, initialBrowser, prefilledId, onConnected]);

  const selectedChoice =
    availableChoices.find((c) => c.id === browser) ?? availableChoices[0] ?? ALL_CHOICES[0];

  const handle1ClickSetup = async () => {
    setBusy(true);
    try {
      await registerAllBrowsers();
      await openExtensionFolder(browser);
      await openBrowserExtensionsPage(browser);
      toast({
        title: "Setup guide & folder opened",
        description:
          browser === "firefox"
            ? "Follow the opened setup page and load manifest.json from your Downloads/GrabitExtension/firefox folder."
            : "Follow the opened setup tab in your browser and drag the opened chrome folder into Developer mode.",
        variant: "success",
      });
      onConnected();
    } catch (err) {
      toast({
        title: "Could not launch setup",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPath = () => {
    if (extInfo?.extensionPath) {
      void navigator.clipboard.writeText(extInfo.extensionPath);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
      toast({
        title: "Folder path copied",
        description: "Extension folder path copied to clipboard.",
        variant: "default",
      });
    }
  };

  const handleConnectNative = async () => {
    if (selectedChoice.needsId && !extensionId.trim()) {
      toast({
        title: "Extension ID required",
        description: "Enter the 32-character Extension ID from your browser.",
        variant: "error",
      });
      return;
    }

    setBusy(true);
    try {
      await connectBrowser(browser, selectedChoice.needsId ? extensionId.trim() : undefined);
      toast({
        title: "Native host registered",
        description: `Registered native messaging host for ${selectedChoice.label}.`,
        variant: "success",
      });
      onConnected();
    } catch (err) {
      toast({
        title: "Could not register native host",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const extUrlHint =
    browser === "brave"
      ? "brave://extensions"
      : browser === "edge"
        ? "edge://extensions"
        : browser === "firefox"
          ? "about:debugging#/runtime/this-firefox"
          : "chrome://extensions";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Connect Grabit Browser Extension
          </DialogTitle>
          <DialogDescription>
            Zero-config loopback bridge connects your installed browsers automatically with no manual Extension ID setup needed.
          </DialogDescription>
        </DialogHeader>

        {/* Live Connection Banner */}
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs transition-colors",
            liveConnected
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-200"
          )}
        >
          <div className="flex items-center gap-2.5">
            {liveConnected ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Radio className="h-4 w-4 text-amber-400 animate-pulse shrink-0" />
            )}
            <div>
              <p className="font-semibold">
                {liveConnected
                  ? `Connected! Grabit Extension is live${connectedBrowserName ? ` (${connectedBrowserName})` : ""}`
                  : "Waiting for browser extension ping on 127.0.0.1:49876"}
              </p>
              <p className="text-[11px] opacity-80">
                {liveConnected
                  ? "Auto-catch downloads, video grab bar, and cookie sync are active."
                  : "Follow the steps below to load the extension. This banner turns green automatically."}
              </p>
            </div>
          </div>
        </div>

        {/* Browser Selector Pills */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            1. Choose Your Installed Browser
          </span>
          <div className="flex flex-wrap gap-2">
            {availableChoices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => setBrowser(choice.id)}
                className={cn(
                  "rounded-md border px-3 py-2 text-xs font-medium transition-colors text-center flex-1 min-w-[110px]",
                  browser === choice.id
                    ? "border-primary bg-primary/15 text-primary ring-1 ring-primary"
                    : "border-border bg-surface/50 hover:bg-muted/40 text-muted-foreground hover:text-foreground"
                )}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        {/* 1-Click Launch Box */}
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary shrink-0" />
              <h4 className="text-sm font-semibold text-foreground">
                2. Install Extension in 10 Seconds
              </h4>
            </div>
            <Button
              size="sm"
              className="gap-1.5 shrink-0"
              disabled={busy}
              onClick={() => void handle1ClickSetup()}
            >
              <ExternalLink className="h-4 w-4" />
              1-Click Launch Browser &amp; Folder
            </Button>
          </div>

          {browser === "firefox" ? (
            <ol className="space-y-1.5 text-xs text-foreground/90 list-decimal list-inside pl-0.5">
              <li>
                In the opened Firefox setup tab, copy <code className="bg-muted px-1 rounded">{extUrlHint}</code> into the address bar and click <strong>Load Temporary Add-on</strong>.
              </li>
              <li>
                Select <code className="bg-muted px-1 rounded">manifest.json</code> inside the opened{" "}
                <strong>firefox</strong> folder. Status turns green immediately.
              </li>
            </ol>
          ) : (
            <ol className="space-y-1.5 text-xs text-foreground/90 list-decimal list-inside pl-0.5">
              <li>
                In the opened setup tab inside {selectedChoice.label}, click <strong>Copy {extUrlHint}</strong> and paste it into a new tab, then enable <strong>Developer mode</strong> (top right).
              </li>
              <li>
                <strong>Drag &amp; drop</strong> the opened <code className="bg-muted px-1 rounded">chrome</code>{" "}
                folder straight onto that browser page (or click <em>Load unpacked</em>).
              </li>
            </ol>
          )}

          <div className="rounded bg-background/80 p-2.5 text-xs border border-border/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Extension Folder Location on PC:</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] gap-1"
                onClick={handleCopyPath}
              >
                {copied ? <CheckCircle2 className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy Path"}
              </Button>
            </div>
            <p className="font-mono text-[11px] break-all bg-muted/60 p-1.5 rounded select-all">
              {extInfo?.extensionPath || "Preparing bundled extension..."}
            </p>
          </div>
        </div>

        {/* Collapsible Advanced Native Messaging ID Override */}
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <span>Advanced: Custom Native Messaging ID (Optional wake-up when Grabit is closed)</span>
            {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showAdvanced && (
            <div className="pt-2 space-y-2">
              {selectedChoice.needsId ? (
                <div className="flex gap-2">
                  <Input
                    id="ext-id"
                    placeholder="cieobippedlebenbcpcleolcjocpgfkm"
                    value={extensionId}
                    onChange={(e) => setExtensionId(e.target.value)}
                    className="font-mono text-xs h-8 flex-1"
                  />
                  <Button size="sm" variant="secondary" className="h-8" onClick={() => void handleConnectNative()} disabled={busy}>
                    Register
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => void handleConnectNative()} disabled={busy}>
                  Re-register Firefox Native Host
                </Button>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between pt-1">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => void openExtensionFolder(browser)}
          >
            <FolderOpen className="h-4 w-4" />
            Open Extension Folder
          </Button>

          <Button variant={liveConnected ? "default" : "ghost"} size="sm" onClick={() => onOpenChange(false)}>
            {liveConnected ? "Done" : "Close"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
