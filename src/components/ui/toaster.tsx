import { AlertCircle, CheckCircle2, Info, X, type LucideIcon } from "lucide-react";
import { useNotificationStore, type ToastItem } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";

const ICONS: Record<ToastItem["variant"], LucideIcon> = {
  default: Info,
  success: CheckCircle2,
  error: AlertCircle,
};

const ICON_COLORS: Record<ToastItem["variant"], string> = {
  default: "text-info",
  success: "text-success",
  error: "text-danger",
};

export function Toaster() {
  const toasts = useNotificationStore((s) => s.toasts);
  const dismiss = useNotificationStore((s) => s.dismiss);
  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-80 flex-col gap-2"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((t) => {
        const Icon = ICONS[t.variant];
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-border bg-surface-raised p-3 shadow-lg animate-slide-up"
          >
            <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", ICON_COLORS[t.variant])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-5">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
