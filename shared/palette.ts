// The 8 member colors. The key is stored in the database; the hex is for display.
// All are dark enough for a white initial to read (≥ 4.5:1 contrast).
export const PALETTE = {
  orange: "#C2410C",
  blue: "#1D4ED8",
  teal: "#0F766E",
  purple: "#6D28D9",
  pink: "#BE185D",
  green: "#15803D",
  amber: "#A16207",
  slate: "#475569",
} as const;

export type ColorKey = keyof typeof PALETTE;

export const COLOR_KEYS = Object.keys(PALETTE) as ColorKey[];

export function isColorKey(value: unknown): value is ColorKey {
  return typeof value === "string" && value in PALETTE;
}
