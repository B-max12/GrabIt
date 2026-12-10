import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Copy,
  ExternalLink,
  FolderOpen,
  Gauge,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ConvertMediaDialog } from "@/components/dialogs/ConvertMediaDialog";
import { SpeedLimitDialog } from "./SpeedLimitDialog";
import { useDownloadStore } from "@/stores/downloadStore";
import { useQueueStore } from "@/stores/queueStore";
import { toast } from "@/stores/notificationStore";
import { openDownloadFile, revealDownloadFile } from "@/services/systemService";
import { tauriCommandError } from "@/services/tauri";
import type { Download } from "@/types/download";

export function DownloadActionsMenu({ download }: { download: Download }) {
  const navigate = useNavigate();
  const pause = useDownloadStore((s) => s.pause);
  const resume = useDownloadStore((s) => s.resume);
  const remove = useDownloadStore((s) => s.remove);
  const moveToQueue = useQueueStore((s) => s.moveToQueue);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [speedLimitOpen, setSpeedLimitOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);

  const fullFilePath = download.destinationPath.endsWith(download.filename)
    ? download.destinationPath
    : `${download.destinationPath}/${download.filename}`;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} copied` });
    } catch {
      toast({ title: `Could not copy ${label}`, variant: "error" });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Actions for ${download.filename}`}
            className="text-muted-foreground hover:text-foreground"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {download.status === "downloading" ? (
            <DropdownMenuItem onClick={() => void pause(download.id)}>
              <Pause className="h-4 w-4" /> Pause
            </DropdownMenuItem>
          ) : ["paused", "failed"].includes(download.status) ? (
            <DropdownMenuItem onClick={() => void resume(download.id)}>
              <Play className="h-4 w-4" /> Resume
            </DropdownMenuItem>
          ) : null}
          {download.status === "downloading" || download.status === "paused" ? (
            <DropdownMenuItem onClick={() => setSpeedLimitOpen(true)}>
              <Gauge className="h-4 w-4" /> Speed Limit...
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              void openDownloadFile(download.id).catch((err) =>
                toast({
                  title: "Could not open the file",
                  description: tauriCommandError(err).message,
                  variant: "error",
                })
              )
            }
          >
            <ExternalLink className="h-4 w-4" /> Open File
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              void revealDownloadFile(download.id).catch((err) =>
                toast({
                  title: "Could not open the folder",
                  description: tauriCommandError(err).message,
                  variant: "error",
                })
              )
            }
          >
            <FolderOpen className="h-4 w-4" /> Open Folder
          </DropdownMenuItem>
          {download.status === "completed" && (
            <DropdownMenuItem onClick={() => setConvertOpen(true)}>
              <Wand2 className="h-4 w-4 text-accent" /> Convert / Compress...
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => void copy(download.url, "URL")}>
            <Copy className="h-4 w-4" /> Copy URL
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              void copy(`${download.destinationPath}/${download.filename}`, "Path")
            }
          >
            <Copy className="h-4 w-4" /> Copy Path
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {!["queued", "completed", "verifying", "merging", "analyzing"].includes(
            download.status
          ) && (
            <DropdownMenuItem onClick={() => void moveToQueue(download.id)}>
              <ListPlus className="h-4 w-4" /> Move to Queue
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              void remove(download.id);
              toast({ title: "Removed from history", description: download.filename });
            }}
          >
            <X className="h-4 w-4" /> Remove from History
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-danger focus:bg-danger/10 focus:text-danger"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="h-4 w-4 text-danger" /> Delete File
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete file?"
        description={`“${download.filename}” and its history entry will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete File"
        onConfirm={() => {
          void remove(download.id);
          toast({ title: "File deleted", description: download.filename });
          navigate("/downloads");
        }}
      />

      <SpeedLimitDialog
        open={speedLimitOpen}
        onOpenChange={setSpeedLimitOpen}
        download={download}
      />

      <ConvertMediaDialog
        open={convertOpen}
        onOpenChange={setConvertOpen}
        filePath={fullFilePath}
        filename={download.filename}
      />
    </>
  );
}
