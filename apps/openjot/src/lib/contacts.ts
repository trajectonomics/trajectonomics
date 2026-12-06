// Android's contact picker, as the Debts screens use it. The picker hands OpenJot
// only the contact the person chooses, so the app asks for no contacts permission.

/** True when the app runs on Android and the bridge can open the picker. */
export function canPickContact(): boolean {
  return (
    typeof window !== "undefined" && typeof window.MooJotAndroid?.pickContact === "function"
  );
}

/** The contact Kotlin picked, before it becomes a Person. */
export interface PickedContact {
  name: string;
  /** Android's `ContactsContract.Contacts.LOOKUP_KEY`, the only id the app keeps. */
  lookupKey: string;
  /** The number the person chose, or `null` when the contact has none (ADR 0015). */
  phone: string | null;
  /** A copy of the contact's photo in the app's files, or `null` (ADR 0015). */
  photoPath: string | null;
}

/** An empty string from Kotlin means "there is none", so it becomes `null`. */
function optional(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Opens Android's contact picker and resolves with the chosen contact, or `null`
 * when the person backed out, the contact had no name, the bridge failed, or no
 * answer came within 120 seconds. Both listeners are removed after the first event.
 */
export function pickContact(timeoutMs = 120_000): Promise<PickedContact | null> {
  const bridge = typeof window === "undefined" ? undefined : window.MooJotAndroid;
  const openPicker = bridge?.pickContact;
  if (!bridge || typeof openPicker !== "function") return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (contact: PickedContact | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("moojot:contact-picked", onPicked);
      window.removeEventListener("moojot:contact-pick-ended", onEnded);
      if (timer !== null) clearTimeout(timer);
      resolve(contact);
    };

    // The engine keeps digits, spaces and + - ( ) only, at most 32 (ADR 0015); a contact's
    // number can carry dots, # or pauses, which would refuse the whole Person.
    const cleanPhone = (value: string | null): string | null => {
      if (value === null) return null;
      const kept = value.replace(/[^0-9+\-() ]/g, "").replace(/\s+/g, " ").trim().slice(0, 32).trim();
      return kept === "" ? null : kept;
    };

    const onPicked = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          name?: unknown;
          lookupKey?: unknown;
          phone?: unknown;
          photoPath?: unknown;
        }>
      ).detail;
      const name = typeof detail?.name === "string" ? detail.name.trim() : "";
      const lookupKey = typeof detail?.lookupKey === "string" ? detail.lookupKey.trim() : "";
      finish(
        name === ""
          ? null
          : {
              name,
              lookupKey,
              phone: cleanPhone(optional(detail?.phone)),
              photoPath: optional(detail?.photoPath),
            },
      );
    };
    const onEnded = () => finish(null);

    window.addEventListener("moojot:contact-picked", onPicked);
    window.addEventListener("moojot:contact-pick-ended", onEnded);
    timer = setTimeout(() => finish(null), timeoutMs);
    openPicker.call(bridge);
  });
}
