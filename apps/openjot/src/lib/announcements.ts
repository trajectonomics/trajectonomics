// Home's announcement carousel. Pure rules: no DOM, no Svelte, no clock. The page
// reads and writes the store and decides which card was tapped.

export const ANNOUNCEMENT_STORAGE_KEY = "openjot_announcements";

export type InviteId = "wallet" | "debts" | "widget" | "reminder";
export type AnnouncementId = "update" | "whats-new" | InviteId | "feedback";

export const INVITE_ORDER: readonly InviteId[] = ["wallet", "debts", "widget", "reminder"];

export const MAX_ANNOUNCEMENTS = 4;

export interface AnnouncementStore {
  done: Partial<Record<InviteId, true>>;
}

export function emptyAnnouncementStore(): AnnouncementStore {
  return { done: {} };
}

/** Reads `openjot_announcements`. Bad JSON, a wrong shape or blocked storage is "nothing done". */
export function readAnnouncementStore(
  storage: Pick<Storage, "getItem"> | null | undefined,
): AnnouncementStore {
  try {
    const raw = storage?.getItem(ANNOUNCEMENT_STORAGE_KEY);
    if (!raw) return emptyAnnouncementStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return emptyAnnouncementStore();
    const doneSource = (parsed as { done?: unknown }).done;
    if (!doneSource || typeof doneSource !== "object" || Array.isArray(doneSource)) {
      return emptyAnnouncementStore();
    }
    const source = doneSource as Record<string, unknown>;
    const done: AnnouncementStore["done"] = {};
    for (const id of INVITE_ORDER) {
      if (source[id] === true) done[id] = true;
    }
    return { done };
  } catch {
    return emptyAnnouncementStore();
  }
}

export function writeAnnouncementStore(
  storage: Pick<Storage, "setItem"> | null | undefined,
  store: AnnouncementStore,
): void {
  try {
    storage?.setItem(ANNOUNCEMENT_STORAGE_KEY, JSON.stringify({ done: store.done }));
  } catch {
    // Storage can be blocked. The card still closes for this launch.
  }
}

/** Marks one invitation finished. Returns the same object when it already was, so a write can be skipped. */
export function markInviteDone(store: AnnouncementStore, id: InviteId): AnnouncementStore {
  if (store.done[id] === true) return store;
  return { done: { ...store.done, [id]: true } };
}

/**
 * The cards Home shows, in order, at most `MAX_ANNOUNCEMENTS`.
 * A Play update first, then what's new, then the invitations that still apply, then feedback.
 * The update, what's new and feedback are never dropped to make room; invitations are trimmed from the end.
 * Nothing shows while the welcome tour is open.
 */
export function homeAnnouncements(input: {
  onboarding: boolean;
  update: boolean;
  whatsNew: boolean;
  feedback: boolean;
  store: AnnouncementStore;
  hasDebts: boolean;
  widgetPlaced: boolean;
  reminderOn: boolean;
  phone: boolean;
}): AnnouncementId[] {
  if (input.onboarding) return [];

  const invites: InviteId[] = [];
  for (const id of INVITE_ORDER) {
    if (input.store.done[id] === true) continue;
    if (id === "debts" && input.hasDebts) continue;
    if (id === "widget" && (input.widgetPlaced || !input.phone)) continue;
    if (id === "reminder" && (input.reminderOn || !input.phone)) continue;
    invites.push(id);
  }

  const reserved = (input.update ? 1 : 0) + (input.whatsNew ? 1 : 0) + (input.feedback ? 1 : 0);
  const room = Math.max(0, MAX_ANNOUNCEMENTS - reserved);
  const shown = invites.slice(0, room);

  const ids: AnnouncementId[] = [];
  if (input.update) ids.push("update");
  if (input.whatsNew) ids.push("whats-new");
  ids.push(...shown);
  if (input.feedback) ids.push("feedback");
  return ids;
}
