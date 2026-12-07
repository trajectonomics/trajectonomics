import { test } from "node:test";
import assert from "node:assert/strict";
import { uuidV7 } from "../../src/lib/uuid.ts";

const SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("a UUIDv7 has the version nibble 7 and the RFC 4122 variant", () => {
  for (let i = 0; i < 50; i++) {
    assert.match(uuidV7(), SHAPE);
  }
});

test("the first 48 bits are the milliseconds, big-endian", () => {
  const id = uuidV7(0x0123_4567_89ab, () => new Uint8Array(16));
  assert.equal(id.slice(0, 13), "01234567-89ab");
  assert.equal(id, "01234567-89ab-7000-8000-000000000000");
});

test("the rest of the id is the random bytes, with only the version and variant bits set", () => {
  const id = uuidV7(0, (bytes) => bytes.fill(0xff));
  assert.equal(id, "00000000-0000-7fff-bfff-ffffffffffff");
});

test("ids made later sort after earlier ones", () => {
  const random = (bytes) => bytes.fill(0);
  const earlier = uuidV7(1_700_000_000_000, random);
  const later = uuidV7(1_700_000_000_001, random);
  const muchLater = uuidV7(1_800_000_000_000, random);
  assert.ok(earlier < later);
  assert.ok(later < muchLater);
});

test("the default clock and random source make a well-formed id", () => {
  const before = Date.now();
  const id = uuidV7();
  const after = Date.now();
  assert.match(id, SHAPE);
  const ms = Number.parseInt(id.replace(/-/g, "").slice(0, 12), 16);
  assert.ok(ms >= before && ms <= after);
});

test("a timestamp outside the 48-bit range is refused", () => {
  assert.throws(() => uuidV7(-1), RangeError);
  assert.throws(() => uuidV7(2 ** 48), RangeError);
  assert.throws(() => uuidV7(1.5), RangeError);
});
