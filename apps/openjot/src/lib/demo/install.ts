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

export function installDemo(): void {
  if (typeof window === "undefined") return;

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
      later(() => dispatch("moojot:contact-picked", { name: "Mali", lookupKey: "demo-mali" }), 300),
    backfillExistingSlips: () => {},
    readSlipImageDataUrl: () => null,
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
    setMascot: () => {},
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
        platformName ? { status: "signed-in", name: platformName } : { status: "signed-out" },
      ),
    platformOpen: () => {},
  };
}
