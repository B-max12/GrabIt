import { useEffect, useState } from "react";
import {
  Smartphone,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Radio,
  Loader2,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import { getWebRemoteInfo, startWebRemote, stopWebRemote, type WebRemoteInfo } from "@/services/webRemoteService";
import { isTauri } from "@/services/tauri";

export function WebRemoteCard() {
  const settings = useSettingsStore();
  const updateSettings = useSettingsStore((s) => s.update);

  const [remoteInfo, setRemoteInfo] = useState<WebRemoteInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [portInput, setPortInput] = useState(settings.webRemotePort?.toString() ?? "9876");

  const refreshInfo = async () => {
    if (!isTauri()) return;
    try {
      const info = await getWebRemoteInfo();
      setRemoteInfo(info);
      setPortInput(info.port.toString());
    } catch {
      // Ignored if web remote server info not yet initialized
    }
  };

  useEffect(() => {
    void refreshInfo();
  }, []);

  const handleToggle = async (enabled: boolean) => {
    updateSettings({ webRemoteEnabled: enabled });
    if (!isTauri()) return;

    setLoading(true);
    try {
      if (enabled) {
        const pin = settings.webRemotePin || "1234";
        const port = parseInt(portInput, 10) || 9876;
        await startWebRemote(port, pin);
        toast({ title: "LAN Remote Started", description: `Listening on port ${port}` });
      } else {
        await stopWebRemote();
        toast({ title: "LAN Remote Stopped" });
      }
      await refreshInfo();
    } catch (err: unknown) {
      toast({
        title: "Web Remote Error",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePin = () => {
    const newPin = Math.floor(1000 + Math.random() * 9000).toString();
    updateSettings({ webRemotePin: newPin });
    if (remoteInfo?.isRunning) {
      const port = parseInt(portInput, 10) || 9876;
      void startWebRemote(port, newPin).then(refreshInfo);
    }
    toast({ title: "New PIN Generated", description: `PIN updated to ${newPin}` });
  };

  const copyToClipboard = (text: string, isPin = false) => {
    navigator.clipboard.writeText(text);
    if (isPin) {
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    } else {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
    toast({ title: "Copied to clipboard" });
  };

  const isRunning = remoteInfo?.isRunning ?? settings.webRemoteEnabled;
  const currentPin = remoteInfo?.pin ?? settings.webRemotePin ?? "1234";
  const currentUrl = remoteInfo?.url ?? `http://localhost:${settings.webRemotePort || 9876}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold">Local LAN Web Remote</h3>
              {isRunning && (
                <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20 text-[10px] gap-1 px-2 py-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
                  Online
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Monitor and control downloads from any smartphone, tablet, or browser on your local Wi-Fi.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
          <Switch
            checked={!!isRunning}
            onCheckedChange={handleToggle}
            disabled={loading}
          />
        </div>
      </div>

      {isRunning && (
        <div className="space-y-4 pt-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Remote URL */}
            <div className="p-3 rounded-xl border border-border/50 bg-muted/20 space-y-2">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
                <span>LAN Access URL</span>
                <Radio className="h-3 w-3 text-primary" />
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={currentUrl}
                  className="font-mono text-xs h-8 bg-background/50 selection:bg-primary/20"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 shrink-0"
                  onClick={() => copyToClipboard(currentUrl)}
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 shrink-0"
                  onClick={() => window.open(currentUrl, "_blank")}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* PIN Security */}
            <div className="p-3 rounded-xl border border-border/50 bg-muted/20 space-y-2">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
                <span>Access PIN Code</span>
                <ShieldCheck className="h-3 w-3 text-primary" />
              </Label>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center justify-center font-mono font-bold tracking-widest text-base h-8 rounded-md border border-border/50 bg-background/50 text-foreground">
                  {currentPin}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 shrink-0"
                  onClick={() => copyToClipboard(currentPin, true)}
                >
                  {copiedPin ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 shrink-0"
                  onClick={handleGeneratePin}
                  title="Generate new PIN"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl border border-border/30 bg-primary/5 text-xs text-muted-foreground flex items-start gap-2.5">
            <Radio className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="leading-relaxed text-[11px]">
              Open the URL above in your phone’s browser while connected to the same Wi-Fi network. You’ll be prompted to enter the 4-digit PIN once for persistent pairing.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
