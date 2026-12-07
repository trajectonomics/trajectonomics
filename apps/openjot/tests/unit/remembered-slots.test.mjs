import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LAST_RECORD_WALLET_KEY,
  lastRecordSlot,
  parseSlot,
  rememberLastRecordSlot,
  usableSlot,
} from "../../src/lib/rememberedSlots.ts";

function account(id, enabled) {
  return {
    id,
    nameEn: id,
    nameTh: id,
    kind: "bank",
    bankCode: null,
    color: "#000000",
    usesSharedAlbum: false,
    enabled,
  };
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test("parseSlot accepts a wallet, a pocket or Outside, and rejects anything else", () => {
  assert.deepEqual(parseSlot({ accountId: "kbank", pocketId: "p1" }), {
    accountId: "kbank",
    pocketId: "p1",
  });
  assert.deepEqual(parseSlot({ accountId: "kbank" }), { accountId: "kbank", pocketId: null });
  assert.deepEqual(parseSlot({ accountId: null, pocketId: null }), { accountId: null, pocketId: null });
  assert.equal(parseSlot({ pocketId: "p1" }), null);
  assert.equal(parseSlot({ accountId: 7 }), null);
  assert.equal(parseSlot({ accountId: "kbank", pocketId: 3 }), null);
  assert.equal(parseSlot("kbank"), null);
  assert.equal(parseSlot(null), null);
});

test("the last record wallet is written under its openjot key and read back", () => {
  const storage = memoryStorage();
  rememberLastRecordSlot({ accountId: "kbank", pocketId: null }, storage);
  assert.equal(storage.values.get(LAST_RECORD_WALLET_KEY), '{"accountId":"kbank","pocketId":null}');
  assert.deepEqual(lastRecordSlot(storage), { accountId: "kbank", pocketId: null });
});

test("an Outside or an unreadable last record wallet is no remembered wallet", () => {
  assert.equal(lastRecordSlot(memoryStorage({ [LAST_RECORD_WALLET_KEY]: '{"accountId":null}' })), null);
  assert.equal(lastRecordSlot(memoryStorage({ [LAST_RECORD_WALLET_KEY]: "not json" })), null);
  assert.equal(lastRecordSlot(memoryStorage()), null);
});

test("with no storage, reads find nothing and writes do nothing", () => {
  assert.equal(lastRecordSlot(null), null);
  assert.doesNotThrow(() => rememberLastRecordSlot({ accountId: "kbank", pocketId: null }, null));
});

test("a storage that throws is ignored, so the default still applies", () => {
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("full");
    },
  };
  assert.equal(lastRecordSlot(broken), null);
  assert.doesNotThrow(() => rememberLastRecordSlot({ accountId: "kbank", pocketId: null }, broken));
});

test("usableSlot keeps an enabled wallet and drops a gone pocket to the main slot", () => {
  const accounts = [account("kbank", true), account("scb", false)];
  const pockets = [{ id: "p1", accountId: "kbank", archived: false }];
  assert.deepEqual(usableSlot({ accountId: "kbank", pocketId: "p1" }, accounts, pockets), {
    accountId: "kbank",
    pocketId: "p1",
  });
  assert.deepEqual(usableSlot({ accountId: "kbank", pocketId: "gone" }, accounts, pockets), {
    accountId: "kbank",
    pocketId: null,
  });
  assert.deepEqual(usableSlot({ accountId: null, pocketId: null }, accounts, pockets), {
    accountId: null,
    pocketId: null,
  });
});

test("usableSlot refuses a wallet that is off or unknown", () => {
  const accounts = [account("scb", false)];
  assert.equal(usableSlot({ accountId: "scb", pocketId: null }, accounts, []), null);
  assert.equal(usableSlot({ accountId: "kbank", pocketId: null }, accounts, []), null);
});
