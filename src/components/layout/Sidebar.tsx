import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Archive,
  BarChart3,
  CheckCircle2,
  Cpu,
  Film,
  Folder,
  FileText,
  Image as ImageIcon,
  Info,
  ListOrdered,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  XCircle,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react";
import { useUiStore } from "@/stores/uiStore";
import { useDownloads } from "@/hooks/useDownloads";
import { CATEGORIES, type CategoryId } from "@/types/download";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/locales/en";
import { getAppInfo } from "@/services/systemService";
import { cn } from "@/lib/utils";

function CategoryNavIcon(id: CategoryId): LucideIcon {
  const map: Record<CategoryId, LucideIcon> = {
    videos: Film,
    audio: Music,
    documents: FileText,
    images: ImageIcon,
    archives: Archive,
    software: Cpu,
    other: Folder,
  };
  return map[id] ?? Folder;
}

interface ItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  countVariant?: "default" | "danger" | "accent";
  collapsed?: boolean;
  onNavigate?: () => void;
}

function Item({
  to,
  label,
  icon: Icon,
  count,
  countVariant = "default",
  collapsed,
  onNavigate,
}: ItemProps) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-accent/15 text-accent font-semibold"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
          collapsed && "justify-center px-2"
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && count !== undefined && count > 0 && (
        <span
          className={cn(
            "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
            countVariant === "danger"
              ? "bg-danger/20 text-danger"
              : countVariant === "accent"
              ? "bg-accent/20 text-accent"
              : "bg-muted text-muted-foreground"
          )}
        >
          {count}
        </span>
      )}
    </NavLink>
  );
}

export function SidebarContent({
  collapsed,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const { active, queued, failed, categoryCounts } = useDownloads();

  const categoryTranslationKey: Record<CategoryId, TranslationKey> = {
    videos: "category.videos",
    audio: "category.audio",
    documents: "category.documents",
    images: "category.images",
    archives: "category.archives",
    software: "category.software",
    other: "category.other",
  };

  return (
    <nav className="flex h-full flex-col justify-between overflow-y-auto p-3" aria-label="Main Navigation">
      <div className="space-y-6">
        <div className="space-y-1">
          <Item to="/" label="Overview" icon={LayoutDashboard} collapsed={collapsed} onNavigate={onNavigate} />
          <Item
            to="/downloads"
            label={t("nav.downloads")}
            icon={Folder}
            count={active.length}
            countVariant="accent"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <Item
            to="/queue"
            label={t("nav.queues")}
            icon={ListOrdered}
            count={queued.length}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <Item to="/completed" label="Completed" icon={CheckCircle2} collapsed={collapsed} onNavigate={onNavigate} />
          <Item
            to="/failed"
            label="Failed"
            icon={XCircle}
            count={failed.length}
            countVariant="danger"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </div>

        <div className="space-y-1">
          {!collapsed && (
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Categories
            </p>
          )}
          {CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.id] ?? 0;
            const labelKey = categoryTranslationKey[cat.id];
            const label = labelKey ? t(labelKey) : cat.name;
            return (
              <Item
                key={cat.id}
                to={`/category/${cat.id}`}
                label={label}
                icon={CategoryNavIcon(cat.id)}
                count={count > 0 ? count : undefined}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            );
          })}
        </div>
      </div>

      <div className="space-y-1 pt-4">
        <Item to="/statistics" label={t("nav.statistics")} icon={BarChart3} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/settings" label={t("nav.settings")} icon={Settings} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/about" label="About" icon={Info} collapsed={collapsed} onNavigate={onNavigate} />
      </div>
    </nav>
  );
}

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const [appVersion, setAppVersion] = useState("2.7.0");

  useEffect(() => {
    void getAppInfo()
      .then((info) => {
        if (info?.version) setAppVersion(info.version);
      })
      .catch(() => undefined);
  }, []);

  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-border bg-surface/60 transition-[width] duration-200 lg:flex",
        collapsed ? "w-16" : "w-60"
      )}
    >
      <div className="min-h-0 flex-1">
        <SidebarContent collapsed={collapsed} />
      </div>
      <div className="border-t border-border p-2">
        <button
          onClick={toggle}
          className="flex w-full items-center justify-center rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        {!collapsed && <p className="pt-1 text-center text-[10px] text-muted-foreground/60">v{appVersion}</p>}
      </div>
    </aside>
  );
}
