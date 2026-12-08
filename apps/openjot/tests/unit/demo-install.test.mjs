// The Demo build's browser installer (ADR 0007): the in-memory storage, the fake Android
// bridge, the account stand-in and the file download, driven through `installDemo` itself.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const { installDemo } = await import("../../src/lib/demo/install.ts");
const { STATEMENT_PDF_BASE64 } = await import("../../src/lib/demo/commands.ts");

const VERSION = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
).version;

const original = {
  window: Object.getOwnPropertyDescriptor(globalThis, "window"),
  document: Object.getOwnPropertyDescriptor(globalThis, "document"),
  urlCreate: URL.createObjectURL,
  urlRevoke: URL.revokeObjectURL,
};

function setGlobal(name, value, saved) {
  if (saved === undefined) {
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  } else {
    Object.defineProperty(globalThis, name, saved);
  }
}

/** A browser-shaped window that records timers, events, opened tabs and anchor clicks. */
function browser(href = "https://trajectonomics.com/openjot/demo/", { framed = true } = {}) {
  const events = [];
  const timers = [];
  const opened = [];
  const clicks = [];
  const removed = [];
  const win = {
    location: { href },
    self: null,
    top: null,
    dispatchEvent(event) {
      events.push(event);
    },
    setTimeout(callback, delay) {
      timers.push({ callback, delay });
      return timers.length;
    },
    open(url, target, features) {
      opened.push({ url, target, features });
    },
  };
  win.self = win;
  win.top = framed ? { frame: true } : win;
  const anchors = [];
  const document = {
    documentElement: {
      style: {},
      attributes: {},
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
    },
    body: {
      style: {},
      appendChild(anchor) {
        anchors.push(anchor);
      },
    },
    createElement(tag) {
      assert.equal(tag, "a");
      return {
        href: "",
        download: "",
        click() {
          clicks.push(this);
        },
        remove() {
          removed.push(this);
        },
      };
    },
  };
  return { win, document, events, timers, opened, clicks, removed, anchors };
}

function install(options) {
  const page = browser(options?.href, { framed: options?.framed ?? true });
  globalThis.window = page.win;
  globalThis.document = page.document;
  installDemo();
  return page;
}

beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: undefined,
  });
});

afterEach(() => {
  setGlobal("window", undefined, original.window);
  setGlobal("document", undefined, original.document);
  URL.createObjectURL = original.urlCreate;
  URL.revokeObjectURL = original.urlRevoke;
});

test("installing without a window does nothing and throws nothing", () => {
  assert.doesNotThrow(() => installDemo());
});

test("the Demo starts on the orange-black theme with its own storage and version", () => {
  const page = install();
  const storage = page.win.localStorage;
  assert.equal(storage.getItem("moojot_theme"), "orange-black");
  assert.equal(storage.getItem("moojot_hand"), "right");
  assert.equal(storage.getItem("moojot_onboarding"), "done");
  assert.equal(storage.getItem("moojot_whats_new_seen"), VERSION);
  assert.equal(storage.getItem("moojot_whats_new_banner_hidden"), VERSION);
  assert.equal(storage.getItem("openjot_mascot"), "robot");
  assert.equal(storage.getItem("moojot_analytics"), "off");
  assert.equal(storage.length, 7);

  // The memory storage behaves like Storage and never touches the real origin.
  storage.setItem("extra", 42);
  assert.equal(storage.getItem("extra"), "42");
  assert.equal(storage.length, 8);
  assert.equal(storage.key(7), "extra");
  assert.equal(storage.key(8), null);
  storage.removeItem("extra");
  assert.equal(storage.getItem("extra"), null);
  storage.clear();
  assert.equal(storage.length, 0);

  // Inside the Site's phone frame a swipe past the app moves the page.
  assert.equal(page.document.documentElement.style.overscrollBehaviorY, "auto");
  assert.equal(page.document.body.style.overscrollBehaviorY, "auto");
});

