// The person's name, used only to greet them. It is its own localStorage value,
// so a new identifier uses `openjot` rather than the `moojot` keys that predate
// the rename (rule 6 in AGENTS.md).

const STORAGE_KEY = "openjot_display_name";
const MAX_LENGTH = 30;

/**
 * The name as it is stored: inner whitespace collapsed to single spaces, trimmed,
 * and capped at 30 characters. A cap never splits an emoji in half.
 */
export function normalizeDisplayName(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (collapsed.length <= MAX_LENGTH) return collapsed;
  let capped = collapsed.slice(0, MAX_LENGTH);
  const last = capped.charCodeAt(capped.length - 1);
  // A high surrogate is the first half of a character such as an emoji.
  if (last >= 0xd800 && last <= 0xdbff) capped = capped.slice(0, -1);
  return capped.trim();
}

/** The saved name, or "" when none is saved. */
export function loadDisplayName(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeDisplayName(raw) : "";
  } catch {
    return "";
  }
}

/**
 * Saves the name. An empty one removes the key, so "Not set" and "never set"
 * are the same state.
 */
export function saveDisplayName(name: string) {
  if (typeof window === "undefined") return;
  const value = normalizeDisplayName(name);
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, value);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage restrictions
  }
}
