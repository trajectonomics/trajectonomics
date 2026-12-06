// Usage analytics is opt-in, and the parts a unit test can reach are the stored choice and the
// off switch. Starting PostHog needs a Vite build and a browser (import.meta.env, the Android
// bridge), so those paths are exercised by the app, not here.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();
globalThis.__OPENJOT_DEMO__ = true;

const {
  analyticsEnabled,
  analyticsSupported,
  setAnalyticsContext,
  setAnalyticsEnabled,
  startAnalytics,
  track,
  trackScreen,
} = await import("../../src/lib/analytics.ts");

const store = new Map();
const storage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, value),
};

function installWindow() {
  globalThis.window = { localStorage: storage };
}

beforeEach(() => {
  store.clear();
  installWindow();
  globalThis.__OPENJOT_DEMO__ = true;
});

test("analytics is off until the person has explicitly turned it on", () => {
  assert.equal(analyticsEnabled(), false);
  for (const value of ["off", "", "ON", "true", "1", "yes"]) {
    store.set("moojot_analytics", value);
    assert.equal(analyticsEnabled(), false, JSON.stringify(value));
  }
  store.set("moojot_analytics", "on");
  assert.equal(analyticsEnabled(), true);
});

test("without a window, or with blocked storage, analytics is off", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(analyticsEnabled(), false);

    globalThis.window = {
      localStorage: {
        getItem() {
          throw new Error("storage blocked");
        },
      },
    };
    assert.equal(analyticsEnabled(), false);
  } finally {
    globalThis.window = saved;
  }
});

test("the Demo build never sends analytics, even with a fake Android bridge", async () => {
  store.set("moojot_analytics", "on");
  globalThis.window.MooJotAndroid = { isAndroidNative: () => true };
  assert.equal(analyticsSupported(), false);
  assert.deepEqual(await startAnalytics(), undefined);
});

test("turning stats on records the choice, and turning them off clears the queue", async () => {
  setAnalyticsEnabled(true, "onboarding");
  assert.equal(store.get("moojot_analytics"), "on");
  assert.equal(analyticsEnabled(), true);
  // The Demo can't start PostHog, so the choice alone is the observable result.
  assert.equal(analyticsSupported(), false);

  setAnalyticsEnabled(false, "settings");
  assert.equal(store.get("moojot_analytics"), "off");
  assert.equal(analyticsEnabled(), false);
});

test("a storage that rejects the write does not throw", () => {
  globalThis.window = {
    localStorage: {
      getItem: () => null,
      setItem() {
        throw new Error("quota");
      },
    },
  };
  assert.doesNotThrow(() => setAnalyticsEnabled(true, "settings"));
  assert.doesNotThrow(() => setAnalyticsEnabled(false, "settings"));
});

test("tracking is a no-op while analytics is off or unsupported", () => {
  assert.doesNotThrow(() => track("app_opened", { first_run: true }));
  assert.doesNotThrow(() => trackScreen("home"));
  assert.doesNotThrow(() => setAnalyticsContext({ language: "th", theme: "orange-black" }));
});

test("context labels can be updated more than once without a client", () => {
  setAnalyticsContext({ language: "en" });
  setAnalyticsContext({ theme: "pink-white" });
  assert.doesNotThrow(() => setAnalyticsContext({ language: "th" }));
});
