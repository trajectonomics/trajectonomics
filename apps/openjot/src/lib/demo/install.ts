// The Demo build's browser installer (ADR 0007). It runs from `src/hooks.client.ts` before the app
// mounts, so the app's first command and its first storage read already see the Demo. Everything it
// installs lives in this page's memory: a reload starts again, and nothing is written to the
// trajectonomics.com origin, no request leaves it, and analytics is compiled off.

import packageJson from "../../../package.json";
import { periodKeysSince } from "../period.ts";
import {
  candidateOf,
  photoCandidate,
  runCommand,
  scanSlipsOf,
  STATEMENT_PDF_BASE64,
} from "./commands.ts";
import { buildInitialState } from "./data.ts";

/** A Storage that keeps everything in a map, so the Demo writes nothing to the real origin. */
class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
}

/** The app language the Demo starts in: `?lang=th` or `?lang=en`, English otherwise. */
function demoLanguage(): "en" | "th" {
  return new URL(window.location.href).searchParams.get("lang") === "th" ? "th" : "en";
}

function dispatch(name: string, detail: unknown): void {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function later(callback: () => void, delay = 650): void {
  window.setTimeout(callback, delay);
}

/** Download a text file from the Demo, the way the Android share sheet would. */
function download(filename: string, mimeType: string, content: string): boolean {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/** The bridge's photo rule, matching the engine's (ADR 0015). */
const DEMO_PHOTO_PATH = /^photos\/[A-Za-z0-9_-]{1,64}\.jpg$/;

/**
 * A synthetic picture for the Demo's photo bridge: a coloured rounded square with a
 * simple face or a receipt drawn on it. The path decides the colour and the shape, so
 * one picked photo looks the same every time. No real person or bill is involved.
 */
function demoPhoto(path: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < path.length; index += 1) {
    hash ^= path.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  const hue = (hash >>> 0) % 360;
  const bill = /bill|receipt|debt/.test(path) ? true : (hash >>> 0) % 3 === 1;
  const art = bill
    ? `<rect x="30" y="20" width="36" height="56" rx="4" fill="#ffffff" opacity="0.92"/>
       <path d="M37 32h22M37 40h22M37 48h22M37 56h14" stroke="#334155" stroke-width="3" stroke-linecap="round"/>`
    : `<circle cx="48" cy="40" r="14" fill="#ffffff" opacity="0.92"/>
       <circle cx="43" cy="38" r="2.4" fill="#334155"/><circle cx="53" cy="38" r="2.4" fill="#334155"/>
       <path d="M42 46c3.5 3 8.5 3 12 0" stroke="#334155" stroke-width="2.6" stroke-linecap="round" fill="none"/>
       <path d="M30 78c3-12 33-12 36 0" fill="#ffffff" opacity="0.55"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <rect width="96" height="96" rx="20" fill="hsl(${hue} 55% 45%)"/>${art}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function installDemo(): void {
  if (typeof window === "undefined") return;
  document.documentElement.setAttribute("data-demo", "");

  const now = new Date();
  const state = buildInitialState(now, demoLanguage(), packageJson.version);
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const since = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  state.scannedMonths = [currentKey, ...periodKeysSince(since, state.settings.monthStartDay, now).reverse().filter((key) => key !== currentKey)];

  // Swap localStorage for the page's memory before the app reads its pre-set keys.
  const storage = new MemoryStorage();
  storage.setItem("moojot_theme", "orange-black");
  storage.setItem("moojot_hand", "right");
  storage.setItem("moojot_onboarding", "done");
  storage.setItem("moojot_whats_new_seen", state.version);
  storage.setItem("moojot_whats_new_banner_hidden", state.version);
  storage.setItem("openjot_mascot", "robot");
  storage.setItem("moojot_analytics", "off");
  // No fallback: if the swap fails, the Demo must not start and write to the Site's own storage.
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: () => storage,
  });

  // Inside the Site's phone frame, a swipe past either end of the app has to move the page.
  if (window.self !== window.top) {
    for (const element of [document.documentElement, document.body]) {
      element.style.overscrollBehaviorY = "auto";
    }
  }

  const internals = {
    invoke: async (command: string, args: Record<string, unknown> = {}) => {
      if (command === "plugin:opener|open_url") {
        const url = typeof args["url"] === "string" ? args["url"] : "";
        // A mail link opened in a new window leaves an empty tab behind.
        if (/^mailto:/i.test(url)) window.location.href = url;
        else if (/^https?:/i.test(url)) window.open(url, "_blank", "noopener");
        return null;
      }
      const result = runCommand(state, command, args, new Date());
      return result === undefined ? null : JSON.parse(JSON.stringify(result));
    },
    transformCallback: (callback?: (payload: unknown) => void, once?: boolean) => {
      const id = Math.floor(Math.random() * 1_000_000) + 1;
      (window as unknown as Record<string, unknown>)[`_${id}`] = (payload: unknown) => {
        if (once) delete (window as unknown as Record<string, unknown>)[`_${id}`];
        callback?.(payload);
      };
      return id;
    },
    unregisterCallback: (id: number) => {
      delete (window as unknown as Record<string, unknown>)[`_${id}`];
    },
    convertFileSrc: (path: string) => path,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { windowLabel: "main", label: "main" },
    },
  };
  (window as unknown as Record<string, unknown>)["__TAURI_INTERNALS__"] = internals;

  // The optional Trajectonomics account: the Demo starts signed out, and signing in
  // "finds" Nok (no picture) with no request leaving the page.
  let platformName: string | null = null;
  let photoPickSeq = 0;
  // Sync's Keystore, in memory: the two strings stay in this page, as the real Keystore keeps them,
  // so a reload starts with none.
  let keystore: { blob: string; recoveryKey?: string } | null = null;

  window.MooJotAndroid = {
    isAndroidNative: () => true,
    setStatusBarLight: () => {},
    hasGalleryPermission: () => true,
    requestGalleryPermission: () => later(() => dispatch("moojot:permission", { granted: true }), 200),
    scanBankSlips: () => {
      const candidates = scanSlipsOf(state).map((slip) => candidateOf(slip, false));
      later(() => dispatch("moojot:scan-batch", { candidates, seenIds: [], done: true }), 700);
    },
    pickSlipPhoto: () => {
      // The fake picker always finds a slip; `?pick=cancel` exercises the
      // moojot:pick-ended event Kotlin sends when the person backs out.
      if (new URL(window.location.href).searchParams.get("pick") === "cancel") {
        later(() => dispatch("moojot:pick-ended", {}));
        return;
      }
      later(() => dispatch("moojot:scan-candidates", [photoCandidate(state, new Date())]), 700);
    },
    // The Demo's contacts picker always picks Mali, after a short pause (ADR 0013).
    pickContact: () =>
      later(
        () =>
          dispatch("moojot:contact-picked", {
            name: "Mali",
            lookupKey: "demo-mali",
            phone: "081-234-5678",
            photoPath: "",
          }),
        300,
      ),
    // A person's avatar or a debt's bill: the Demo makes a new synthetic picture (ADR 0015).
    pickPhoto: (purpose: string) => {
      if (purpose !== "person" && purpose !== "debt") {
        later(() => dispatch("moojot:photo-pick-ended", { purpose }));
        return;
      }
      photoPickSeq += 1;
      const path = `photos/demo${photoPickSeq}.jpg`;
      later(() => dispatch("moojot:photo-picked", { purpose, path }), 300);
    },
    readPhotoDataUrl: (path: string) => (DEMO_PHOTO_PATH.test(path) ? demoPhoto(path) : ""),
    prunePhotos: () => {},
    backfillExistingSlips: () => {},
    readSlipImageDataUrl: () => null,
    // The Demo never offers a copied amount: its clipboard is empty (#1341).
    readClipboardText: () => "",
    shareTextFile: (filename: string, mimeType: string, content: string) =>
      download(filename, mimeType, content),
    pickStatementPdf: () => {
      later(() => dispatch("moojot:shared-pdf", { pdfBase64: STATEMENT_PDF_BASE64 }), 700);
    },
    setRecentsHidden: () => {},
    hasNotificationPermission: () => true,
    requestNotificationPermission: () =>
      later(() => dispatch("moojot:notification-permission", { granted: true }), 120),
    configureReminder: () => {},
    markJotted: () => {},
    updateWidget: () => {},
    takeWidgetAction: () => "",
    // The Demo cannot pin a real widget. The guide shows the manual steps instead.
    requestPinWidget: () => false,
    widgetCount: () => 0,
    setMascot: () => {},
    setLaunchTheme: () => {},
    platformSignIn: () => {
      platformName = "Nok";
      later(() => dispatch("openjot:platform-auth", {}), 300);
    },
    platformSignOut: () => {
      platformName = null;
      dispatch("openjot:platform-auth", {});
    },
    platformState: () =>
      JSON.stringify(
        platformName
          ? { status: "signed-in", name: platformName, signIns: 1 }
          : { status: "signed-out" },
      ),
    platformOpen: () => {},
    // The Demo is never installed from Play, so it never has an update to offer.
    updateState: () => JSON.stringify({ state: "none" }),
    startUpdate: () => {},
    completeUpdate: () => {},
    // Sync's Keystore stand-in. The Demo never turns Sync on, so these only answer the bridge.
    syncSaveKeys: (blob: string, recoveryKey: string) => {
      keystore = recoveryKey === "" ? { blob } : { blob, recoveryKey };
      return true;
    },
    syncLoadKeys: () =>
      keystore === null
        ? JSON.stringify({ state: "none" })
        : JSON.stringify({ state: "ok", ...keystore }),
    syncForgetRecoveryKey: () => {
      if (keystore !== null) keystore = { blob: keystore.blob };
      return true;
    },
    syncClearKeys: () => {
      keystore = null;
      return true;
    },
  };
}
