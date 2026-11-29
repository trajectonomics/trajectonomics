import { base } from "$app/paths";

/**
 * An absolute path under the app's base. The Android build has an empty base, so the result is the
 * path as written; the Demo build answers under `/openjot/demo` (ADR 0007).
 */
export function asset(path: string): string {
  return `${base}${path}`;
}
