import { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Flag,
  Github,
  Loader2,
  RefreshCw,
  ScrollText,
  Shield,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { PageContainer } from "@/components/common/PageContainer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isTauri, tauriInvoke } from "@/services/tauri";
import { startDownload } from "@/services/downloadService";
import { formatBytes } from "@/utils/formatBytes";

interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  releaseNotes: string;
  assetName?: string | null;
  assetUrl?: string | null;
  assetSize?: number | null;
  publishedAt?: string | null;
}

const REPO_URL = "https://github.com/B-max12/GrabIt";
const DOCS_URL = "https://aurlabs.online/";

const PRIVACY_TEXT = `Grabit Privacy Policy

• Local-First: All downloads, settings, and statistics are stored locally on your device in SQLite. No metadata is transmitted to external servers.
• Zero Telemetry: Grabit has no tracking code, telemetry, or analytics collectors.
• No Account Required: You never need to sign up, sign in, or provide an email address.
• Local Browser Messaging: The optional browser extension communicates strictly via local OS standard I/O (native messaging) with the desktop process.
• Third-Party Direct: When fetching media, your computer connects directly to the media host (e.g. YouTube, Vimeo) or uses your configured proxy.

Released under the MIT License.`;

const LICENSE_TEXT = `MIT License

Copyright (c) 2026 B-max12 and Grabit Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.`;

export default function AboutPage() {
  const [version, setVersion] = useState<string>("2.8.0");
  const [modalContent, setModalContent] = useState<{ title: string; text: string; link: string } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateQueued, setUpdateQueued] = useState(false);

  useEffect(() => {
    if (isTauri()) {
      tauriInvoke<{ name: string; version: string }>("get_app_info")
        .then((info) => setVersion(info.version))
        .catch(() => setVersion("2.8.0"));
    }
  }, []);

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    setUpdateQueued(false);
    try {
      const res = await tauriInvoke<UpdateCheckResult>("check_for_updates");
      setUpdateInfo(res);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!updateInfo?.assetUrl) {
      if (updateInfo?.releaseUrl) openLink(updateInfo.releaseUrl);
      return;
    }
    setDownloadingUpdate(true);
    try {
      await startDownload({
        url: updateInfo.assetUrl,
        filename: updateInfo.assetName || `Grabit-${updateInfo.latestVersion}`,
      });
      setUpdateQueued(true);
    } catch {
      openLink(updateInfo.releaseUrl);
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const openLink = (href: string) => {
    window.open(href, "_blank", "noreferrer");
  };

  return (
    <PageContainer>
      <div className="flex flex-col items-center gap-5 py-12 text-center">
        <div className="relative">
          <Logo className="h-20 w-20 text-accent animate-fade-in" />
        </div>
        <div>
          <h1 className="text-3xl font-semibold tracking-[0.35em]">GRABIT</h1>
          <p className="mt-2 text-sm text-muted-foreground">Downloads, refined.</p>
          <p className="mt-1 text-xs font-mono text-muted-foreground/70">Version {version}</p>
        </div>

        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button
            variant="default"
            size="sm"
            className="gap-2 text-xs"
            disabled={checkingUpdate}
            onClick={handleCheckUpdates}
          >
            {checkingUpdate ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {checkingUpdate ? "Checking..." : "Check for Updates"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-xs"
            onClick={() => openLink(REPO_URL)}
          >
            <Github className="h-3.5 w-3.5" />
            GitHub
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-xs"
            onClick={() => openLink(DOCS_URL)}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Documentation
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-xs"
            onClick={() => openLink(`${REPO_URL}/issues`)}
          >
            <Flag className="h-3.5 w-3.5" />
            Report Issue
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-xs"
            onClick={() =>
              setModalContent({
                title: "Privacy Policy",
                text: PRIVACY_TEXT,
                link: `${REPO_URL}/blob/main/PRIVACY.md`,
              })
            }
          >
            <Shield className="h-3.5 w-3.5" />
            Privacy
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-xs"
            onClick={() =>
              setModalContent({
                title: "MIT License",
                text: LICENSE_TEXT,
                link: `${REPO_URL}/blob/main/LICENSE`,
              })
            }
          >
            <ScrollText className="h-3.5 w-3.5" />
            License
          </Button>
        </div>

        {updateError && (
          <div className="mt-2 max-w-lg w-full rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-left text-xs text-destructive">
            Could not check for updates: {updateError}
          </div>
        )}

        {updateInfo && (
          <div className="mt-2 max-w-lg w-full rounded-xl border border-border bg-surface-raised/70 p-4 text-left text-xs space-y-2.5">
            {updateInfo.updateAvailable ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <Sparkles className="h-4 w-4 text-accent" />
                    <span>Grabit v{updateInfo.latestVersion} is available!</span>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Current: v{updateInfo.currentVersion}
                  </span>
                </div>
                {updateInfo.assetName && (
                  <p className="text-[11px] text-muted-foreground">
                    Package: <span className="font-mono text-foreground">{updateInfo.assetName}</span>
                    {updateInfo.assetSize ? ` (${formatBytes(updateInfo.assetSize)})` : ""}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    className="gap-1.5 text-xs"
                    disabled={downloadingUpdate || updateQueued}
                    onClick={handleDownloadUpdate}
                  >
                    {downloadingUpdate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {updateQueued
                      ? "Downloading in Grabit..."
                      : downloadingUpdate
                      ? "Starting..."
                      : "Download Update"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-xs"
                    onClick={() => openLink(updateInfo.releaseUrl)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View Release Notes
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-emerald-400 font-medium">
                <CheckCircle2 className="h-4 w-4" />
                <span>You are running the latest version (v{updateInfo.currentVersion}).</span>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 max-w-lg rounded-xl border border-border bg-surface-raised/50 p-6 text-left text-xs text-muted-foreground leading-relaxed space-y-3">
          <p>
            <strong className="text-foreground">Local-first & Private:</strong> Grabit is built to give you total control over your download workflows without cloud dependencies, user accounts, or telemetry.
          </p>
          <p>
            <strong className="text-foreground">Rust-Powered:</strong> Built on Tauri 2 with high-performance concurrent streaming, turbo multi-chunk acceleration, streaming disk writes, atomic file finalization, and SQLite persistence.
          </p>
          <p className="text-[11px] text-muted-foreground/60 pt-2 border-t border-border">
            Released under the MIT License. © 2026 B-max12 &amp; The Grabit Contributors.
          </p>
        </div>
      </div>

      {modalContent && (
        <Dialog open={true} onOpenChange={() => setModalContent(null)}>
          <DialogContent className="max-w-md w-full">
            <DialogHeader>
              <DialogTitle>{modalContent.title}</DialogTitle>
              <DialogDescription>Grabit Open Source Project</DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border border-border bg-muted/20 p-4 font-mono text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
              {modalContent.text}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => openLink(modalContent.link)}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on GitHub
              </Button>
              <Button size="sm" onClick={() => setModalContent(null)}>
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </PageContainer>
  );
}
