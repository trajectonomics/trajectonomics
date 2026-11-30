// The `.ts` extension keeps the module loadable from the node:test files, which run the
// source through Node's type stripping and do not resolve extensionless imports.
import type { AppTheme } from "./theme.ts";

export type Mascot = "robot" | "moo";

// A new identifier, so it uses `openjot` rather than the `moojot` localStorage keys
// that predate the rename (rule 6 in AGENTS.md).
const STORAGE_KEY = "openjot_mascot";

/**
 * The mascot a theme implies. Moo is hidden for now (owner, 2026-12-01), so every
 * theme gets the robot; the Moo code, assets and launcher alias stay so it can come
 * back with the picker.
 */
export function mascotForTheme(_theme: AppTheme): Mascot {
  return "robot";
}

/** Whether someone has picked a mascot. The saved choice is kept for when Moo returns. */
export function hasSavedMascot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === "robot" || raw === "moo";
  } catch {
    return false;
  }
}

/**
 * The mascot to draw. Moo is hidden for now (owner, 2026-12-01), so every install —
 * including one that saved Moo — draws the robot. The saved value stays in
 * `openjot_mascot` so the choice comes back with the picker.
 */
export function loadSavedMascot(): Mascot {
  return "robot";
}

export function saveMascot(mascot: Mascot) {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, mascot);
    } catch {
      // ignore
    }
  }
  syncMascotToNative(mascot);
}

/**
 * Hands the mascot to the Android side, which stores it in the `openjot_mascot`
 * SharedPreferences file and switches the launcher icon in `MainActivity.onStop`
 * (see MascotIcon.kt). The bridge is absent on the desktop build.
 */
export function syncMascotToNative(mascot: Mascot) {
  if (typeof window === "undefined") return;
  try {
    window.MooJotAndroid?.setMascot?.(mascot);
  } catch {
    // ignore a bridge that is missing or rejects the call
  }
}
