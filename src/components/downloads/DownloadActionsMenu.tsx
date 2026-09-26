import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Copy,
  ExternalLink,
  FolderOpen,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Trash2,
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
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import type { Download } from "@/types/download";

export function DownloadActionsMenu({ download }: { download: Download }) {
  const navigate = useNavigate();
  const pause = useDownloadStore((s) => s.pause);
  const resume = useDownloadStore((s) => s.resume);
  const remove = useDownloadStore((s) => s.remove);
  const [confirmOpen, setConfirmOpen] = useState(false);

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
            <DropdownMenuItem onClick={() => pause(download.id)}>
              <Pause className="h-4 w-4" /> Pause
            </DropdownMenuItem>
          ) : ["paused", "failed"].includes(download.status) ? (
            <DropdownMenuItem onClick={() => resume(download.id)}>
              <Play className="h-4 w-4" /> Resume
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              toast({
                title: "Opening files requires shell integration",
                description: "Native opener arrives in desktop integration phase.",
              })
            }
          >
            <ExternalLink className="h-4 w-4" /> Open File
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              toast({
                title: "Opening folders requires shell integration",
                description: "Native opener arrives in desktop integration phase.",
              })
            }
          >
            <FolderOpen className="h-4 w-4" /> Open Folder
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => copy(download.url, "URL")}>
            <Copy className="h-4 w-4" /> Copy URL
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              copy(`${download.destinationPath}/${download.filename}`, "Path")
            }
          >
            <Copy className="h-4 w-4" /> Copy Path
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {download.status !== "queued" && (
            <DropdownMenuItem
              onClick={() => {
                resume(download.id);
                toast({ title: "Moved to queue", description: download.filename });
              }}
            >
              <ListPlus className="h-4 w-4" /> Move to Queue
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              remove(download.id);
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
          remove(download.id);
          toast({ title: "File deleted", description: download.filename });
          navigate("/downloads");
        }}
      />
    </>
  );
}
