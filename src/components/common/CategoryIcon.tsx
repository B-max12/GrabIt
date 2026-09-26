import {
  Archive,
  Cpu,
  Film,
  Folder,
  FileText,
  Image as ImageIcon,
  Music,
  type LucideIcon,
} from "lucide-react";
import type { CategoryId } from "@/types/download";

const ICONS: Record<CategoryId, LucideIcon> = {
  videos: Film,
  audio: Music,
  documents: FileText,
  images: ImageIcon,
  archives: Archive,
  software: Cpu,
  other: Folder,
};

export function CategoryIcon({ categoryId, className }: { categoryId: CategoryId; className?: string }) {
  const Icon = ICONS[categoryId] ?? Folder;
  return <Icon className={className} aria-hidden="true" />;
}
