import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { pickContact } from "../../src/lib/contacts.ts";

/** A stand-in for the WebView's window whose picker answers with one contact. */
function pickerAnswering(detail) {
  const target = new EventTarget();
  target.MooJotAndroid = {
    pickContact() {
      setTimeout(() => target.dispatchEvent(new CustomEvent("moojot:contact-picked", { detail })), 0);
    },
  };
  return target;
}

const realWindow = globalThis.window;

afterEach(() => {
  if (realWindow === undefined) delete globalThis.window;
  else globalThis.window = realWindow;
});

test("a picked number keeps only what the engine accepts, so the Person still saves", async () => {
  globalThis.window = pickerAnswering({
    name: " Ann ",
    lookupKey: "k1",
    phone: "+66 (81) 234.5678 #12,,9",
    photoPath: "photos/ann.jpg",
  });
  const picked = await pickContact(1000);
  assert.deepEqual(picked, {
    name: "Ann",
    lookupKey: "k1",
    phone: "+66 (81) 2345678 129",
    photoPath: "photos/ann.jpg",
  });
});

test("a number with nothing the engine accepts becomes no number, and a long one is cut to 32", async () => {
  globalThis.window = pickerAnswering({ name: "Ben", lookupKey: "", phone: "*#.", photoPath: "" });
  const none = await pickContact(1000);
  assert.equal(none?.phone, null);
  assert.equal(none?.photoPath, null);

  globalThis.window = pickerAnswering({ name: "Ben", lookupKey: "", phone: "1".repeat(40), photoPath: "" });
  const long = await pickContact(1000);
  assert.equal(long?.phone, "1".repeat(32));
});
