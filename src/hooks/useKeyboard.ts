import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useUiStore } from "@/stores/uiStore";
import { useSelectionStore } from "@/stores/selectionStore";
import { useDownloadStore } from "@/stores/downloadStore";

interface UseKeyboardOptions {
  downloadIds?: string[];
  searchRef?: React.RefObject<HTMLInputElement>;
}

export function useKeyboard(options: UseKeyboardOptions = {}) {
  const navigate = useNavigate();
  const setAddDialogOpen = useUiStore((s) => s.setAddDialogOpen);
  const setTorrentDialogOpen = useUiStore((s) => s.setTorrentDialogOpen);
  const shortcutsOpen = useUiStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);

  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const cursorId = useSelectionStore((s) => s.cursorId);
  const moveCursor = useSelectionStore((s) => s.moveCursor);
  const selectAll = useSelectionStore((s) => s.selectAll);
  const clearSelection = useSelectionStore((s) => s.clearSelection);

  const pause = useDownloadStore((s) => s.pause);
  const resume = useDownloadStore((s) => s.resume);
  const pauseAll = useDownloadStore((s) => s.pauseAll);
  const resumeAll = useDownloadStore((s) => s.resumeAll);
  const remove = useDownloadStore((s) => s.remove);
  const downloads = useDownloadStore((s) => s.downloads);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const mod = isMac ? e.metaKey : e.ctrlKey;

      // Escape: blur active input or close shortcuts overlay
      if (e.key === "Escape") {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          e.preventDefault();
          return;
        }
        if (isInput) {
          target.blur();
          e.preventDefault();
          return;
        }
      }

      // Ctrl+K / Cmd+K: Focus search bar
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (options.searchRef?.current) {
          options.searchRef.current.focus();
          options.searchRef.current.select();
        }
        return;
      }

      // If user is currently typing in an input, do not trigger single-key or navigation shortcuts
      if (isInput) return;

      // ? : Toggle shortcuts help overlay
      if (e.key === "?" && !e.shiftKey) {
        e.preventDefault();
        setShortcutsOpen(!shortcutsOpen);
        return;
      }
      if (e.key === "?" && e.shiftKey) {
        e.preventDefault();
        setShortcutsOpen(!shortcutsOpen);
        return;
      }

      // Ctrl+N: Add Download
      if (mod && !e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setAddDialogOpen(true);
        return;
      }

      // Ctrl+Shift+N: Add Torrent
      if (mod && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setTorrentDialogOpen(true);
        return;
      }

      // Ctrl+P: Pause all
      if (mod && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void pauseAll();
        return;
      }

      // Ctrl+R: Resume all (prevent browser reload)
      if (mod && e.key.toLowerCase() === "r") {
        e.preventDefault();
        void resumeAll();
        return;
      }

      // Ctrl+A: Select all
      if (mod && !e.shiftKey && e.key.toLowerCase() === "a") {
        if (options.downloadIds && options.downloadIds.length > 0) {
          e.preventDefault();
          selectAll(options.downloadIds);
        }
        return;
      }

      // Ctrl+Shift+A: Deselect all
      if (mod && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        clearSelection();
        return;
      }

      // Vim / Arrow navigation: j / ArrowDown
      if (e.key === "j" || e.key === "ArrowDown") {
        if (options.downloadIds && options.downloadIds.length > 0) {
          e.preventDefault();
          moveCursor(options.downloadIds, "next");
        }
        return;
      }

      // Vim / Arrow navigation: k / ArrowUp
      if (e.key === "k" || e.key === "ArrowUp") {
        if (options.downloadIds && options.downloadIds.length > 0) {
          e.preventDefault();
          moveCursor(options.downloadIds, "prev");
        }
        return;
      }

      // Enter: View details of active item
      if (e.key === "Enter" && cursorId) {
        e.preventDefault();
        navigate(`/downloads/${cursorId}`);
        return;
      }

      // Space: Pause/Resume active item
      if (e.key === " " && cursorId) {
        e.preventDefault();
        const activeItem = downloads.find((d) => d.id === cursorId);
        if (activeItem) {
          if (["downloading", "retrying", "waiting"].includes(activeItem.status)) {
            void pause(cursorId);
          } else if (["paused", "queued"].includes(activeItem.status)) {
            void resume(cursorId);
          }
        }
        return;
      }

      // Delete: Remove selected items
      if ((e.key === "Delete" || e.key === "Backspace") && (selectedIds.size > 0 || cursorId)) {
        e.preventDefault();
        const targetIds = selectedIds.size > 0 ? Array.from(selectedIds) : cursorId ? [cursorId] : [];
        for (const id of targetIds) {
          void remove(id);
        }
        clearSelection();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    options.downloadIds,
    options.searchRef,
    shortcutsOpen,
    setShortcutsOpen,
    cursorId,
    selectedIds,
    moveCursor,
    selectAll,
    clearSelection,
    setAddDialogOpen,
    setTorrentDialogOpen,
    pause,
    resume,
    pauseAll,
    resumeAll,
    remove,
    downloads,
    navigate,
  ]);
}
