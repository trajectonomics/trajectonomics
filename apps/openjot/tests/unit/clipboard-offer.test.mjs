import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lastOfferedClipboard,
  offerFromClipboard,
  rememberOfferedClipboard,
} from "../../src/lib/clipboardOffer.ts";

const NONE = { current: 0, lastSeen: null };

test("a Thai bank copy with a baht sign and commas is offered as a plain amount", () => {
  assert.equal(offerFromClipboard("฿13,800", NONE), "13800");
  assert.equal(offerFromClipboard("13,800.50 บาท", NONE), "13800.50");
  assert.equal(offerFromClipboard("THB 250", NONE), "250");
  assert.equal(offerFromClipboard("  250  ", NONE), "250");
});

test("text that holds no positive amount is not offered", () => {
  assert.equal(offerFromClipboard("", NONE), null);
  assert.equal(offerFromClipboard("Thanks for banking with us", NONE), null);
  assert.equal(offerFromClipboard("-50", NONE), null);
  assert.equal(offerFromClipboard("0", NONE), null);
  assert.equal(offerFromClipboard("0.00", NONE), null);
  assert.equal(offerFromClipboard("0.009", NONE), null);
  assert.equal(offerFromClipboard("12345678901", NONE), null);
});

test("a copy that is more than an amount, or looks like a phone or account number, is not offered", () => {
  assert.equal(offerFromClipboard("Transferred ฿1,234.56 to Mali", NONE), null);
  assert.equal(offerFromClipboard("0812345678", NONE), null);
  assert.equal(offerFromClipboard("1234567890", NONE), null);
  assert.equal(offerFromClipboard("123-4-56789-0", NONE), null);
  assert.equal(offerFromClipboard("1,234.567", NONE), null);
  assert.equal(offerFromClipboard("12,34", NONE), null);
  assert.equal(offerFromClipboard("999,999,999.99", NONE), "999999999.99");
});

test("the value already on the pad is not offered again", () => {
  assert.equal(offerFromClipboard("฿13,800", { current: 1380000, lastSeen: null }), null);
  assert.equal(offerFromClipboard("13800.5", { current: 1380000, lastSeen: null }), "13800.5");
});

test("a copy already offered this session is not offered again", () => {
  assert.equal(offerFromClipboard("฿13,800", { current: 0, lastSeen: "฿13,800" }), null);
  assert.equal(offerFromClipboard("฿13,800", { current: 0, lastSeen: "฿900" }), "13800");
});

test("the last offered copy is remembered for the session", () => {
  assert.equal(lastOfferedClipboard(), null);
  rememberOfferedClipboard("฿13,800");
  assert.equal(lastOfferedClipboard(), "฿13,800");
  assert.equal(offerFromClipboard("฿13,800", { current: 0, lastSeen: lastOfferedClipboard() }), null);
});
