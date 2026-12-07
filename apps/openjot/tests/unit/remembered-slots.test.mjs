import { test } from "node:test";
import assert from "node:assert/strict";
import {
  enabledSlot,
  HOLDING_PAY_FROM_KEY,
  holdingPayFrom,
  LAST_RECORD_WALLET_KEY,
  LAST_TRANSFER_KEY,
  lastPaybackSlot,
  lastRecordSlot,
  lastTransferPair,
  newHoldingId,
  PAYBACK_WALLETS_KEY,
  parseSlot,
  rememberHoldingPayFrom,
  rememberLastRecordSlot,
  rememberLastTransferPair,
  rememberPaybackSlot,
  usableSlot,
  usableTransfer,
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

test("the payback wallet is remembered per person, and the last save wins", () => {
  const storage = memoryStorage();
  rememberPaybackSlot("p-ann", { accountId: "kbank", pocketId: "p1" }, storage);
  rememberPaybackSlot("p-ben", { accountId: "scb", pocketId: null }, storage);
  rememberPaybackSlot("p-ann", { accountId: "cash", pocketId: null }, storage);
  assert.equal(
    storage.values.get(PAYBACK_WALLETS_KEY),
    '{"p-ann":{"accountId":"cash","pocketId":null},"p-ben":{"accountId":"scb","pocketId":null}}',
  );
  assert.deepEqual(lastPaybackSlot("p-ann", storage), { accountId: "cash", pocketId: null });
  assert.deepEqual(lastPaybackSlot("p-ben", storage), { accountId: "scb", pocketId: null });
  assert.equal(lastPaybackSlot("p-cy", storage), null);
});

test("a payback map that is not an object, or holds bad entries, remembers only the good ones", () => {
  assert.equal(lastPaybackSlot("p-ann", memoryStorage({ [PAYBACK_WALLETS_KEY]: "[1,2]" })), null);
  assert.equal(lastPaybackSlot("p-ann", memoryStorage({ [PAYBACK_WALLETS_KEY]: "null" })), null);
  const storage = memoryStorage({
    [PAYBACK_WALLETS_KEY]: '{"p-ann":{"accountId":7},"p-ben":{"accountId":"scb","pocketId":null}}',
  });
  assert.equal(lastPaybackSlot("p-ann", storage), null);
  assert.deepEqual(lastPaybackSlot("p-ben", storage), { accountId: "scb", pocketId: null });
  rememberPaybackSlot("p-cy", { accountId: "kbank", pocketId: null }, storage);
  assert.equal(lastPaybackSlot("p-ann", storage), null);
});

test("a person id that is an object property name is not a remembered payback", () => {
  assert.equal(lastPaybackSlot("constructor", memoryStorage()), null);
  assert.equal(lastPaybackSlot("toString", null), null);
});

test("a payback wallet that is off is not used, and Outside always is", () => {
  const accounts = [account("kbank", true), account("scb", false)];
  assert.deepEqual(enabledSlot({ accountId: "kbank", pocketId: "p1" }, accounts), {
    accountId: "kbank",
    pocketId: "p1",
  });
  assert.equal(enabledSlot({ accountId: "scb", pocketId: null }, accounts), null);
  assert.equal(enabledSlot({ accountId: "gone", pocketId: null }, accounts), null);
  assert.deepEqual(enabledSlot({ accountId: null, pocketId: null }, accounts), {
    accountId: null,
    pocketId: null,
  });
  assert.equal(enabledSlot(null, accounts), null);
});

test("the last transfer pair round-trips, and a pair with a side missing is no pair", () => {
  const storage = memoryStorage();
  const pair = { from: { accountId: "kbank", pocketId: null }, to: { accountId: "scb", pocketId: "p1" } };
  rememberLastTransferPair(pair, storage);
  assert.equal(
    storage.values.get(LAST_TRANSFER_KEY),
    '{"from":{"accountId":"kbank","pocketId":null},"to":{"accountId":"scb","pocketId":"p1"}}',
  );
  assert.deepEqual(lastTransferPair(storage), pair);
  assert.equal(lastTransferPair(memoryStorage({ [LAST_TRANSFER_KEY]: '{"from":{"accountId":"kbank"}}' })), null);
  assert.equal(lastTransferPair(memoryStorage({ [LAST_TRANSFER_KEY]: "7" })), null);
  assert.equal(lastTransferPair(null), null);
});

test("the pay-from wallet is remembered per holding, and Outside is remembered too", () => {
  const storage = memoryStorage();
  rememberHoldingPayFrom("h-fund", { accountId: "kbank", pocketId: null }, storage);
  rememberHoldingPayFrom("h-gold", { accountId: null, pocketId: null }, storage);
  assert.equal(storage.values.has(HOLDING_PAY_FROM_KEY), true);
  assert.deepEqual(holdingPayFrom("h-fund", storage), { accountId: "kbank", pocketId: null });
  assert.deepEqual(holdingPayFrom("h-gold", storage), { accountId: null, pocketId: null });
  assert.equal(holdingPayFrom("h-none", storage), null);
  assert.equal(holdingPayFrom("constructor", storage), null);
});

test("a transfer pair is usable when both wallets are on and its pockets are still there", () => {
  const accounts = [account("kbank", true), account("scb", true)];
  const pockets = [{ id: "p1", accountId: "scb", archived: false }];
  const pair = { from: { accountId: "kbank", pocketId: null }, to: { accountId: "scb", pocketId: "p1" } };
  assert.deepEqual(usableTransfer(pair, accounts, pockets), pair);
});

test("a transfer pair is not used when a wallet is off, a pocket is gone, a side is Outside, or both sides are one slot", () => {
  const accounts = [account("kbank", true), account("scb", false)];
  const live = [{ id: "p1", accountId: "kbank", archived: false }];
  const withScb = { from: { accountId: "kbank", pocketId: null }, to: { accountId: "scb", pocketId: null } };
  assert.equal(usableTransfer(withScb, accounts, live), null);
  const goneTo = { from: { accountId: "kbank", pocketId: null }, to: { accountId: "kbank", pocketId: "gone" } };
  assert.equal(usableTransfer(goneTo, accounts, live), null);
  const outside = { from: { accountId: null, pocketId: null }, to: { accountId: "kbank", pocketId: null } };
  assert.equal(usableTransfer(outside, accounts, live), null);
  const same = { from: { accountId: "kbank", pocketId: "p1" }, to: { accountId: "kbank", pocketId: "p1" } };
  assert.equal(usableTransfer(same, accounts, live), null);
});

test("a new holding is found by its wallet and its name, ignoring case and spaces", () => {
  const wallets = [
    { holdings: [{ id: "h-old", accountId: "bitkub", name: "Bitcoin" }] },
    { holdings: [{ id: "h-new", accountId: "scb", name: " Gold Bar " }] },
  ];
  assert.equal(newHoldingId(wallets, { accountId: "scb", name: "gold bar" }), "h-new");
  assert.equal(newHoldingId(wallets, { accountId: "bitkub", name: "Gold Bar" }), null);
  assert.equal(newHoldingId([], { accountId: "scb", name: "Gold Bar" }), null);
});
