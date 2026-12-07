// The Google Play in-app update card: the native state, the pure rules for which card shows,
// and the dismissed version. No DOM, no Svelte, no i18n: the unit tests load it in plain Node.
// The native side is PlayUpdates.kt; a copy that did not come from Play always reads "none".

export type AppUpdateState =
  | { state: "none" }
  | { state: "available"; versionCode: number }
  | { state: "downloading"; versionCode: number; progress: number | null }
  | { state: "downloaded"; versionCode: number };

export const UPDATE_DISMISSED_KEY = "openjot_update_dismissed";

/** The window event the native side sends on every change; its detail carries `declined` after Play's dialog is cancelled. */
export const APP_UPDATE_EVENT = "moojot:update-state";

const NONE: AppUpdateState = { state: "none" };

function isVersionCode(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function parseProgress(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, value));
}

/** Reads the native `{ state, versionCode?, progress? }`. Anything malformed is "none". */
export function parseAppUpdateState(raw: string | null | undefined): AppUpdateState {
  if (typeof raw !== "string" || raw === "") return NONE;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NONE;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return NONE;
  const source = parsed as Record<string, unknown>;
  const { versionCode } = source;
  if (!isVersionCode(versionCode)) return NONE;
  switch (source.state) {
    case "available":
      return { state: "available", versionCode };
    case "downloading":
      return { state: "downloading", versionCode, progress: parseProgress(source.progress) };
    case "downloaded":
      return { state: "downloaded", versionCode };
    default:
      return NONE;
  }
}

/** The native state, or "none" when there is no bridge (a browser, the Demo) or it throws. */
export function readAppUpdateState(): AppUpdateState {
  if (typeof window === "undefined") return NONE;
  try {
    return parseAppUpdateState(window.MooJotAndroid?.updateState?.() ?? null);
  } catch {
    return NONE;
  }
}

/** Opens Play's consent dialog. A copy without the bridge does nothing. */
export function startAppUpdate(): void {
  try {
    window.MooJotAndroid?.startUpdate?.();
  } catch {
    // No Play here: the card stays as it was.
  }
}

/** Installs the downloaded update. Only the Restart button calls this. */
export function completeAppUpdate(): void {
  try {
    window.MooJotAndroid?.completeUpdate?.();
  } catch {
    // Play could not start the install: the next resume checks again.
  }
}

/** The version code the person dismissed with "Not now" (or declined in Play's dialog), 0 for none. */
export function readDismissedVersion(storage: Pick<Storage, "getItem"> | null | undefined): number {
  try {
    const raw = storage?.getItem(UPDATE_DISMISSED_KEY);
    if (raw === null || raw === undefined) return 0;
    const value = Number(raw);
    return isVersionCode(value) ? value : 0;
  } catch {
    return 0;
  }
}

export function writeDismissedVersion(
  storage: Pick<Storage, "setItem"> | null | undefined,
  versionCode: number,
): void {
  if (!isVersionCode(versionCode)) return;
  try {
    storage?.setItem(UPDATE_DISMISSED_KEY, String(versionCode));
  } catch {
    // Storage can be blocked. The card still hides for this launch.
  }
}

/**
 * Whether the update card shows. An available update shows until its version is dismissed;
 * a download in progress and a finished one always show (dismissing those hides them for this
 * launch only, which the page keeps).
 */
export function showUpdateCard(state: AppUpdateState, dismissedVersion: number): boolean {
  switch (state.state) {
    case "available":
      return state.versionCode > dismissedVersion;
    case "downloading":
    case "downloaded":
      return true;
    default:
      return false;
  }
}
