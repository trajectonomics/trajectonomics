// The app's own photo files, as the Debts screens use them (ADR 0015). Android writes a
// picked photo into the app's private `photos/` folder and hands back its relative path;
// the engine stores only that path. The web side reads the bytes back through the bridge,
// so the app never needs a second file server.

/** True when the app runs on Android and the bridge can pick a photo. */
export function canPickPhoto(): boolean {
  return typeof window !== "undefined" && typeof window.MooJotAndroid?.pickPhoto === "function";
}

/** The purpose a picked photo serves: a person's avatar, or a debt's bill. */
export type PhotoPurpose = "person" | "debt";

/** Reads a photo at most once per path; the bridge returns a full data URL each time. */
const sources = new Map<string, string | null>();

/**
 * A stored photo as an `<img>` source, or `null` when there is none, the bridge is not
 * there, or Android cannot read the file. The answer is cached per path, because a
 * person's avatar is drawn on several screens and each read copies the whole file.
 */
export function photoSrc(path: string | null): string | null {
  if (path === null || path === "" || typeof window === "undefined") return null;
  const bridge = window.MooJotAndroid;
  if (typeof bridge?.readPhotoDataUrl !== "function") return null;
  if (sources.has(path)) return sources.get(path) ?? null;
  let src: string | null = null;
  try {
    const value = bridge.readPhotoDataUrl(path);
    if (typeof value === "string" && value !== "") src = value;
  } catch {
    src = null;
  }
  sources.set(path, src);
  return src;
}

/**
 * Opens Android's image picker and resolves with the new photo's path, or `null` when
 * the person backed out, the image could not be read, the bridge failed, or no answer
 * came within 120 seconds. Both listeners are removed after the first event.
 */
export function pickPhoto(purpose: PhotoPurpose, timeoutMs = 120_000): Promise<string | null> {
  const bridge = typeof window === "undefined" ? undefined : window.MooJotAndroid;
  const openPicker = bridge?.pickPhoto;
  if (!bridge || typeof openPicker !== "function") return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (path: string | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("moojot:photo-picked", onPicked);
      window.removeEventListener("moojot:photo-pick-ended", onEnded);
      if (timer !== null) clearTimeout(timer);
      resolve(path);
    };

    const purposeOf = (event: Event): unknown =>
      (event as CustomEvent<{ purpose?: unknown }>).detail?.purpose;

    const onPicked = (event: Event) => {
      // A person's avatar and a debt's bill can be picked in turn: ignore the other one.
      if (purposeOf(event) !== purpose) return;
      const detail = (event as CustomEvent<{ path?: unknown }>).detail;
      const path = typeof detail?.path === "string" ? detail.path.trim() : "";
      finish(path === "" ? null : path);
    };
    const onEnded = (event: Event) => {
      if (purposeOf(event) !== purpose) return;
      finish(null);
    };

    window.addEventListener("moojot:photo-picked", onPicked);
    window.addEventListener("moojot:photo-pick-ended", onEnded);
    timer = setTimeout(() => finish(null), timeoutMs);
    openPicker.call(bridge, purpose);
  });
}

/** Deletes files in `photos/` the database no longer points at (ADR 0015). */
export function prunePhotos(keep: string[]): void {
  const bridge = typeof window === "undefined" ? undefined : window.MooJotAndroid;
  if (typeof bridge?.prunePhotos !== "function") return;
  try {
    bridge.prunePhotos(JSON.stringify(keep));
  } catch {
    // Pruning is housekeeping; the app keeps working whatever Android answers.
  }
}
