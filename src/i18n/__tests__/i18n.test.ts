import { describe, it, expect } from "vitest";
import { SUPPORTED_LOCALES, getLocaleMeta } from "../types";
import { getTranslation } from "../locales";

describe("i18n system", () => {
  it("provides 12 supported locales with correct metadata", () => {
    expect(SUPPORTED_LOCALES.length).toBe(12);

    const codes = SUPPORTED_LOCALES.map((l) => l.code);
    expect(codes).toContain("en");
    expect(codes).toContain("ur");
    expect(codes).toContain("ar");
    expect(codes).toContain("es");
    expect(codes).toContain("fr");
    expect(codes).toContain("de");
    expect(codes).toContain("zh");
    expect(codes).toContain("ja");
    expect(codes).toContain("ru");
    expect(codes).toContain("pt");
    expect(codes).toContain("tr");
    expect(codes).toContain("hi");
  });

  it("identifies RTL locales accurately", () => {
    const urduMeta = getLocaleMeta("ur");
    expect(urduMeta.rtl).toBe(true);
    expect(urduMeta.nativeName).toBe("اردو");

    const arabicMeta = getLocaleMeta("ar");
    expect(arabicMeta.rtl).toBe(true);
    expect(arabicMeta.nativeName).toBe("العربية");

    const englishMeta = getLocaleMeta("en");
    expect(englishMeta.rtl).toBe(false);

    const spanishMeta = getLocaleMeta("es");
    expect(spanishMeta.rtl).toBe(false);
  });

  it("translates common keys into English, Urdu, Arabic, and Spanish", () => {
    expect(getTranslation("en", "nav.downloads")).toBe("Downloads");
    expect(getTranslation("ur", "nav.downloads")).toBe("ڈاؤن لوڈز");
    expect(getTranslation("ar", "nav.downloads")).toBe("التنزيلات");
    expect(getTranslation("es", "nav.downloads")).toBe("Descargas");

    expect(getTranslation("en", "action.import")).toBe("Import");
    expect(getTranslation("ur", "action.import")).toBe("درآمد کریں");
    expect(getTranslation("ar", "action.import")).toBe("استيراد");
    expect(getTranslation("es", "action.import")).toBe("Importar");
  });

  it("gracefully falls back to English when a key or language is missing", () => {
    // Chinese or German fallback to base dictionary
    const fallbackText = getTranslation("de", "dialog.importTitle");
    expect(fallbackText).toBe("Import Downloads");

    // Fallback on unknown locale
    const unknown = getTranslation("xx" as any, "nav.settings");
    expect(unknown).toBe("Settings");
  });
});
