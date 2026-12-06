// The optional Trajectonomics account, as the web page sees it. The sign-in itself lives in
// Kotlin (PlatformAuth.kt): this module only parses the state it reports and says what the
// person is called. No Svelte or Tauri imports, so the unit tests can load it in plain Node.

import { normalizeDisplayName } from "./displayName.ts";

export type PlatformStatus = "signed-out" | "signing-in" | "signed-in" | "expired";
export type PlatformError = "cancelled" | "network" | "state" | "server" | "expired";
/** While signing in: still in the browser, or the code is back and being exchanged. */
export type PlatformPhase = "browser" | "exchanging";

/** The shape of `platformState()`: absent fields simply are not known. */
export interface PlatformState {
  status: PlatformStatus;
  name?: string;
  picture?: string;
  error?: PlatformError;
  /** Only meaningful for `signing-in`: which half of the sign-in the app is in. */
  phase?: PlatformPhase;
  /** How many OpenJot phones this account is signed in on, when the platform said. */
  signIns?: number;
}

/** The window event Kotlin sends after every change of state. */
export const PLATFORM_AUTH_EVENT = "openjot:platform-auth";

export const SIGNED_OUT: PlatformState = { status: "signed-out" };

const STATUSES: readonly PlatformStatus[] = ["signed-out", "signing-in", "signed-in", "expired"];
const ERRORS: readonly PlatformError[] = ["cancelled", "network", "state", "server", "expired"];
const PHASES: readonly PlatformPhase[] = ["browser", "exchanging"];

/**
 * Parses the JSON `platformState()` returns. Anything malformed means signed out: a state the
 * app cannot read must never look like a signed-in account.
 */
export function parsePlatformState(json: string | null): PlatformState {
  if (!json) return SIGNED_OUT;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return SIGNED_OUT;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return SIGNED_OUT;
  const value = raw as Record<string, unknown>;
  if (typeof value.status !== "string") return SIGNED_OUT;
  const status = STATUSES.find((known) => known === value.status);
  if (!status) return SIGNED_OUT;
  const state: PlatformState = { status };
  if (typeof value.name === "string" && value.name.trim()) state.name = value.name;
  if (typeof value.picture === "string" && value.picture) state.picture = value.picture;
  if (typeof value.signIns === "number" && Number.isInteger(value.signIns) && value.signIns >= 1) {
    state.signIns = value.signIns;
  }
  if (typeof value.error === "string") {
    const error = ERRORS.find((known) => known === value.error);
    if (error) state.error = error;
  }
  // A phase only means something while signing in; anywhere else it is dropped.
  if (status === "signing-in" && typeof value.phase === "string") {
    const phase = PHASES.find((known) => known === value.phase);
    if (phase) state.phase = phase;
  }
  return state;
}

/**
 * The Account page's "other phones" banner: how many phones this account is signed in on
 * through OpenJot, when that is more than this one. The banner fails quietly: signed out,
 * never read, or unreadable all mean no banner (null).
 */
export function otherPhones(state: PlatformState): number | null {
  if (state.status !== "signed-in") return null;
  const count = state.signIns;
  return typeof count === "number" && count >= 2 ? count : null;
}

/**
 * The name OpenJot greets the person by. The name they typed wins; the account's name is the
 * fallback only while that is empty. Signing in never writes the typed name.
 */
export function greetingName(localName: string, platformName: string | null): string {
  const local = normalizeDisplayName(localName);
  if (local) return local;
  return platformName ? normalizeDisplayName(platformName) : "";
}

/**
 * The Account row's second line: the greeting name (or the dictionary's "not set" word),
 * with "· Signed in" added while the account is signed in.
 */
export function accountRowSubtitle(
  localName: string,
  platform: PlatformState,
  words: { nameNotSet: string; signedIn: string },
): string {
  const label = greetingName(localName, platform.name ?? null) || words.nameNotSet;
  return platform.status === "signed-in" ? `${label} · ${words.signedIn}` : label;
}

/** Reads the native state, or signed out when there is no bridge (the browser preview). */
export function readPlatformState(): PlatformState {
  if (typeof window === "undefined") return SIGNED_OUT;
  try {
    return parsePlatformState(window.MooJotAndroid?.platformState?.() ?? null);
  } catch {
    return SIGNED_OUT;
  }
}

export function startPlatformSignIn(): void {
  window.MooJotAndroid?.platformSignIn?.();
}

/** Signs out, or cancels a sign-in that is still in the browser. */
export function signOutOfPlatform(): void {
  window.MooJotAndroid?.platformSignOut?.();
}

/** Opens a platform page in a Custom Tab; only a path from the platform root is allowed. */
export function openPlatformPage(path: string): void {
  if (!path.startsWith("/")) return;
  window.MooJotAndroid?.platformOpen?.(path);
}
