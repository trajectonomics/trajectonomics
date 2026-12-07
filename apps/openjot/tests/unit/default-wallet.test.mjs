import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultRecordAccountId, defaultRecordSlot } from "../../src/lib/defaultWallet.ts";

function account(id, enabled, kind = "bank") {
  return {
    id,
    nameEn: id,
    nameTh: id,
    kind,
    bankCode: null,
    color: "#000000",
    usesSharedAlbum: false,
    enabled,
  };
}

test("Cash is the default while it is a wallet", () => {
  assert.equal(defaultRecordAccountId([account("kbank", true), account("cash", true)]), "cash");
});

test("a disabled Cash falls through to the first wallet that is not an investment app", () => {
  const accounts = [
    account("cash", false, "cash"),
    account("kbank", true),
    account("scb", true),
  ];
  assert.equal(defaultRecordAccountId(accounts), "kbank");
});

test("investment apps are never the default wallet", () => {
  assert.equal(defaultRecordAccountId([account("bitkub", true, "invest")]), "cash");
});

test("no wallet at all still starts on Cash", () => {
  assert.equal(defaultRecordAccountId([]), "cash");
  assert.equal(defaultRecordAccountId([account("cash", false, "cash")]), "cash");
});

const pocket = (id, accountId, archived = false) => ({ id, accountId, archived });

test("a new record starts on the last wallet used, not Cash", () => {
  const accounts = [account("cash", true, "cash"), account("kbank", true)];
  const last = { accountId: "kbank", pocketId: null };
  assert.deepEqual(defaultRecordSlot(accounts, last, []), { accountId: "kbank", pocketId: null });
});

test("the last pocket used is the default, while it still exists", () => {
  const accounts = [account("cash", true, "cash"), account("kbank", true)];
  const last = { accountId: "kbank", pocketId: "p-save" };
  assert.deepEqual(defaultRecordSlot(accounts, last, [pocket("p-save", "kbank")]), {
    accountId: "kbank",
    pocketId: "p-save",
  });
});

test("a last pocket that is gone or archived falls back to the wallet's main slot", () => {
  const accounts = [account("kbank", true)];
  const last = { accountId: "kbank", pocketId: "p-save" };
  assert.deepEqual(defaultRecordSlot(accounts, last, []), { accountId: "kbank", pocketId: null });
  assert.deepEqual(defaultRecordSlot(accounts, last, [pocket("p-save", "kbank", true)]), {
    accountId: "kbank",
    pocketId: null,
  });
});

test("a pocket that belongs to another wallet is not the last pocket used", () => {
  const accounts = [account("kbank", true), account("scb", true)];
  const last = { accountId: "kbank", pocketId: "p-save" };
  assert.deepEqual(defaultRecordSlot(accounts, last, [pocket("p-save", "scb")]), {
    accountId: "kbank",
    pocketId: null,
  });
});

test("a last wallet that is off, or an investment app, falls back to today's rule", () => {
  const accounts = [
    account("cash", true, "cash"),
    account("kbank", false),
    account("bitkub", true, "invest"),
  ];
  const fallback = { accountId: "cash", pocketId: null };
  assert.deepEqual(defaultRecordSlot(accounts, { accountId: "kbank", pocketId: null }, []), fallback);
  assert.deepEqual(defaultRecordSlot(accounts, { accountId: "bitkub", pocketId: null }, []), fallback);
});

test("a last card used is not the default, as a card is a debt and not where money starts", () => {
  const accounts = [account("cash", true, "cash"), account("card_ktc", true, "card")];
  const last = { accountId: "card_ktc", pocketId: null };
  assert.deepEqual(defaultRecordSlot(accounts, last, []), { accountId: "cash", pocketId: null });
});

test("no remembered wallet, or a remembered Outside, gives today's default", () => {
  const accounts = [account("cash", true, "cash"), account("kbank", true)];
  const fallback = { accountId: "cash", pocketId: null };
  assert.deepEqual(defaultRecordSlot(accounts, null, []), fallback);
  assert.deepEqual(defaultRecordSlot(accounts, { accountId: null, pocketId: null }, []), fallback);
});