test("the installer stands in for Tauri's internals and speaks the Demo's commands", async () => {
  const page = install();
  const internals = page.win.__TAURI_INTERNALS__;
  assert.deepEqual(internals.metadata, {
    currentWindow: { label: "main" },
    currentWebview: { windowLabel: "main", label: "main" },
  });
  assert.equal(internals.convertFileSrc("photos/a.jpg"), "photos/a.jpg");

  assert.equal(await internals.invoke("plugin:app|version"), VERSION);
  const settings = await internals.invoke("get_settings");
  assert.equal(settings.language, "en");
  assert.equal(settings.monthStartDay, 1);
  // A command's answer is cloned, so the page cannot mutate the Demo's own objects.
  const accounts = await internals.invoke("get_accounts");
  accounts[0].nameEn = "changed";
  assert.equal((await internals.invoke("get_accounts"))[0].nameEn, "Cash");
  // An empty argument list is the same as no arguments.
  assert.equal((await internals.invoke("get_settings")).language, "en");
});

test("opening a link leaves no empty tab behind for a mail link", async () => {
  const page = install();
  const invoke = page.win.__TAURI_INTERNALS__.invoke;
  assert.equal(await invoke("plugin:opener|open_url", { url: "mailto:hello@example.com" }), null);
  assert.equal(page.win.location.href, "mailto:hello@example.com");
  assert.equal(page.opened.length, 0);

  await invoke("plugin:opener|open_url", { url: "https://trajectonomics.com" });
  assert.deepEqual(page.opened, [
    { url: "https://trajectonomics.com", target: "_blank", features: "noopener" },
  ]);

  await invoke("plugin:opener|open_url", { url: "ftp://example.com" });
  await invoke("plugin:opener|open_url", {});
  assert.equal(page.opened.length, 1);
});

test("callbacks are registered under a number and removed once or by hand", () => {
  const page = install();
  const internals = page.win.__TAURI_INTERNALS__;
  const seen = [];
  const once = internals.transformCallback((payload) => seen.push(payload), true);
  assert.equal(typeof once, "number");
  assert.ok(once >= 1 && once <= 1_000_000);
  const name = `_${once}`;
  assert.equal(typeof page.win[name], "function");
  page.win[name]("first");
  assert.deepEqual(seen, ["first"]);
  assert.equal(page.win[name], undefined);

  const many = internals.transformCallback((payload) => seen.push(payload), false);
  page.win[`_${many}`]("second");
  page.win[`_${many}`]("third");
  assert.deepEqual(seen, ["first", "second", "third"]);
  assert.equal(typeof page.win[`_${many}`], "function");
  internals.unregisterCallback(many);
  assert.equal(page.win[`_${many}`], undefined);

  // A callback may be omitted entirely.
  const none = internals.transformCallback();
  assert.doesNotThrow(() => page.win[`_${none}`](null));
  assert.equal(typeof page.win[`_${none}`], "function");
});

test("the Android stand-in answers each bridge call the way Kotlin would", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  assert.equal(bridge.isAndroidNative(), true);
  assert.equal(bridge.hasGalleryPermission(), true);
  assert.equal(bridge.hasNotificationPermission(), true);
  assert.equal(bridge.requestPinWidget(), false);
  assert.equal(bridge.widgetCount(), 0);
  assert.equal(bridge.takeWidgetAction(), "");
  assert.equal(bridge.readSlipImageDataUrl(), null);
  assert.equal(bridge.readClipboardText(), "");
  for (const noop of [
    "setStatusBarLight",
    "prunePhotos",
    "backfillExistingSlips",
    "setRecentsHidden",
    "configureReminder",
    "markJotted",
    "updateWidget",
    "setMascot",
    "setLaunchTheme",
    "platformOpen",
  ]) {
    assert.equal(bridge[noop](), undefined, noop);
  }

  bridge.requestGalleryPermission();
  assert.equal(page.timers.at(-1).delay, 200);
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "moojot:permission");
  assert.deepEqual(page.events.at(-1).detail, { granted: true });

  bridge.requestNotificationPermission();
  assert.equal(page.timers.at(-1).delay, 120);
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "moojot:notification-permission");
  assert.deepEqual(page.events.at(-1).detail, { granted: true });
});

