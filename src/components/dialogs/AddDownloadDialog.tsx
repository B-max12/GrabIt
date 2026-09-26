import { useEffect, useState } from "react";
import { Loader2, SearchX, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUiStore } from "@/stores/uiStore";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { filenameFromUrl, mockFormatsFor, titleFromUrl } from "@/services/resolverService";
import { guessCategoryId, httpUrlSchema } from "@/utils/validators";
import { formatBytes } from "@/utils/formatBytes";
import type { ResourceFormat } from "@/types/media";
import { cn } from "@/lib/utils";

type Phase = "idle" | "analyzing" | "found" | "notfound" | "protected";

export function AddDownloadDialog() {
  const open = useUiStore((s) => s.addDialogOpen);
  const setOpen = useUiStore((s) => s.setAddDialogOpen);
  const addMockDownload = useDownloadStore((s) => s.addMockDownload);

  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [formats, setFormats] = useState<ResourceFormat[]>([]);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (open) {
      setUrl("");
      setError(null);
      setPhase("idle");
      setFormats([]);
      setSelected("");
    }
  }, [open]);

  const analyze = () => {
    const result = httpUrlSchema.safeParse(url);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter a valid URL.");
      return;
    }
    setError(null);
    setPhase("analyzing");
    // PHASE 1 MOCK — replaced by the Rust resolver (Phase 7).
    window.setTimeout(() => {
      if (/protected|drm/i.test(url)) setPhase("protected");
      else if (/none|empty/i.test(url)) setPhase("notfound");
      else {
        const f = mockFormatsFor(url);
        setFormats(f);
        setSelected(f.find((x) => x.recommended)?.id ?? f[0].id);
        setPhase("found");
      }
    }, 900);
  };

  const start = (startNow: boolean) => {
    const fmt = formats.find((f) => f.id === selected) ?? formats[0];
    const filename = filenameFromUrl(url);
    addMockDownload({
      url,
      filename,
      totalBytes: fmt?.sizeBytes ?? 0,
      categoryId: guessCategoryId(filename),
      startNow,
    });
    toast({ title: startNow ? "Download started" : "Download added to queue", description: filename });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add Download</DialogTitle>
          <DialogDescription>Paste a link to start or schedule a download.</DialogDescription>
        </DialogHeader>

        {phase === "idle" && (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label htmlFor="url-input" className="text-xs font-medium text-muted-foreground">
                URL
              </label>
              <Input
                id="url-input"
                autoFocus
                placeholder="https://example.com/file.zip"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    analyze();
                  }
                }}
              />
              {error && <p className="text-xs text-danger">{error}</p>}
            </div>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={analyze} disabled={!url.trim()}>
                Analyze
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "analyzing" && (
          <div className="flex flex-col items-center justify-center gap-3 py-10">
            <Loader2 className="h-8 w-8 animate-spin text-accent" />
            <p className="text-sm font-medium">Analyzing resource…</p>
            <p className="text-xs text-muted-foreground">Detecting streams and file size</p>
          </div>
        )}

        {phase === "found" && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border border-border bg-surface-raised p-3">
              <p className="truncate text-sm font-medium">{titleFromUrl(url)}</p>
              <p className="truncate text-xs text-muted-foreground">{url}</p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Select Format / Quality</p>
              <RadioGroup value={selected} onValueChange={setSelected}>
                {formats.map((f) => (
                  <label
                    key={f.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-md border border-border p-2.5 transition-colors hover:bg-muted/50",
                      selected === f.id && "border-accent bg-accent/5"
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <RadioGroupItem value={f.id} id={f.id} />
                      <div>
                        <span className="text-sm font-medium">{f.label}</span>
                        <span className="ml-2 text-xs text-muted-foreground">({f.container})</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {f.recommended && (
                        <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                          Recommended
                        </span>
                      )}
                      <span className="text-xs tabular-nums text-muted-foreground">{formatBytes(f.sizeBytes)}</span>
                    </div>
                  </label>
                ))}
              </RadioGroup>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="secondary" onClick={() => start(false)}>
                Add to Queue
              </Button>
              <Button onClick={() => start(true)}>
                Download Now
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "notfound" && (
          <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <SearchX className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="text-sm font-semibold">Resource Not Found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Could not find downloadable media or file at this address.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setPhase("idle")}>
              Try Another URL
            </Button>
          </div>
        )}

        {phase === "protected" && (
          <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <ShieldAlert className="h-10 w-10 text-warning" />
            <div>
              <p className="text-sm font-semibold">Protected Resource</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Protected content (DRM / paywall) cannot be downloaded by AURELIS.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setPhase("idle")}>
              Back
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
