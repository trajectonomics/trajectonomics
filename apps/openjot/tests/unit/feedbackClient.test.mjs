// "Send feedback" opening the email app, and the clipboard fallback when no email app takes
// the mail. The mailto text itself is covered by feedback.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const { openFeedbackMail } = await import("../../src/lib/feedbackClient.ts");

function installNavigator(userAgent, clipboard) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent, clipboard },
  });
}

function installTauri(invoke) {
  globalThis.window = { __TAURI_INTERNALS__: { invoke } };
}

test("a plain browser hands the mailto link to the browser", async () => {
  installNavigator(
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
    undefined,
  );
  globalThis.window = { location: { href: "" } };
  assert.equal(await openFeedbackMail("en"), "opened");
  assert.match(globalThis.window.location.href, /^mailto:support@trajectonomics\.com\?/);
  const body = decodeURIComponent(globalThis.window.location.href.split("&body=")[1]);
  assert.match(body, /App: OpenJot unknown/);
  assert.match(body, /Android: 14/);
  assert.match(body, /Language: en/);
});

test("in the app the mail opens through the opener plugin with the app version", async () => {
  installNavigator("Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0", undefined);
  const calls = [];
  installTauri(async (command, args) => {
    calls.push({ command, args });
    if (command === "plugin:app|version") return "1.10.0";
    return null;
  });
  assert.equal(await openFeedbackMail("th"), "opened");
  assert.deepEqual(
    calls.map((call) => call.command),
    ["plugin:app|version", "plugin:opener|open_url"],
  );
  const url = calls[1].args.url;
  assert.match(url, /^mailto:support@trajectonomics\.com\?/);
  const body = decodeURIComponent(url.split("&body=")[1]);
  assert.match(body, /App: OpenJot 1\.10\.0/);
  assert.match(body, /Android: unknown/);
  assert.match(body, /Language: th/);
});

test("when no email app takes the mail, the address is copied instead", async () => {
  installNavigator("Mozilla/5.0 (Linux; Android 14)", {
    writeText: async (text) => {
      assert.equal(text, "support@trajectonomics.com");
    },
  });
  installTauri(async (command) => {
    if (command === "plugin:app|version") return "1.10.0";
    throw new Error("no email app");
  });
  assert.equal(await openFeedbackMail("en"), "copied");
});

test("a WebView without the async clipboard falls back to selecting and copying", async () => {
  installNavigator("Mozilla/5.0 (Linux; Android 13)", {
    writeText: async () => {
      throw new Error("no clipboard");
    },
  });
  const removed = [];
  const selected = [];
  const box = {
    value: "",
    style: {},
    setAttribute(name, value) {
      this[name] = value;
    },
    select() {
      selected.push(this.value);
    },
    remove() {
      removed.push(this.value);
    },
  };
  const appended = [];
  globalThis.document = {
    createElement: () => box,
    body: { appendChild: (element) => appended.push(element) },
    execCommand: (command) => {
      assert.equal(command, "copy");
      return true;
    },
  };
  installTauri(async (command) => {
    if (command === "plugin:app|version") return "1.10.0";
    throw new Error("no email app");
  });
  assert.equal(await openFeedbackMail("th"), "copied");
  assert.equal(box.value, "support@trajectonomics.com");
  assert.equal(box.readonly, "");
  assert.deepEqual(appended, [box]);
  assert.deepEqual(selected, ["support@trajectonomics.com"]);
  assert.deepEqual(removed, ["support@trajectonomics.com"]);
});

test("a copy that the old way refuses still reports copied, so the sheet can show the address", async () => {
  installNavigator("Mozilla/5.0 (Linux; Android 12)", {
    writeText: async () => {
      throw new Error("no clipboard");
    },
  });
  globalThis.document = {
    createElement: () => ({
      style: {},
      setAttribute() {},
      select() {},
      remove() {},
    }),
    body: { appendChild() {} },
    execCommand: () => false,
  };
  installTauri(async (command) => {
    if (command === "plugin:app|version") return "1.10.0";
    throw new Error("no email app");
  });
  assert.equal(await openFeedbackMail("en"), "copied");
});

test("a DOM that throws while building the copy box does not escape", async () => {
  installNavigator("Mozilla/5.0 (Linux; Android 12)");
  globalThis.document = {
    createElement() {
      throw new Error("blocked");
    },
  };
  installTauri(async (command) => {
    if (command === "plugin:app|version") return "1.10.0";
    throw new Error("no email app");
  });
  assert.equal(await openFeedbackMail("en"), "copied");
});
