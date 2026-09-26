import { useEffect, useState } from "react";
import { BookOpen, Flag, Github, ScrollText, Shield } from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { PageContainer } from "@/components/common/PageContainer";
import { Button } from "@/components/ui/button";
import { isTauri, tauriInvoke } from "@/services/tauri";

const LINKS = [
  { label: "GitHub", icon: Github, href: "https://github.com/aurelis-app/aurelis" },
  { label: "Documentation", icon: BookOpen, href: "https://github.com/aurelis-app/aurelis/tree/main/docs" },
  { label: "Report Issue", icon: Flag, href: "https://github.com/aurelis-app/aurelis/issues" },
  { label: "Privacy", icon: Shield, href: "https://github.com/aurelis-app/aurelis/blob/main/SECURITY.md" },
  { label: "License", icon: ScrollText, href: "https://github.com/aurelis-app/aurelis/blob/main/LICENSE" },
];

export default function AboutPage() {
  const [version, setVersion] = useState<string>("1.0.0");

  useEffect(() => {
    if (isTauri()) {
      tauriInvoke<{ name: string; version: string }>("get_app_info")
        .then((info) => setVersion(info.version))
        .catch(() => setVersion("1.0.0"));
    }
  }, []);

  return (
    <PageContainer>
      <div className="flex flex-col items-center gap-5 py-12 text-center">
        <div className="relative">
          <Logo className="h-20 w-20 text-accent animate-fade-in" />
        </div>
        <div>
          <h1 className="text-3xl font-semibold tracking-[0.35em]">AURELIS</h1>
          <p className="mt-2 text-sm text-muted-foreground">Downloads, refined.</p>
          <p className="mt-1 text-xs font-mono text-muted-foreground/70">Version {version}</p>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {LINKS.map((link) => (
            <Button
              key={link.label}
              variant="outline"
              size="sm"
              className="gap-2 text-xs"
              onClick={() => window.open(link.href, "_blank", "noreferrer")}
            >
              <link.icon className="h-3.5 w-3.5" />
              {link.label}
            </Button>
          ))}
        </div>

        <div className="mt-8 max-w-lg rounded-xl border border-border bg-surface-raised/50 p-6 text-left text-xs text-muted-foreground leading-relaxed space-y-3">
          <p>
            <strong className="text-foreground">Local-first & Private:</strong> AURELIS is built to give you total control over your download workflows without cloud dependencies, user accounts, or telemetry.
          </p>
          <p>
            <strong className="text-foreground">Rust-Powered:</strong> Built on Tauri 2 with high-performance concurrent streaming, streaming disk writes, atomic file finalization, and SQLite persistence.
          </p>
          <p className="text-[11px] text-muted-foreground/60 pt-2 border-t border-border">
            Released under the MIT License. © 2026 The AURELIS Contributors.
          </p>
        </div>
      </div>
    </PageContainer>
  );
}
