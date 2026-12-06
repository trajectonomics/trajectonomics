import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { canPickPhoto, photoSrc, pickPhoto, prunePhotos } from "../../src/lib/photos.ts";

/** A stand-in for the WebView's window: events plus the Android bridge. */
function fakeWindow(bridge) {
  const target = new EventTarget();
  target.MooJotAndroid = bridge;
  return target;
}

const realWindow = globalThis.window;

afterEach(() => {
  if (realWindow === undefined) delete globalThis.window;
  else globalThis.window = realWindow;
});

test("the bridge decides whether a photo can be picked", () => {
  delete globalThis.window;
  assert.equal(canPickPhoto(), false);
  globalThis.window = fakeWindow({});
  assert.equal(canPickPhoto(), false);
  globalThis.window = fakeWindow({ pickPhoto() {} });
  assert.equal(canPickPhoto(), true);
});

test("a photo is read once per path and an unreadable one is null", () => {
  let reads = 0;
  globalThis.window = fakeWindow({
    readPhotoDataUrl(path) {
      reads += 1;
      return path === "photos/ann.jpg" ? "data:image/jpeg;base64,AAAA" : "";
    },
  });

  assert.equal(photoSrc(null), null);
  assert.equal(photoSrc(""), null);
  assert.equal(photoSrc("photos/ann.jpg"), "data:image/jpeg;base64,AAAA");
  assert.equal(photoSrc("photos/ann.jpg"), "data:image/jpeg;base64,AAAA");
  assert.equal(reads, 1, "the second draw comes from the cache");
  assert.equal(photoSrc("photos/gone.jpg"), null);
  assert.equal(reads, 2);
});

test("without a bridge a path has no source and nothing is pruned", () => {
  globalThis.window = fakeWindow({});
  assert.equal(photoSrc("photos/ann.jpg"), null);
  prunePhotos(["photos/ann.jpg"]);
});

test("a pick answers only for its own purpose, and a cancel is null", async () => {
  const calls = [];
  globalThis.window = fakeWindow({
    pickPhoto(purpose) {
      calls.push(purpose);
    },
  });

  const picked = pickPhoto("debt", 1000);
  assert.deepEqual(calls, ["debt"]);
  // A person's avatar answered first must not settle the debt pick.
  globalThis.window.dispatchEvent(
    new CustomEvent("moojot:photo-picked", {
      detail: { purpose: "person", path: "photos/person.jpg" },
    }),
  );
  globalThis.window.dispatchEvent(
    new CustomEvent("moojot:photo-picked", {
      detail: { purpose: "debt", path: "photos/bill.jpg" },
    }),
  );
  assert.equal(await picked, "photos/bill.jpg");

  const cancelled = pickPhoto("person", 1000);
  globalThis.window.dispatchEvent(
    new CustomEvent("moojot:photo-pick-ended", { detail: { purpose: "person" } }),
  );
  assert.equal(await cancelled, null);

  const timedOut = pickPhoto("person", 10);
  assert.equal(await timedOut, null);
});

test("pruning sends the paths the database still uses", () => {
  const seen = [];
  globalThis.window = fakeWindow({
    prunePhotos(keepJson) {
      seen.push(JSON.parse(keepJson));
    },
  });
  prunePhotos(["photos/ann.jpg", "photos/bill.jpg"]);
  assert.deepEqual(seen, [["photos/ann.jpg", "photos/bill.jpg"]]);
});
