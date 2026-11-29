import React, { createContext, useContext, useEffect, useMemo } from "react";
import { type LocaleCode, getLocaleMeta } from "./types";
import { type TranslationKey } from "./locales/en";
import { getTranslation } from "./locales";
import { useSettingsStore } from "@/stores/settingsStore";

interface I18nContextValue {
  locale: LocaleCode;
  isRtl: boolean;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  setLocale: (code: LocaleCode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const language = useSettingsStore((s) => s.language);
  const update = useSettingsStore((s) => s.update);

  const meta = useMemo(() => getLocaleMeta(language), [language]);
  const locale = meta.code;
  const isRtl = meta.rtl;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    if (isRtl) {
      document.documentElement.classList.add("rtl");
    } else {
      document.documentElement.classList.remove("rtl");
    }
  }, [locale, isRtl]);

  const t = useMemo(() => {
    return (key: TranslationKey, vars?: Record<string, string | number>): string => {
      let str = getTranslation(locale, key);
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replace(new RegExp(`{${k}}`, "g"), String(v));
        }
      }
      return str;
    };
  }, [locale]);

  const setLocale = (code: LocaleCode) => {
    update({ language: code });
  };

  const value = useMemo(
    () => ({
      locale,
      isRtl,
      t,
      setLocale,
    }),
    [locale, isRtl, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}

export const useTranslation = useI18n;
