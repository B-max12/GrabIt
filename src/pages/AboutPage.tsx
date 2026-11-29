import { useEffect, useState } from "react";
import { BookOpen, ExternalLink, Flag, Github, ScrollText, Shield } from "lucide-react";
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
  const [version, setVersion] = useState<string>("2.7.0");
  const [modalContent, setModalContent] = useState<{ title: string; text: string; link: string } | null>(null);

  useEffect(() => {
    if (isTauri()) {
      tauriInvoke<{ name: string; version: string }>("get_app_info")
        .then((info) => setVersion(info.version))
        .catch(() => setVersion("2.7.0"));
    }
  }, []);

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

        <div className="mt-4 flex flex-wrap justify-center gap-2">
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
