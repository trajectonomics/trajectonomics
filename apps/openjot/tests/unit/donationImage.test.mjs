import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLUR_LONG_EDGE,
  IMAGE_MAX_BYTES,
  OUTPUT_MAX_LONG_EDGE,
  blobToBase64,
  blurDonationImage,
  blurLongEdge,
  outputLongEdge,
} from "../../src/lib/donationImage.ts";

test("the picture is crushed to 48 px, then drawn up to min(720, the original)", () => {
  assert.equal(BLUR_LONG_EDGE, 48);
  assert.equal(OUTPUT_MAX_LONG_EDGE, 720);
  assert.equal(blurLongEdge(4000), 48);
  assert.equal(outputLongEdge(4000), 720);

  assert.equal(blurLongEdge(500), 48);
  assert.equal(outputLongEdge(500), 500);

  assert.equal(blurLongEdge(2000), 48);
  assert.equal(outputLongEdge(2000), 720);

  // A picture smaller than the blur edge is never enlarged on the first pass.
  assert.equal(blurLongEdge(20), 20);
  assert.equal(outputLongEdge(20), 20);
  assert.equal(blurLongEdge(1), 1);
  assert.equal(outputLongEdge(1), 1);
});

function fakeImage(width, height, { fail = false } = {}) {
  return class {
    naturalWidth = width;
    naturalHeight = height;
    onload = null;
    onerror = null;
    set src(_value) {
      queueMicrotask(() => {
        if (fail) this.onerror?.(new Error("broken"));
        else this.onload?.();
      });
    }
  };
}

/** A document whose canvases answer in order, and whose output encoder returns the given sizes. */
function installCanvasDom({ contexts, encodedSizes = [], encodedType = null }) {
  const canvases = [];
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      let contextIndex = null;
      const canvas = {
        width: 0,
        height: 0,
        getContext(type) {
          assert.equal(type, "2d");
          contextIndex = canvases.length === 0 ? 0 : 1;
          return contexts[canvas.index];
        },
        toBlob(callback, type, quality) {
          assert.equal(type, "image/jpeg");
          const size = encodedSizes[canvas.encodeIndex];
          canvas.encodeIndex += 1;
          if (size === null) {
            callback(null);
            return;
          }
          if (size === undefined) {
            callback(new Blob(["x"], { type: "image/jpeg" }));
            return;
          }
          const bytes = new Uint8Array(size);
          bytes[0] = Math.round(quality * 10);
          callback(new Blob([bytes], { type: encodedType ?? "image/jpeg" }));
        },
      };
      Object.defineProperty(canvas, "index", { value: canvases.length });
      canvas.encodeIndex = 0;
      canvases.push(canvas);
      return canvas;
    },
  };
  return canvases;
}

function recordContext(drawn) {
  return {
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    drawImage(image, x, y, width, height) {
      drawn.push({ image, x, y, width, height });
    },
  };
}

test("the blurred preview draws a 48px crush back up to at most 720px", async () => {
  const drawn = [];
  const canvases = installCanvasDom({
    contexts: [recordContext(drawn), recordContext(drawn)],
    encodedSizes: [2000],
  });
  globalThis.Image = fakeImage(800, 600);
  globalThis.URL.createObjectURL = (blob) => `blob:${blob.size}`;

  const result = await blurDonationImage("abc");
  assert.deepEqual(
    canvases.map((canvas) => [canvas.width, canvas.height]),
    [
      [48, 36],
      [720, 540],
    ],
  );
  assert.equal(drawn[0].width, 48);
  assert.equal(drawn[1].width, 720);
  assert.equal(drawn[1].height, 540);
  assert.ok(drawn[1].height === 540);
  assert.equal(result.url, "blob:2000");
  assert.equal(result.blob.size, 2000);
  assert.equal(drawn[1].image, canvases[0]);
});

test("a data URL is accepted as it is, a bare base64 gets the JPEG prefix", async () => {
  const sources = [];
  class CapturingImage extends fakeImage(100, 100) {
    set src(value) {
      sources.push(value);
      super.src = value;
    }
  }
  globalThis.Image = CapturingImage;
  globalThis.URL.createObjectURL = () => "blob:10";
  installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [10],
  });
  await blurDonationImage("abc");
  installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [10],
  });
  await blurDonationImage("data:image/jpeg;base64,abc");
  assert.deepEqual(sources, ["data:image/jpeg;base64,abc", "data:image/jpeg;base64,abc"]);
});

test("a picture over the cap is retried at the lower quality", async () => {
  installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [IMAGE_MAX_BYTES + 1, 4000],
  });
  globalThis.Image = fakeImage(400, 300);
  globalThis.URL.createObjectURL = () => "blob:4000";
  const result = await blurDonationImage("abc");
  assert.equal(result.blob.size, 4000);
});

test("a picture still over the cap at the lower quality is not sent", async () => {
  installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [IMAGE_MAX_BYTES + 1, IMAGE_MAX_BYTES + 1],
  });
  globalThis.Image = fakeImage(400, 300);
  assert.equal(await blurDonationImage("abc"), null);
});

test("an encoder that produces nothing leaves no preview", async () => {
  installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [null],
  });
  globalThis.Image = fakeImage(400, 300);
  assert.equal(await blurDonationImage("abc"), null);
});

test("a canvas without a 2d context leaves no preview", async () => {
  installCanvasDom({ contexts: [null] });
  globalThis.Image = fakeImage(400, 300);
  assert.equal(await blurDonationImage("abc"), null);
});

test("a picture that cannot load rejects, so the caller can skip the image", async () => {
  globalThis.Image = fakeImage(400, 300, { fail: true });
  await assert.rejects(() => blurDonationImage("abc"), /donation_image/);
});

test("a zero-sized picture still produces at least one pixel", async () => {
  const canvases = installCanvasDom({
    contexts: [recordContext([]), recordContext([])],
    encodedSizes: [10],
  });
  globalThis.Image = fakeImage(0, 0);
  globalThis.URL.createObjectURL = () => "blob:10";
  const result = await blurDonationImage("abc");
  assert.deepEqual(
    canvases.map((canvas) => [canvas.width, canvas.height]),
    [
      [1, 1],
      [1, 1],
    ],
  );
  assert.equal(result.blob.size, 10);
});

test("the exact bytes of a blob are base64 for the command", async () => {
  assert.equal(await blobToBase64(new Blob(["hi"])), "aGk=");
  assert.equal(await blobToBase64(new Blob([])), "");

  const bytes = new Uint8Array(40_000);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251;
  assert.equal(
    await blobToBase64(new Blob([bytes])),
    Buffer.from(bytes).toString("base64"),
  );
});
