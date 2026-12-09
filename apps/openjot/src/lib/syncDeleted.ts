// The one-time notice for a deleted synced space. When the owner deletes the space, Sync stops and the person
// is told once: the Info dot stays until the notice is seen (the Sync screen opened, or the message dismissed),
// and the seen mark is kept in localStorage under the deleted space's id. Leaving the `deleted` state clears the
// mark, so a later deletion is told again. No DOM beyond the storage helpers, so the unit tests drive it with a
// fake storage.

import type { SyncStatus } from "./api.ts";

/** Where the seen mark for a deleted space is kept. */
export const SYNC_DELETED_SEEN_KEY = "openjot_sync_deleted_seen";

/** The smallest storage the seen mark needs. The browser's localStorage is one. */
export interface SyncDeletedStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The status the seen mark is read for: its state, and its ledger space id when it carries one. */
export type SyncDeletedStatus = Pick<SyncStatus, "state"> & { ledgerSpace?: string | null };

/** The page's storage, or null where there is none (SSR, tests) or it cannot be read. */
function defaultStorage(): SyncDeletedStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The storage to use: `undefined` means the page's own, an explicit `null` means nowhere. */
function store(storage?: SyncDeletedStorage | null): SyncDeletedStorage | null {
  return storage === undefined ? defaultStorage() : storage;
}

/** The id a seen mark is kept under: the deleted space's id, or `"1"` when the status carries none. */
export function syncDeletedSpaceId(status: SyncDeletedStatus): string {
  return status.ledgerSpace || "1";
}

/** Forgets the seen mark. Used when the state is no longer `deleted`, so a later deletion is told again. */
export function clearSyncDeletedSeen(storage?: SyncDeletedStorage | null): void {
  try {
    store(storage)?.removeItem(SYNC_DELETED_SEEN_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/** States that prove Sync is no longer in a deleted space, so a later deletion may be told again. */
const CLEARS_DELETED_SEEN = new Set<SyncStatus["state"]>(["off", "idle", "held", "needs-setup"]);

/**
 * Whether the one-time deleted notice still has to be shown for this status. A status in `off`, `idle`,
 * `held` or `needs-setup` clears the seen mark and shows nothing; transient states such as `problem` leave
 * the mark alone so a failed status read does not re-tell the notice. A storage that cannot be read shows
 * the notice: telling once too often is safe, and forgetting to tell is not.
 */
export function syncDeletedNoticePending(
  status: SyncDeletedStatus,
  storage?: SyncDeletedStorage | null,
): boolean {
  if (status.state !== "deleted") {
    if (CLEARS_DELETED_SEEN.has(status.state)) clearSyncDeletedSeen(storage);
    return false;
  }
  try {
    return store(storage)?.getItem(SYNC_DELETED_SEEN_KEY) !== syncDeletedSpaceId(status);
  } catch {
    return true;
  }
}

/** Marks the deleted notice seen for this status's space, so it is not shown (or dotted) again for it. */
export function markSyncDeletedSeen(
  status: SyncDeletedStatus,
  storage?: SyncDeletedStorage | null,
): void {
  if (status.state !== "deleted") return;
  try {
    store(storage)?.setItem(SYNC_DELETED_SEEN_KEY, syncDeletedSpaceId(status));
  } catch {
    // Nothing kept: the notice may show again next time.
  }
}
