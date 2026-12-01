export type AppTheme = "pink-white" | "orange-black";
export type HandMode = "left" | "right";

const STORAGE_KEY = "moojot_theme";

/** Black & Orange is the default for a new install and for any saved theme that no longer exists. */
const DEFAULT_THEME: AppTheme = "orange-black";

/**
 * The theme a saved value stands for. Pink & White is kept as it is; Black & Orange, the
 * removed Trajectonomics theme, a missing value and anything unknown all paint Black & Orange.
 * Keep the inline script in `src/app.html` in step with this: it paints the saved theme
 * before the app runs.
 */
export function normalizeTheme(raw: unknown): AppTheme {
  return raw === "pink-white" ? "pink-white" : DEFAULT_THEME;
}

/**
 * The saved theme. A saved `trajectonomics` (the removed default) is rewritten to
 * `orange-black` under the same key, so the next cold start paints orange before the app runs.
 */
export function loadSavedTheme(): AppTheme {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "trajectonomics") window.localStorage.setItem(STORAGE_KEY, DEFAULT_THEME);
    return normalizeTheme(raw);
  } catch {
    // ignore storage restrictions
    return DEFAULT_THEME;
  }
}

export function saveTheme(theme: AppTheme) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore
  }
  document.documentElement.dataset.theme = theme;
}

const HAND_KEY = "moojot_hand";

export function loadSavedHand(): HandMode {
  if (typeof window === "undefined") return "right";
  try {
    const raw = window.localStorage.getItem(HAND_KEY);
    if (raw === "left" || raw === "right") return raw;
  } catch {
    // ignore storage restrictions
  }
  return "right";
}

export function saveHand(hand: HandMode) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HAND_KEY, hand);
  } catch {
    // ignore
  }
}
