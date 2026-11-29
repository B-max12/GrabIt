import { useState } from "react";
import { Globe, Shield, CheckCircle2, XCircle, Loader2, ArrowRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { testProxyConnection, type ProxyTestResult } from "@/services/settingsService";
import type { Settings } from "@/types/settings";
import { cn } from "@/lib/utils";

interface ProxyCardProps {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  className?: string;
}

export function ProxyCard({ settings, update, className }: ProxyCardProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProxyTestResult | null>(null);

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testProxyConnection(settings);
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || "Failed to reach proxy",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className={cn("rounded-2xl border border-border/60 bg-surface/50 p-5 space-y-4 shadow-xs", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Proxy Network Routing</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Route downloads, stream analyzers, and API requests through a secure proxy.
            </p>
          </div>
        </div>
        <Switch
          checked={settings.proxyEnabled}
          onCheckedChange={(v) => {
            update({ proxyEnabled: v });
            setTestResult(null);
          }}
          aria-label="Enable proxy"
        />
      </div>

      {settings.proxyEnabled && (
        <div className="pt-2 border-t border-border/40 space-y-4 animate-fade-in">
          {/* Protocol, Host, Port */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3">
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Protocol
              </label>
              <Select
                value={settings.proxyType}
                onChange={(e) => update({ proxyType: e.target.value as Settings["proxyType"] })}
                className="w-full text-xs"
              >
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="socks5">SOCKS5</option>
              </Select>
            </div>

            <div className="sm:col-span-6">
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Proxy Host / IP
              </label>
              <Input
                placeholder="127.0.0.1 or proxy.example.com"
                value={settings.proxyHost}
                onChange={(e) => update({ proxyHost: e.target.value })}
                className="text-xs font-mono"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Port
              </label>
              <Input
                type="number"
                placeholder="8080"
                value={settings.proxyPort || ""}
                onChange={(e) => update({ proxyPort: Number(e.target.value) || 0 })}
                className="text-xs font-mono"
              />
            </div>
          </div>

          {/* Authentication Section */}
          <div className="rounded-xl border border-border/40 bg-muted/20 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium text-foreground">Proxy Authentication</span>
              </div>
              <Switch
                checked={!!settings.proxyAuth}
                onCheckedChange={(v) => update({ proxyAuth: v })}
                aria-label="Require proxy authentication"
              />
            </div>

            {settings.proxyAuth && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-[11px] text-muted-foreground block mb-1">
                    Username
                  </label>
                  <Input
                    placeholder="Username"
                    value={settings.proxyUser || ""}
                    onChange={(e) => update({ proxyUser: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground block mb-1">
                    Password
                  </label>
                  <Input
                    type="password"
                    placeholder="••••••••"
                    value={settings.proxyPass || ""}
                    onChange={(e) => update({ proxyPass: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Test connection & feedback */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleTest}
                disabled={testing || !settings.proxyHost.trim()}
                className="h-8 text-xs gap-1.5"
              >
                {testing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Testing Connection...</span>
                  </>
                ) : (
                  <>
                    <span>Test Proxy Connection</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-70" />
                  </>
                )}
              </Button>
            </div>

            {testResult && (
              <div
                className={cn(
                  "flex items-center gap-2 text-xs font-medium rounded-lg px-2.5 py-1.5 border animate-fade-in",
                  testResult.success
                    ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                    : "bg-rose-500/10 text-rose-500 border-rose-500/20"
                )}
              >
                {testResult.success ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
