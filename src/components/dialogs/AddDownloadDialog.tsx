import { useEffect, useState } from "react";
import { BookOpen, FolderOpen, Layers, ListVideo, Loader2, Radar, Scissors, SearchX, ShieldAlert, Shield, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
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
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import { analyzeUrl, deepSniffUrl, type AnalyzedFormat, type AnalyzedResource } from "@/services/resolverService";
import { checkPlaylistUrl } from "@/services/playlistService";
import { checkDuplicate, type DuplicateCheckResult } from "@/services/downloadService";
import { DuplicateWarningDialog } from "@/components/dialogs/DuplicateWarningDialog";
import { pickFolder } from "@/services/systemService";
import { isTauri, tauriCommandError } from "@/services/tauri";
import { extractUrlFromInput, httpUrlSchema, isScribdUrl } from "@/utils/validators";
import { formatBytes } from "@/utils/formatBytes";
import { formatDuration } from "@/utils/formatDuration";
import { cn } from "@/lib/utils";

type Phase = "idle" | "analyzing" | "sniffing" | "found" | "notfound" | "protected" | "unsupported";

export function AddDownloadDialog() {
  const open = useUiStore((s) => s.addDialogOpen);
  const setOpen = useUiStore((s) => s.setAddDialogOpen);
  const addDialogUrl = useUiStore((s) => s.addDialogUrl);
  const addDialogAutoAnalyze = useUiStore((s) => s.addDialogAutoAnalyze);
  const setTorrentDialogOpen = useUiStore((s) => s.setTorrentDialogOpen);
  const start = useDownloadStore((s) => s.start);
  const queue = useDownloadStore((s) => s.queue);
  const defaultPath = useSettingsStore((s) => s.defaultPath);

  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [resource, setResource] = useState<AnalyzedResource | null>(null);
  const [selectedFormatId, setSelectedFormatId] = useState("");
  const [customFilename, setCustomFilename] = useState("");
  const [destinationDir, setDestinationDir] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isPlaylist, setIsPlaylist] = useState(false);
  const [scribdFormat, setScribdFormat] = useState<"pdf" | "docx" | "txt">("pdf");
  const [checksumExpected, setChecksumExpected] = useState("");
  const [checksumAlgo, setChecksumAlgo] = useState("sha256");
  const [showHashSection, setShowHashSection] = useState(false);
  const [showClipSection, setShowClipSection] = useState(false);
  const [clipStart, setClipStart] = useState("");
  const [clipEnd, setClipEnd] = useState("");
  const [duplicateInfo, setDuplicateInfo] = useState<DuplicateCheckResult | null>(null);
  const [duplicateWarningOpen, setDuplicateWarningOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    mode: "now" | "queue";
    source: any;
    destinationDir?: string;
    filename: string;
    checksum?: { algorithm: string; expected: string };
  } | null>(null);

  const isScribd = isScribdUrl(url);

  const handleScribdFormatChange = (newFmt: "pdf" | "docx" | "txt") => {
    setScribdFormat(newFmt);
    if (resource) {
      const targetId = `scribd-${newFmt}`;
      const matched = resource.formats.find((f) => f.id === targetId);
      if (matched) {
        setSelectedFormatId(matched.id);
      }
      if (customFilename) {
        const dotIndex = customFilename.lastIndexOf(".");
        const base = dotIndex > 0 ? customFilename.substring(0, dotIndex) : customFilename;
        setCustomFilename(`${base}.${newFmt}`);
      }
    }
  };

  useEffect(() => {
    const trimmed = url.trim().toLowerCase();
    if (!trimmed) {
      setIsPlaylist(false);
      return;
    }

    if (
      trimmed.includes("list=") ||
      trimmed.includes("/playlist") ||
      trimmed.includes("/sets/") ||
      trimmed.includes("/album/") ||
      /youtube\.com\/(@|channel\/|c\/|user\/)/i.test(trimmed) ||
      (/tiktok\.com\/@/i.test(trimmed) && !trimmed.includes("/video/"))
    ) {
      setIsPlaylist(true);
      if (isTauri()) {
        checkPlaylistUrl(url)
          .then((detected) => setIsPlaylist(detected))
          .catch(() => {});
      }
    } else {
      setIsPlaylist(false);
    }
  }, [url]);

  useEffect(() => {
    if (open) {
      const initialUrl = addDialogUrl || "";
      setUrl(initialUrl);
      setError(null);
      setErrorDetails(null);
      setResource(null);
      setSelectedFormatId("");
      setCustomFilename("");
      setDestinationDir(null);
      setBusy(false);
      setScribdFormat("pdf");
      setClipStart("");
      setClipEnd("");
      setShowClipSection(false);

      if (initialUrl && addDialogAutoAnalyze) {
        setPhase("analyzing");
        void analyze(initialUrl);
      } else {
        setPhase("idle");
      }
    }
  }, [open]);

  const analyze = async (overrideUrl?: string) => {
    const inputRaw = overrideUrl ?? url;
    const rawUrl = extractUrlFromInput(inputRaw);
    if (rawUrl !== inputRaw.trim() && !overrideUrl) {
      setUrl(rawUrl);
    }
    const trimmed = rawUrl.trim();
    if (trimmed.toLowerCase().startsWith("magnet:?")) {
      setOpen(false);
      setTorrentDialogOpen(true, trimmed);
      return;
    }

    const result = httpUrlSchema.safeParse(rawUrl);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter a valid URL.");
      return;
    }
    setError(null);
    setErrorDetails(null);
    setPhase("analyzing");

    try {
      if (!isTauri()) {
        // Fallback for browser preview
        await new Promise((r) => setTimeout(r, 600));
        let filename = rawUrl.split("/").pop()?.split("?")[0] || "download.bin";
        let mockFormats: AnalyzedFormat[] = [
          {
            id: "original",
            group: "other",
            label: "Original",
            container: "File",
            sizeBytes: 15_400_000,
            sizeIsEstimate: false,
            tag: "Direct",
            durationSeconds: null,
            source: { kind: "direct", url: rawUrl },
          },
        ];

        if (isScribdUrl(rawUrl)) {
          const base = filename.replace(/\.[^/.]+$/, "") || "scribd-document";
          filename = `${base}.${scribdFormat}`;
          mockFormats = [
            {
              id: "scribd-pdf",
              group: "document",
              label: "PDF Document (.pdf)",
              container: "PDF",
              sizeBytes: null,
              sizeIsEstimate: false,
              tag: "Recommended",
              durationSeconds: null,
              source: { kind: "scribd", url: rawUrl, docId: "demo", format: "pdf" },
            },
            {
              id: "scribd-docx",
              group: "document",
              label: "Word Document (.docx)",
              container: "DOCX",
              sizeBytes: null,
              sizeIsEstimate: false,
              tag: "Editable",
              durationSeconds: null,
              source: { kind: "scribd", url: rawUrl, docId: "demo", format: "docx" },
            },
            {
              id: "scribd-txt",
              group: "document",
              label: "Plain Text (.txt)",
              container: "TXT",
              sizeBytes: null,
              sizeIsEstimate: false,
              tag: "Text Only",
              durationSeconds: null,
              source: { kind: "scribd", url: rawUrl, docId: "demo", format: "txt" },
            },
          ];
        }

        const mockRes: AnalyzedResource = {
          title: filename,
          filename,
          mimeType: isScribdUrl(rawUrl) ? "application/pdf" : "application/octet-stream",
          finalUrl: rawUrl,
          durationSeconds: null,
          formats: mockFormats,
        };
        setResource(mockRes);
        const targetFormatId = isScribdUrl(rawUrl) ? `scribd-${scribdFormat}` : "original";
        setSelectedFormatId(targetFormatId);
        setCustomFilename(filename);
        setPhase("found");
        return;
      }

      const res = await analyzeUrl(rawUrl);
      setResource(res);
      if (isScribdUrl(rawUrl)) {
        const targetId = `scribd-${scribdFormat}`;
        const matched = res.formats.find((f) => f.id === targetId) ?? res.formats[0];
        setSelectedFormatId(matched?.id ?? "");
        const dotIndex = res.filename.lastIndexOf(".");
        const base = dotIndex > 0 ? res.filename.substring(0, dotIndex) : res.filename;
        setCustomFilename(`${base}.${scribdFormat}`);
      } else {
        const recommended = res.formats.find((f) => f.tag === "Recommended") ?? res.formats[0];
        setSelectedFormatId(recommended?.id ?? "");
        setCustomFilename(res.filename);
      }
      setPhase("found");
    } catch (err) {
      const cmdErr = tauriCommandError(err);
      setErrorDetails(cmdErr.message);
      if (cmdErr.code === "RESOURCE_PROTECTED") {
        setPhase("protected");
      } else if (cmdErr.code === "UNSUPPORTED_RESOURCE") {
        setPhase("unsupported");
      } else if (cmdErr.code === "RESOURCE_NOT_FOUND" || cmdErr.code === "NO_FORMATS") {
        setPhase("notfound");
      } else if (
        cmdErr.code === "ERR_YTDLP_NOT_FOUND" ||
        cmdErr.message?.toLowerCase().includes("yt-dlp") ||
        cmdErr.message?.toLowerCase().includes("ffmpeg")
      ) {
        setPhase("idle");
        setError(cmdErr.message);
        useUiStore.getState().setToolchainDialogOpen(true, "media_request");
      } else {
        setPhase("idle");
        setError(cmdErr.message);
      }
    }
  };

  const handleDeepSniff = async () => {
    const rawUrl = extractUrlFromInput(url);
    if (!rawUrl || !httpUrlSchema.safeParse(rawUrl).success) {
      setError("Enter a valid http(s):// video webpage URL first.");
      return;
    }
    setError(null);
    setErrorDetails(null);
    setPhase("sniffing");
    try {
      const res = await deepSniffUrl(rawUrl);
      setResource(res);
      const recommended = res.formats.find((f) => f.tag === "Recommended") ?? res.formats[0];
      setSelectedFormatId(recommended?.id ?? "");
      setCustomFilename(res.filename);
      setPhase("found");
      toast({
        title: `Intercepted ${res.formats.length} live stream${res.formats.length > 1 ? "s" : ""}`,
        description: res.title,
      });
    } catch (err) {
      const cmdErr = tauriCommandError(err);
      setErrorDetails(cmdErr.message);
      setPhase("unsupported");
      toast({
        title: "Headless Deep Sniff found no live stream",
        description: cmdErr.message,
        variant: "error",
      });
    }
  };

  const onFormatSelect = (id: string) => {
    setSelectedFormatId(id);
    if (id.startsWith("scribd-")) {
      const fmt = id.replace("scribd-", "") as "pdf" | "docx" | "txt";
      setScribdFormat(fmt);
      if (customFilename) {
        const dotIndex = customFilename.lastIndexOf(".");
        const base = dotIndex > 0 ? customFilename.substring(0, dotIndex) : customFilename;
        setCustomFilename(`${base}.${fmt}`);
      }
    } else if (resource) {
      const format = resource.formats.find((f) => f.id === id);
      if (format?.container && format.container !== "html" && format.container !== "file") {
        const dotIndex = customFilename.lastIndexOf(".");
        const base = dotIndex > 0 ? customFilename.substring(0, dotIndex) : customFilename;
        setCustomFilename(`${base}.${format.container.toLowerCase()}`);
      }
    }
  };

  const add = async (mode: "now" | "queue") => {
    if (!resource) return;
    const format = resource.formats.find((f) => f.id === selectedFormatId) ?? resource.formats[0];
    if (!format) return;

    let targetFilename = customFilename.trim() || resource.filename;
    if (format.source.kind === "scribd") {
      const ext = format.source.format.toLowerCase();
      const dotIndex = targetFilename.lastIndexOf(".");
      const base = dotIndex > 0 ? targetFilename.substring(0, dotIndex) : targetFilename;
      targetFilename = `${base}.${ext}`;
    } else if (format.container && format.container !== "html" && format.container !== "file") {
      const dotIndex = targetFilename.lastIndexOf(".");
      const base = dotIndex > 0 ? targetFilename.substring(0, dotIndex) : targetFilename;
      targetFilename = `${base}.${format.container}`;
    }

    setBusy(true);
    const checksumParam = checksumExpected.trim()
      ? { algorithm: checksumAlgo, expected: checksumExpected.trim() }
      : undefined;

    const effectiveSource =
      format.source.kind === "mediaExtractor" && (clipStart.trim() || clipEnd.trim())
        ? {
            ...format.source,
            clipStart: clipStart.trim() || null,
            clipEnd: clipEnd.trim() || null,
          }
        : format.source;

    // Duplicate detection check
    if (isTauri()) {
      try {
        const dup = await checkDuplicate(
          url,
          targetFilename,
          destinationDir ?? defaultPath
        );
        if (dup.isDuplicate) {
          setDuplicateInfo(dup);
          setPendingAction({
            mode,
            source: effectiveSource,
            destinationDir: destinationDir ?? defaultPath,
            filename: targetFilename,
            checksum: checksumParam,
          });
          setDuplicateWarningOpen(true);
          setBusy(false);
          return;
        }
      } catch {
        // Fallback to proceed if duplicate check errored
      }
    }

    try {
      if (mode === "now") {
        await start({
          source: effectiveSource,
          destinationDir: destinationDir ?? defaultPath,
          filename: targetFilename,
          checksum: checksumParam,
        });
        toast({ title: "Download started", description: targetFilename });
      } else {
        await queue({
          source: effectiveSource,
          destinationDir: destinationDir ?? defaultPath,
          filename: targetFilename,
        });
        toast({ title: "Added to queue", description: targetFilename });
      }
      setOpen(false);
    } catch (err) {
      toast({
        title: "Could not add download",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const directDownload = async (mode: "now" | "queue") => {
    const valid = httpUrlSchema.safeParse(url);
    if (!valid.success) return;

    let inferredName = "download.bin";
    try {
      const parsed = new URL(url);
      const seg = parsed.pathname.split("/").filter(Boolean).pop();
      if (seg && seg.length > 0) {
        inferredName = decodeURIComponent(seg);
      }
    } catch {
      inferredName = "download.bin";
    }

    setBusy(true);
    const checksumParam = checksumExpected.trim()
      ? { algorithm: checksumAlgo, expected: checksumExpected.trim() }
      : undefined;

    if (isTauri()) {
      try {
        const dup = await checkDuplicate(
          url,
          inferredName,
          destinationDir ?? defaultPath
        );
        if (dup.isDuplicate) {
          setDuplicateInfo(dup);
          setPendingAction({
            mode,
            source: { kind: "direct", url },
            destinationDir: destinationDir ?? defaultPath,
            filename: inferredName,
            checksum: checksumParam,
          });
          setDuplicateWarningOpen(true);
          setBusy(false);
          return;
        }
      } catch {
        // Fallback to proceed
      }
    }

    try {
      if (mode === "now") {
        await start({
          source: { kind: "direct", url },
          destinationDir: destinationDir ?? defaultPath,
          filename: inferredName,
          checksum: checksumParam,
        });
        toast({ title: "Direct download started", description: inferredName });
      } else {
        await queue({
          source: { kind: "direct", url },
          destinationDir: destinationDir ?? defaultPath,
          filename: inferredName,
        });
        toast({ title: "Added to queue as direct download", description: inferredName });
      }
      setOpen(false);
    } catch (err) {
      toast({
        title: "Could not start direct download",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateRename = async (newFilename: string) => {
    if (!pendingAction) return;
    setDuplicateWarningOpen(false);
    setBusy(true);
    try {
      if (pendingAction.mode === "now") {
        await start({
          source: pendingAction.source,
          destinationDir: pendingAction.destinationDir,
          filename: newFilename,
          checksum: pendingAction.checksum,
        });
        toast({ title: "Download started", description: newFilename });
      } else {
        await queue({
          source: pendingAction.source,
          destinationDir: pendingAction.destinationDir,
          filename: newFilename,
        });
        toast({ title: "Added to queue", description: newFilename });
      }
      setPendingAction(null);
      setOpen(false);
    } catch (err) {
      toast({
        title: "Could not start download",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateOverwrite = async () => {
    if (!pendingAction) return;
    setDuplicateWarningOpen(false);
    setBusy(true);
    try {
      if (pendingAction.mode === "now") {
        await start({
          source: pendingAction.source,
          destinationDir: pendingAction.destinationDir,
          filename: pendingAction.filename,
          checksum: pendingAction.checksum,
        });
        toast({ title: "Download started (overwrite)", description: pendingAction.filename });
      } else {
        await queue({
          source: pendingAction.source,
          destinationDir: pendingAction.destinationDir,
          filename: pendingAction.filename,
        });
        toast({ title: "Added to queue (overwrite)", description: pendingAction.filename });
      }
      setPendingAction(null);
      setOpen(false);
    } catch (err) {
      toast({
        title: "Could not start download",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const batchUrls = Array.from(
    new Set(
      (url.match(/https?:\/\/[^\s"'<>)\]}]+/gi) ?? []).map((u) => u.replace(/&amp;/g, "&"))
    )
  );
  const isMultiUrl = batchUrls.length >= 2;

  const handleQueueBatchUrls = async () => {
    if (batchUrls.length < 2) return;
    setBusy(true);
    let queuedCount = 0;
    try {
      for (const itemUrl of batchUrls) {
        let inferredName = "download";
        try {
          const seg = new URL(itemUrl).pathname.split("/").filter(Boolean).pop();
          if (seg) inferredName = decodeURIComponent(seg);
        } catch {
          /* ignore */
        }
        const isMediaSite =
          /youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|twitter\.com|x\.com|reddit\.com|twitch\.tv|soundcloud\.com|facebook\.com|dailymotion\.com/i.test(
            itemUrl
          );
        await queue({
          source: isMediaSite
            ? {
                kind: "mediaExtractor",
                url: itemUrl,
                formatSpec: "bv*+ba/b",
                convertToAudio: false,
              }
            : { kind: "direct", url: itemUrl },
          destinationDir: destinationDir ?? defaultPath,
          filename: isMediaSite ? `${inferredName}.mp4` : inferredName,
        });
        queuedCount++;
      }
      toast({
        title: `Queued ${queuedCount} downloads`,
        description: "All pasted URLs have been added to your download queue.",
      });
      setOpen(false);
    } catch (err) {
      toast({
        title: "Batch queue failed",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl w-full min-w-0 max-h-[88vh] flex flex-col p-0 overflow-hidden">
        {/* Pinned Top: Header + URL input */}
        <div className="p-6 pb-4 border-b border-border/50 shrink-0 space-y-3">
          <DialogHeader>
            <DialogTitle>Add Download</DialogTitle>
            <DialogDescription>
              Enter a URL to analyze downloadable formats, streams, or direct files.
            </DialogDescription>
          </DialogHeader>

          <div className="flex gap-2 min-w-0 pt-1">
            <Input
              className="min-w-0 flex-1"
              placeholder="https://example.com/file.zip or stream manifest"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void analyze();
              }}
              disabled={phase === "analyzing" || busy}
            />
            <Button
              className="shrink-0"
              onClick={() => void analyze()}
              disabled={phase === "analyzing" || phase === "sniffing" || !url.trim() || busy}
            >
              {phase === "analyzing" ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analyzing…
                </>
              ) : (
                "Analyze"
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              title="Deep Sniff JS Page (Headless Browser)"
              aria-label="Deep Sniff JS Page (Headless Browser)"
              onClick={() => void handleDeepSniff()}
              disabled={phase === "analyzing" || phase === "sniffing" || !url.trim() || busy}
            >
              <Radar className="h-4 w-4 text-accent" />
            </Button>
          </div>

          {isMultiUrl && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-accent/30 bg-accent/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-md bg-accent/20 text-accent shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">
                    {batchUrls.length} URLs Detected
                  </p>
                  <p className="text-[11px] text-text-muted truncate">
                    Queue all pasted links at once for batch downloading.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-7 text-xs shrink-0"
                disabled={busy}
                onClick={() => void handleQueueBatchUrls()}
              >
                {busy ? "Queueing…" : `Queue All (${batchUrls.length})`}
              </Button>
            </div>
          )}

          {isPlaylist && !isMultiUrl && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-accent/30 bg-accent/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-md bg-accent/20 text-accent shrink-0">
                  <ListVideo className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">Playlist or Album Detected</p>
                  <p className="text-[11px] text-text-muted truncate">
                    This link has multiple tracks. You can batch download the whole playlist.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-7 text-xs shrink-0"
                onClick={() => {
                  setOpen(false);
                  useUiStore.getState().setPlaylistDialogOpen(true, url);
                }}
              >
                Open Batch Downloader
              </Button>
            </div>
          )}

          {url.trim().toLowerCase().startsWith("magnet:?") && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-primary/30 bg-primary/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-md bg-primary/20 text-primary shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">BitTorrent Magnet Link Detected</p>
                  <p className="text-[11px] text-text-muted truncate">
                    Swarm download with multi-file selection, piece verification, and peer tracking.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-7 text-xs shrink-0"
                onClick={() => {
                  setOpen(false);
                  setTorrentDialogOpen(true, url.trim());
                }}
              >
                Inspect Swarm
              </Button>
            </div>
          )}

          {isScribd && (
            <div className="flex flex-col gap-2.5 p-3.5 rounded-lg border border-accent/40 bg-accent/5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-md bg-accent/20 text-accent shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-text-primary">Scribd Document Detected</p>
                    <p className="text-[11px] text-text-muted truncate">
                      Choose save format, then click Analyze &amp; Download.
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-accent shrink-0 uppercase tracking-wider px-2 py-0.5 rounded bg-accent/15">
                  Select Format
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-0.5">
                {[
                  {
                    id: "pdf" as const,
                    name: "PDF Document",
                    ext: ".pdf",
                    badge: "Recommended",
                    desc: "Formatted pages",
                  },
                  {
                    id: "docx" as const,
                    name: "Word Document",
                    ext: ".docx",
                    badge: "Editable",
                    desc: "OpenXML .docx",
                  },
                  {
                    id: "txt" as const,
                    name: "Plain Text",
                    ext: ".txt",
                    badge: "Text Only",
                    desc: "Plain transcript",
                  },
                ].map((item) => {
                  const isSelected = scribdFormat === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleScribdFormatChange(item.id)}
                      className={cn(
                        "flex flex-col items-start p-2.5 rounded-md border text-left transition-all cursor-pointer",
                        isSelected
                          ? "border-primary bg-primary/15 ring-1 ring-primary shadow-sm"
                          : "border-border/60 bg-surface/50 hover:bg-muted/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={cn(
                            "text-xs font-bold font-mono uppercase",
                            isSelected ? "text-primary" : "text-foreground"
                          )}
                        >
                          {item.ext}
                        </span>
                        <span
                          className={cn(
                            "text-[9px] px-1 py-0.5 rounded font-semibold uppercase tracking-wider",
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          {isSelected ? "✓ Active" : item.badge}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-text-primary mt-1">{item.name}</span>
                      <span className="text-[10px] text-muted-foreground">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs space-y-2">
              <p className="text-destructive font-medium break-words">{error}</p>
              {url.trim() && (
                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <span className="text-muted-foreground text-[11px]">Bypass extractor?</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={() => void directDownload("now")}
                  >
                    Download Direct URL Now
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={() => void directDownload("queue")}
                  >
                    Add to Queue
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Center Body: Phases & formats list */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 min-h-0">
          {phase === "analyzing" && (
            <div className="flex flex-col items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2 className="mb-2 h-6 w-6 animate-spin text-accent" />
              Analyzing resource metadata and stream qualities…
            </div>
          )}

          {phase === "sniffing" && (
            <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground space-y-2">
              <div className="relative flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-accent" />
                <Radar className="absolute h-4 w-4 text-accent" />
              </div>
              <p className="font-medium text-foreground">Headless Browser Deep Sniffing…</p>
              <p className="text-xs max-w-sm">
                Rendering JavaScript &amp; embedded iframes in the background to capture live HLS (.m3u8), DASH (.mpd), and direct video streams (up to 12s).
              </p>
            </div>
          )}

          {phase === "protected" && (
            <div className="rounded-lg border border-warning/40 bg-warning/5 p-4 text-sm">
              <div className="flex items-center gap-2 font-medium text-warning">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                Protected content
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Protected content (DRM / encrypted stream) cannot be downloaded by Grabit.
              </p>
            </div>
          )}

          {phase === "unsupported" && (
            <div className="rounded-lg border border-warning/40 bg-warning/5 p-4 text-sm space-y-3">
              <div className="flex items-center gap-2 font-medium text-warning">
                <SearchX className="h-5 w-5 shrink-0" />
                Unsupported resource
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {errorDetails || "Live streams without a fixed end or unsupported stream protocols cannot be downloaded."}
              </p>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                {url.trim() && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    className="h-7 text-xs gap-1.5"
                    disabled={busy}
                    onClick={() => void handleDeepSniff()}
                  >
                    <Radar className="h-3.5 w-3.5" />
                    Deep Sniff (Headless Browser)
                  </Button>
                )}
                {url.trim() && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => window.open(url.trim(), "_blank", "noreferrer")}
                  >
                    Open in Browser
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={busy}
                  onClick={() => void directDownload("now")}
                >
                  Download as Direct File
                </Button>
              </div>
            </div>
          )}

          {phase === "notfound" && (
            <div className="rounded-lg border border-border bg-muted/20 p-4 text-sm space-y-3">
              <div className="flex items-center gap-2 font-medium text-muted-foreground">
                <SearchX className="h-5 w-5 shrink-0" />
                Resource not found
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {errorDetails || "The server returned 404 or no downloadable resources could be identified at this address."}
              </p>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                {url.trim() && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    className="h-7 text-xs gap-1.5"
                    disabled={busy}
                    onClick={() => void handleDeepSniff()}
                  >
                    <Radar className="h-3.5 w-3.5" />
                    Deep Sniff (Headless Browser)
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={busy}
                  onClick={() => void directDownload("now")}
                >
                  Download URL Directly
                </Button>
              </div>
            </div>
          )}

          {phase === "found" && resource && (
            <div className="space-y-4 min-w-0">
              <div className="rounded-lg border border-border bg-muted/20 p-3 min-w-0 w-full overflow-hidden space-y-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Resource
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground block max-w-full" title={resource.title}>
                    {resource.title}
                  </p>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                    Filename & Container
                  </label>
                  <Input
                    value={customFilename}
                    onChange={(e) => setCustomFilename(e.target.value)}
                    className="h-8 text-xs font-mono"
                    placeholder="filename.ext"
                  />
                </div>
              </div>

              <div className="space-y-2 min-w-0 w-full">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Available Formats & Qualities
                </p>
                <RadioGroup
                  value={selectedFormatId}
                  onValueChange={onFormatSelect}
                  className="max-h-64 space-y-2 overflow-y-auto pr-1 min-w-0 w-full"
                >
                  {resource.formats.map((f: AnalyzedFormat) => {
                    const isSelected = f.id === selectedFormatId;
                    return (
                      <div
                        key={f.id}
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onClick={() => onFormatSelect(f.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onFormatSelect(f.id);
                          }
                        }}
                        className={cn(
                          "card flex cursor-pointer items-center justify-between p-3 transition-colors min-w-0 w-full overflow-hidden",
                          isSelected ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted/40"
                        )}
                      >
                        <div className="min-w-0 flex-1 pr-3 overflow-hidden">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate text-sm font-medium block max-w-full" title={f.label}>
                              {f.label}
                            </span>
                            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                              {f.container}
                            </span>
                            {f.tag && (
                              <span className="shrink-0 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                {f.tag}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-muted-foreground mt-0.5">
                            {f.sizeBytes != null ? (
                              <>
                                {f.sizeIsEstimate && "≈ "}
                                {formatBytes(f.sizeBytes)}
                              </>
                            ) : (
                              "Size unknown"
                            )}
                            {f.durationSeconds != null && ` · ${formatDuration(f.durationSeconds)}`}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 text-xs font-semibold",
                            isSelected ? "text-primary" : "text-muted-foreground/40"
                          )}
                        >
                          {isSelected ? "✓ Selected" : "Select"}
                        </span>
                      </div>
                    );
                  })}
                </RadioGroup>
              </div>

              {/* Video / Audio Clip Trimming Section (for yt-dlp streams) */}
              {resource.formats.some((f) => f.source.kind === "mediaExtractor") && (
                <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2 min-w-0 w-full">
                  <button
                    type="button"
                    onClick={() => setShowClipSection(!showClipSection)}
                    className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Scissors className="h-3.5 w-3.5 text-primary" />
                      <span>Trim Video / Audio Clip (Optional)</span>
                    </span>
                    {showClipSection ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {showClipSection && (
                    <div className="pt-2 grid grid-cols-2 gap-2 animate-fade-in">
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">
                          Start Time
                        </label>
                        <Input
                          placeholder="00:00 or 01:30"
                          value={clipStart}
                          onChange={(e) => setClipStart(e.target.value)}
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">
                          End Time
                        </label>
                        <Input
                          placeholder="02:15 (or leave blank)"
                          value={clipEnd}
                          onChange={(e) => setClipEnd(e.target.value)}
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Checksum Hash Verification Section */}
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2 min-w-0 w-full">
                <button
                  type="button"
                  onClick={() => setShowHashSection(!showHashSection)}
                  className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-primary" />
                    <span>Cryptographic Hash Verification (Optional)</span>
                  </span>
                  {showHashSection ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {showHashSection && (
                  <div className="pt-2 flex flex-col sm:flex-row gap-2 items-center animate-fade-in w-full">
                    <select
                      value={checksumAlgo}
                      onChange={(e) => setChecksumAlgo(e.target.value)}
                      className="h-8 rounded-md border border-input bg-surface px-2 text-xs uppercase shrink-0"
                    >
                      <option value="sha256">SHA-256</option>
                      <option value="sha512">SHA-512</option>
                      <option value="sha1">SHA-1</option>
                      <option value="md5">MD5</option>
                    </select>
                    <Input
                      placeholder="Paste expected checksum (e.g. 649f4857...)"
                      value={checksumExpected}
                      onChange={(e) => setChecksumExpected(e.target.value.trim())}
                      className="h-8 text-xs font-mono flex-1 w-full"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-3 min-w-0 w-full overflow-hidden">
                <div className="flex min-w-0 items-center gap-2 text-sm flex-1 pr-2 overflow-hidden">
                  <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate text-muted-foreground block max-w-full" title={destinationDir ?? defaultPath}>
                    {destinationDir ?? defaultPath}
                  </span>
                </div>
                <Button
                  className="shrink-0"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void pickFolder().then((folder) => {
                      if (folder) setDestinationDir(folder);
                    });
                  }}
                >
                  Change
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Pinned Bottom: Download Now & Add to Queue action buttons */}
        {phase === "found" && resource && (
          <DialogFooter className="p-4 px-6 border-t border-border bg-surface-raised shrink-0 flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void add("queue")}
            >
              Add to Queue
            </Button>
            <Button
              disabled={busy}
              onClick={() => void add("now")}
            >
              {busy ? "Starting…" : "Download Now"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>

    <DuplicateWarningDialog
      open={duplicateWarningOpen}
      duplicateInfo={duplicateInfo}
      currentFilename={pendingAction?.filename || customFilename || "download"}
      onConfirmRename={handleDuplicateRename}
      onConfirmOverwrite={handleDuplicateOverwrite}
      onCancel={() => {
        setDuplicateWarningOpen(false);
        setPendingAction(null);
      }}
    />
    </>
  );
}
