import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <img
      src="/icons/grabit-logo.png"
      alt="Grabit"
      className={cn("rounded-xl object-contain shadow-sm select-none", className)}
      draggable={false}
    />
  );
}

export function LogoImage({ className }: { className?: string }) {
  return (
    <img
      src="/icons/grabit-logo.png"
      alt="Grabit"
      className={cn("rounded-xl object-contain shadow-sm select-none", className)}
      draggable={false}
    />
  );
}