test("the fake scanners return slips and photos after their pause", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  bridge.scanBankSlips();
  assert.equal(page.timers.at(-1).delay, 700);
  page.timers.at(-1).callback();
  const batch = page.events.at(-1);
  assert.equal(batch.type, "moojot:scan-batch");
  assert.ok(Array.isArray(batch.detail.candidates) && batch.detail.candidates.length > 0);
  assert.deepEqual(batch.detail.seenIds, []);
  assert.equal(batch.detail.done, true);

  bridge.pickSlipPhoto();
  assert.equal(page.timers.at(-1).delay, 700);
  page.timers.at(-1).callback();
  const candidates = page.events.at(-1);
  assert.equal(candidates.type, "moojot:scan-candidates");
  assert.equal(candidates.detail.length, 1);

  bridge.pickStatementPdf();
  assert.equal(page.timers.at(-1).delay, 700);
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "moojot:shared-pdf");
  assert.equal(page.events.at(-1).detail.pdfBase64, STATEMENT_PDF_BASE64);
});

test("the contacts picker always picks Mali", () => {
  const page = install();
  page.win.MooJotAndroid.pickContact();
  assert.equal(page.timers.at(-1).delay, 300);
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "moojot:contact-picked");
  assert.deepEqual(page.events.at(-1).detail, {
    name: "Mali",
    lookupKey: "demo-mali",
    phone: "081-234-5678",
    photoPath: "",
  });
});

test("the photo picker makes a fresh synthetic picture for a person or a debt", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  bridge.pickPhoto("person");
  page.timers.at(-1).callback();
  assert.deepEqual(page.events.at(-1).detail, { purpose: "person", path: "photos/demo1.jpg" });

  bridge.pickPhoto("debt");
  page.timers.at(-1).callback();
  assert.deepEqual(page.events.at(-1).detail, { purpose: "debt", path: "photos/demo2.jpg" });

  bridge.pickPhoto("receipt");
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "moojot:photo-pick-ended");
  assert.deepEqual(page.events.at(-1).detail, { purpose: "receipt" });
});

test("a demo photo is a self-contained SVG that depends only on its path", () => {
  const page = install();
  const read = page.win.MooJotAndroid.readPhotoDataUrl;
  const first = read("photos/demo1.jpg");
  assert.match(first, /^data:image\/svg\+xml;charset=utf-8,/);
  const svg = decodeURIComponent(first.slice("data:image/svg+xml;charset=utf-8,".length));
  assert.match(svg, /<svg[^>]+width="96"[^>]+height="96"/);
  assert.match(svg, /fill="hsl\(\d+ 55% 45%\)"/);
  assert.equal(read("photos/demo1.jpg"), first);
  assert.notEqual(read("photos/another.jpg"), first);
  assert.notEqual(read("photos/receipt.jpg"), read("photos/receipt2.jpg"));
  for (const path of ["", "photos/.jpg", "photos/a.png", "/photos/a.jpg", "photos/a/b.jpg"]) {
    assert.equal(read(path), "", path);
  }
});

test("sharing a text file downloads it, and a broken encoder reports failure", () => {
  const page = install();
  URL.createObjectURL = () => "blob:demo-file";
  let revoked = null;
  URL.revokeObjectURL = (url) => {
    revoked = url;
  };
  assert.equal(page.win.MooJotAndroid.shareTextFile("openjot.csv", "text/csv", "a,b"), true);
  assert.equal(page.anchors.length, 1);
  const anchor = page.anchors[0];
  assert.equal(anchor.href, "blob:demo-file");
  assert.equal(anchor.download, "openjot.csv");
  assert.equal(page.clicks.length, 1);
  assert.equal(page.removed.length, 1);
  assert.equal(page.timers.at(-1).delay, 1000);
  page.timers.at(-1).callback();
  assert.equal(revoked, "blob:demo-file");

  URL.createObjectURL = () => {
    throw new Error("no blob urls");
  };
  assert.equal(page.win.MooJotAndroid.shareTextFile("openjot.csv", "text/csv", "a,b"), false);
});

