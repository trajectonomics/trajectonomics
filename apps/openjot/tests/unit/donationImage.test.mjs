import { test } from "node:test";
import assert from "node:assert/strict";
import { blurLongEdge, outputLongEdge } from "../../src/lib/donationImage.ts";

test("the picture is crushed to 48 px, then drawn up to min(720, the original)", () => {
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
