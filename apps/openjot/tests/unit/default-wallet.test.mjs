import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultRecordAccountId } from "../../src/lib/defaultWallet.ts";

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