test("the Demo starts signed out and finds Nok on sign in", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  assert.deepEqual(JSON.parse(bridge.platformState()), { status: "signed-out" });

  bridge.platformSignIn();
  assert.equal(page.timers.at(-1).delay, 300);
  page.timers.at(-1).callback();
  assert.equal(page.events.at(-1).type, "openjot:platform-auth");
  assert.deepEqual(JSON.parse(bridge.platformState()), {
    status: "signed-in",
    name: "Nok",
    signIns: 1,
  });

  bridge.platformSignOut();
  assert.equal(page.events.at(-1).type, "openjot:platform-auth");
  assert.deepEqual(JSON.parse(bridge.platformState()), { status: "signed-out" });
  // Signing in again does not accumulate sign-ins.
  bridge.platformSignIn();
  assert.deepEqual(JSON.parse(bridge.platformState()), {
    status: "signed-in",
    name: "Nok",
    signIns: 1,
  });
});

test("the language comes from ?lang=th and a cancelling picker ends quietly", () => {
  const page = install({ href: "https://trajectonomics.com/openjot/demo/?lang=th&pick=cancel" });
  assert.equal(page.win.location.href.includes("lang=th"), true);
  const settings = page.win.__TAURI_INTERNALS__.invoke("get_settings");
  return settings.then((value) => {
    assert.equal(value.language, "th");
    page.win.MooJotAndroid.pickSlipPhoto();
    page.timers.at(-1).callback();
    assert.equal(page.events.at(-1).type, "moojot:pick-ended");
    assert.deepEqual(page.events.at(-1).detail, {});
  });
});

test("a standalone Demo leaves the page's own scroll alone", () => {
  const page = install({ framed: false });
  assert.equal(page.document.documentElement.style.overscrollBehaviorY, undefined);
  assert.equal(page.document.body.style.overscrollBehaviorY, undefined);
});

test("the Demo marks its page, so the scrollbars hide through app.css", () => {
  const page = install();
  assert.equal(page.document.documentElement.attributes["data-demo"], "");
});

test("the Keystore stand-in keeps the two strings in memory until they are forgotten or cleared", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  assert.equal(bridge.syncLoadKeys(), '{"state":"none"}');
  assert.equal(bridge.syncSaveKeys("blob-1", "7K3M-9QXD"), true);
  assert.deepEqual(JSON.parse(bridge.syncLoadKeys()), {
    state: "ok",
    blob: "blob-1",
    recoveryKey: "7K3M-9QXD",
  });
  assert.equal(bridge.syncForgetRecoveryKey(), true);
  assert.deepEqual(JSON.parse(bridge.syncLoadKeys()), { state: "ok", blob: "blob-1" });
  assert.equal(bridge.syncClearKeys(), true);
  assert.equal(bridge.syncLoadKeys(), '{"state":"none"}');
});

test("saving with an empty recovery key keeps only the blob, as the Keystore does", () => {
  const page = install();
  const bridge = page.win.MooJotAndroid;
  assert.equal(bridge.syncSaveKeys("blob-2", ""), true);
  assert.deepEqual(JSON.parse(bridge.syncLoadKeys()), { state: "ok", blob: "blob-2" });
});

test("a Sync command on the Demo rejects with demo through api, so the turn-on screen says it is not in this demo", async () => {
  install();
  const { api } = await import("../../src/lib/api.ts");
  const { createSyncController } = await import("../../src/lib/syncController.ts");
  const { syncFailureWord } = await import("../../src/lib/sync.ts");
  const controller = createSyncController({
    api,
    keystore: {
      save: () => true,
      load: () => ({ state: "none" }),
      forgetRecovery: () => true,
      clear: () => true,
    },
    runner: { now: () => {} },
  });
  const result = await controller.turnOn({
    relayUrl: "http://10.0.2.2:8787",
    token: null,
    password: "correct horse battery",
  });
  assert.deepEqual(result, { ok: false, code: "demo" });
  assert.equal(syncFailureWord(result.code, "turn-on").key, "syncErrDemo");
});
