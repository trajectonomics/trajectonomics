import { test } from "node:test";
import assert from "node:assert/strict";
import { transferRoute } from "../../src/lib/transferRoute.ts";

const account = (id, nameEn, nameTh, color) => ({
  id,
  nameEn,
  nameTh,
  kind: "bank",
  bankCode: null,
  color,
  usesSharedAlbum: false,
  enabled: true,
});

const pocket = (id, accountId, name, icon = null, color = null) => ({
  id,
  accountId,
  name,
  sortOrder: 1,
  archived: false,
  icon,
  color,
  balanceSatang: null,
  checkedAt: null,
});

const kbank = account("kbank", "K PLUS", "กสิกรไทย", "#138f2d");
const scb = account("scb", "SCB", "ไทยพาณิชย์", "#4e2e7f");
const accounts = [kbank, scb];
const pockets = [
  pocket("pocket-kbank-savings", "kbank", "Savings", "trending-up", "#22c55e"),
  pocket("pocket-scb-rent", "scb", "Rent", "home", "#3b82f6"),
];

const record = (fields) => ({
  accountId: null,
  pocketId: null,
  toAccountId: null,
  toPocketId: null,
  payeeRaw: null,
  note: null,
  ...fields,
});

test("the main slot draws only the wallet badge", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "scb" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.pocket, null);
  assert.equal(route.from.name, "K PLUS");
  assert.equal(route.to.account.id, "scb");
  assert.equal(route.to.pocket, null);
  assert.equal(route.to.name, "SCB");
});

test("a pocket draws its own icon disc on its side only", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "kbank", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.pocket, null);
  assert.deepEqual(route.to.pocket, {
    id: "pocket-kbank-savings",
    name: "Savings",
    icon: "trending-up",
    color: "#22c55e",
  });
  assert.equal(route.to.name, "K PLUS · Savings");
});

test("the same wallet on both sides still draws both pairs", () => {
  const route = transferRoute(
    record({
      accountId: "kbank",
      pocketId: "pocket-kbank-savings",
      toAccountId: "kbank",
      toPocketId: "pocket-scb-rent",
    }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.pocket.id, "pocket-kbank-savings");
  assert.equal(route.to.account.id, "kbank");
  // A pocket of another wallet cannot belong to this side.
  assert.equal(route.to.pocket, null);
});

test("a pocket to another wallet's main slot keeps both badges and one disc", () => {
  const route = transferRoute(
    record({ accountId: "kbank", pocketId: "pocket-kbank-savings", toAccountId: "scb" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.pocket.id, "pocket-kbank-savings");
  assert.equal(route.to.account.id, "scb");
  assert.equal(route.to.pocket, null);
});

test("a side with no wallet shows the record's text instead of icons", () => {
  const route = transferRoute(
    record({ accountId: "kbank", payeeRaw: "Somchai's account" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.to.account, null);
  assert.equal(route.to.pocket, null);
  assert.equal(route.to.name, "Somchai's account");
});

test("an account id the app does not know falls back to the text too", () => {
  const route = transferRoute(
    record({ accountId: "gone", toAccountId: "kbank", note: "From a closed wallet" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.from.account, null);
  assert.equal(route.from.name, "From a closed wallet");
  assert.equal(route.to.account.id, "kbank");
});

test("a transfer with no text at all names the unknown side Outside", () => {
  const route = transferRoute(record({ accountId: "kbank" }), accounts, pockets, "en", "Outside");
  assert.equal(route.to.account, null);
  assert.equal(route.to.name, "Outside");
});

test("Thai names and the Thai pocket name", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "kbank", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    "th",
    "ภายนอก",
  );
  assert.equal(route.from.name, "กสิกรไทย");
  assert.equal(route.to.name, "กสิกรไทย · Savings");
});

test("a pocket id from another wallet draws no disc", () => {
  const route = transferRoute(
    record({ toAccountId: "scb", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    "en",
    "Outside",
  );
  assert.equal(route.to.account.id, "scb");
  assert.equal(route.to.pocket, null);
  assert.equal(route.to.name, "SCB");
});

test("a pocket without a style follows its wallet's colour", () => {
  const plainPocket = pocket("pocket-scb-savings", "scb", "Savings");
  const route = transferRoute(
    record({ toAccountId: "scb", toPocketId: "pocket-scb-savings" }),
    accounts,
    [plainPocket],
    "en",
    "Outside",
  );
  assert.equal(route.to.pocket.color, scb.color);
  assert.equal(route.to.pocket.icon, "wallet");
});
