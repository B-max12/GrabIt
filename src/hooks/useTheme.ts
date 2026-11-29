import { useEffect } from "react";
import { useSettingsStore } from "@/stores/settingsStore";
import { accentById } from "@/lib/accents";

export function useTheme() {
  const theme = useSettingsStore((s) => s.theme);
  const accent = useSettingsStore((s) => s.accent);
  const density = useSettingsStore((s) => s.density);
  const animations = useSettingsStore((s) => s.animations);

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const isOled = theme === "oled";
      const dark = isOled || theme === "dark" || (theme === "system" && mq.matches);
      root.classList.toggle("dark", dark);
      root.classList.toggle("oled", isOled);

      const a = accentById(accent);
      const l = dark ? a.l : Math.max(a.l - 18, 32); // deepen accent for light-mode contrast
      root.style.setProperty("--accent", `${a.h} ${a.s}% ${l}%`);
      root.style.setProperty("--accent-hover", `${a.h} ${a.s}% ${l + 6}%`);
      root.style.setProperty("--ring", `${a.h} ${a.s}% ${l}%`);
      root.style.setProperty("--chart-accent", `${a.h} ${a.s}% ${l}%`);
    };
    apply();
    root.dataset.density = density;
    root.dataset.anim = animations;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, accent, density, animations]);
}
