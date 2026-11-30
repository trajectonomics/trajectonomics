import type { IconName } from "@trajectonomics/brand/current/icons.mjs";

/**
 * A category's icon is a key saved on the phone, so every old stored key keeps working: each one
 * maps to the same silhouette in the brand's Slab Cut set. An unknown key draws a plain circle.
 * Category icons are never accented: they sit on their category's own colour.
 */
export const CATEGORY_ICON: Readonly<Record<string, IconName>> = Object.freeze({
  utensils: "utensils",
  coffee: "coffee",
  car: "car",
  "shopping-basket": "shopping-basket",
  "shopping-bag": "shopping-bag",
  shirt: "shirt",
  film: "film",
  "gamepad-2": "gamepad",
  music: "music",
  home: "house",
  "heart-pulse": "heart-pulse",
  dumbbell: "dumbbell",
  users: "users",
  "paw-print": "paw-print",
  gift: "gift",
  plane: "plane",
  "graduation-cap": "graduation-cap",
  "book-open": "book-open",
  briefcase: "briefcase",
  "trending-up": "trending-up",
  "credit-card": "credit-card",
  wallet: "wallet",
  "hand-coins": "hand-coins",
  store: "store",
  "rotate-ccw": "rotate-ccw",
  smartphone: "smartphone",
  sparkles: "sparkles",
  star: "star",
  hash: "hash",
  transfer: "arrow-left-right",
  ellipsis: "ellipsis",
  leaf: "leaf",
});

/** The brand icon for a stored category key, or `circle` when the key is not one of ours. */
export function categoryIcon(key: string): IconName {
  return CATEGORY_ICON[key] ?? "circle";
}
