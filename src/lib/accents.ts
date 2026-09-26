export type AccentId = "aureate" | "celadon" | "fjord" | "dusk";

export interface AccentDef {
  id: AccentId;
  label: string;
  h: number;
  s: number;
  l: number;
}

export const ACCENTS: AccentDef[] = [
  { id: "aureate", label: "Aureate", h: 43, s: 62, l: 62 },
  { id: "celadon", label: "Celadon", h: 158, s: 32, l: 55 },
  { id: "fjord", label: "Fjord", h: 206, s: 45, l: 60 },
  { id: "dusk", label: "Dusk", h: 262, s: 32, l: 68 },
];

export const DEFAULT_ACCENT: AccentId = "aureate";

export function accentById(id: string): AccentDef {
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
}
