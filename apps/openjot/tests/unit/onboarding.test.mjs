import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const {
  deviceLanguage,
  markOnboardingDone,
  markOnboardingPending,
  onboardingState,
} = await import("../../src/lib/onboarding.ts");

const store = new Map();
const storage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, value),
};

beforeEach(() => {
  store.clear();
  globalThis.window = { localStorage: storage };
});

test("without a window the app is past onboarding", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(onboardingState(), "done");
  } finally {
    globalThis.window = saved;
  }
});

test("a saved pending or done flag is the answer", () => {
  store.set("moojot_onboarding", "done");
  assert.equal(onboardingState(), "done");
  store.set("moojot_onboarding", "pending");
  assert.equal(onboardingState(), "pending");
});

test("a missing flag on an older install is returning, not new", () => {
  store.set("moojot_theme", "pink-white");
  assert.equal(onboardingState(), "returning");
  store.clear();
  store.set("moojot_hand", "left");
  assert.equal(onboardingState(), "returning");
});

test("a missing flag and no earlier launch key is a brand-new install", () => {
  assert.equal(onboardingState(), "new");
});

test("an unknown saved value falls through to the earlier-launch check", () => {
  store.set("moojot_onboarding", "skipped");
  assert.equal(onboardingState(), "new");
  store.set("moojot_theme", "orange-black");
  assert.equal(onboardingState(), "returning");
});

test("blocked storage never traps the person in the flow", () => {
  globalThis.window = {
    localStorage: {
      getItem() {
        throw new Error("blocked");
      },
    },
  };
  assert.equal(onboardingState(), "done");
});

test("the pending and done marks are written under the one key", () => {
  markOnboardingPending();
  assert.equal(store.get("moojot_onboarding"), "pending");
  markOnboardingDone();
  assert.equal(store.get("moojot_onboarding"), "done");
});

test("marking does not throw when storage refuses the write", () => {
  globalThis.window = {
    localStorage: {
      setItem() {
        throw new Error("quota");
      },
    },
  };
  assert.doesNotThrow(markOnboardingPending);
  assert.doesNotThrow(markOnboardingDone);
});

test("a new install starts in the first language the device prefers that OpenJot speaks", () => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: ["en-US", "th"], language: "en-US" },
  });
  assert.equal(deviceLanguage(), "en");

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: ["fr-FR", "th-TH"], language: "fr-FR" },
  });
  assert.equal(deviceLanguage(), "th");

  // An empty list falls back to navigator.language.
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: [], language: "en-GB" },
  });
  assert.equal(deviceLanguage(), "en");
});

test("with no language OpenJot speaks, the Default Language is Thai", () => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: ["fr-FR", "de-DE"], language: "fr-FR" },
  });
  assert.equal(deviceLanguage(), "th");
});

test("without a navigator, the Default Language is Thai", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  try {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: undefined });
    assert.equal(deviceLanguage(), "th");
  } finally {
    if (saved !== undefined) Object.defineProperty(globalThis, "navigator", saved);
  }
});
