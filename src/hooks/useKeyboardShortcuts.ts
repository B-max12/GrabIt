import { useEffect } from "react";
import { useUiStore } from "@/stores/uiStore";

export function useKeyboardShortcuts() {
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(!useUiStore.getState().commandOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCommandOpen]);
}
