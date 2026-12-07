import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APP_UPDATE_EVENT,
  UPDATE_DISMISSED_KEY,
  completeAppUpdate,
  parseAppUpdateState,
  readAppUpdateState,
  readDismissedVersion,
  showUpdateCard,
  startAppUpdate,
  writeDismissedVersion,
} from "../../src/lib/appUpdate.ts";

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    dump: () => Object.fromEntries(map),
  };
}

const throwing = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
};

/** Runs `body` with a fake `window.MooJotAndroid` bridge, then removes the window again. */
function withBridge(bridge, body) {
  globalThis.window = { MooJotAndroid: bridge };
  try {
    return body();
  } finally {
    delete globalThis.window;
  }
}

test("the native state reads as each of the four states, with its version and progress", () => {
  assert.deepEqual(parseAppUpdateState('{"state":"none"}'), { state: "none" });
  assert.deepEqual(parseAppUpdateState('{"state":"available","versionCode":1011000}'), {
    state: "available",
    versionCode: 1011000,
  });
  assert.deepEqual(parseAppUpdateState('{"state":"downloading","versionCode":1011000,"progress":0.42}'), {
    state: "downloading",
    versionCode: 1011000,
    progress: 0.42,
  });
  assert.deepEqual(parseAppUpdateState('{"state":"downloading","versionCode":1011000}'), {
    state: "downloading",
    versionCode: 1011000,
    progress: null,
  });
  assert.deepEqual(parseAppUpdateState('{"state":"downloaded","versionCode":1011000}'), {
    state: "downloaded",
    versionCode: 1011000,
  });
});

test("malformed native state reads as none, never as an update", () => {
  const malformed = [
    null,
    undefined,
    "",
    "not json",
    "null",
    "[]",
    "42",
    '"available"',
    '{"state":"weird","versionCode":3}',
    '{"versionCode":3}',
    '{"state":"available"}',
    '{"state":"available","versionCode":0}',
    '{"state":"available","versionCode":-4}',
    '{"state":"available","versionCode":1.5}',
    '{"state":"available","versionCode":"7"}',
    '{"state":"downloaded","versionCode":null}',
    '{"state":"downloading"}',
  ];
  for (const raw of malformed) {
    assert.deepEqual(parseAppUpdateState(raw), { state: "none" }, String(raw));
  }
});

test("download progress is kept within 0 to 1 and is null when it is not a number", () => {
  const withProgress = (progress) =>
    parseAppUpdateState(
      JSON.stringify({ state: "downloading", versionCode: 9, progress }),
    );
  assert.equal(withProgress(1.7).progress, 1);
  assert.equal(withProgress(-0.3).progress, 0);
  assert.equal(withProgress(0).progress, 0);
  assert.equal(withProgress("half").progress, null);
  assert.equal(withProgress(null).progress, null);
});

test("an available update shows only for a version newer than the dismissed one", () => {
  const available = { state: "available", versionCode: 5 };
  assert.equal(showUpdateCard(available, 0), true, "nothing dismissed");
  assert.equal(showUpdateCard(available, 4), true, "dismissed an older version");
  assert.equal(showUpdateCard(available, 5), false, "dismissed this version");
  assert.equal(showUpdateCard(available, 6), false, "dismissed a newer version");
});

test("a download in progress and a finished one show whatever was dismissed", () => {
  const downloading = { state: "downloading", versionCode: 5, progress: null };
  const downloaded = { state: "downloaded", versionCode: 5 };
  for (const dismissed of [0, 5, 99]) {
    assert.equal(showUpdateCard(downloading, dismissed), true, `downloading after ${dismissed}`);
    assert.equal(showUpdateCard(downloaded, dismissed), true, `downloaded after ${dismissed}`);
  }
  assert.equal(showUpdateCard({ state: "none" }, 0), false);
});

test("the dismissed version is read back, and a missing or bad value reads as none", () => {
  assert.equal(readDismissedVersion(memory({ [UPDATE_DISMISSED_KEY]: "7" })), 7);
  for (const raw of ["", "abc", "-3", "0", "1.5"]) {
    assert.equal(readDismissedVersion(memory({ [UPDATE_DISMISSED_KEY]: raw })), 0, raw);
  }
  assert.equal(readDismissedVersion(memory()), 0);
  assert.equal(readDismissedVersion(null), 0);
  assert.equal(readDismissedVersion(undefined), 0);
  assert.equal(readDismissedVersion(throwing), 0);
});

test("a write stores a positive version and round-trips, and a bad version is not written", () => {
  const saved = memory();
  writeDismissedVersion(saved, 1011000);
  assert.equal(readDismissedVersion(saved), 1011000);
  assert.equal(saved.dump()[UPDATE_DISMISSED_KEY], "1011000");
  for (const bad of [0, -1, 1.5, Number.NaN]) {
    const store = memory({ [UPDATE_DISMISSED_KEY]: "3" });
    writeDismissedVersion(store, bad);
    assert.equal(readDismissedVersion(store), 3, String(bad));
  }
});

test("blocked storage never throws on a write", () => {
  assert.doesNotThrow(() => writeDismissedVersion(throwing, 4));
  assert.doesNotThrow(() => writeDismissedVersion(null, 4));
  assert.doesNotThrow(() => writeDismissedVersion(undefined, 4));
});

test("without the Android bridge the state is none and the actions do nothing", () => {
  assert.deepEqual(readAppUpdateState(), { state: "none" });
  assert.doesNotThrow(() => startAppUpdate());
  assert.doesNotThrow(() => completeAppUpdate());
});

test("the bridge's state is read through the same parse, and a throwing bridge reads as none", () => {
  withBridge({ updateState: () => '{"state":"available","versionCode":12}' }, () => {
    assert.deepEqual(readAppUpdateState(), { state: "available", versionCode: 12 });
  });
  withBridge({ updateState: () => "{broken" }, () => {
    assert.deepEqual(readAppUpdateState(), { state: "none" });
  });
  withBridge(
    {
      updateState: () => {
        throw new Error("bridge gone");
      },
    },
    () => {
      assert.deepEqual(readAppUpdateState(), { state: "none" });
    },
  );
});

test("the start and restart actions call the bridge, and a throwing bridge does not reach the page", () => {
  const calls = [];
  withBridge(
    {
      startUpdate: () => calls.push("start"),
      completeUpdate: () => calls.push("complete"),
    },
    () => {
      startAppUpdate();
      completeAppUpdate();
    },
  );
  assert.deepEqual(calls, ["start", "complete"]);
  withBridge(
    {
      startUpdate: () => {
        throw new Error("no play");
      },
      completeUpdate: () => {
        throw new Error("no play");
      },
    },
    () => {
      assert.doesNotThrow(() => startAppUpdate());
      assert.doesNotThrow(() => completeAppUpdate());
    },
  );
});

test("the native event name matches the one the Android side sends", () => {
  assert.equal(APP_UPDATE_EVENT, "moojot:update-state");
});
