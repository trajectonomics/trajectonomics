import { test } from "node:test";
import assert from "node:assert/strict";
import { transferRoute } from "../../src/lib/transferRoute.ts";

const account = (id, nameEn, nameTh, color, kind = "bank") => ({
  id,
  nameEn,
  nameTh,
  kind,
  bankCode: null,
  color,
  usesSharedAlbum: false,
  enabled: true,
});

const pocket = (id, accountId, name, icon = null, color = null, sortOrder = 1) => ({
  id,
  accountId,
  name,
  sortOrder,
  archived: false,
  icon,
  color,
  balanceSatang: null,
  checkedAt: null,
});

const holding = (id, accountId, name, assetClass = "crypto") => ({
  id,
  accountId,
  assetClass,
  market: null,
  name,
  symbol: name.toUpperCase(),
  units: "0",
  valueSatang: null,
  valueAsOf: null,
  priceSource: null,
  costSatang: null,
  gainSatang: null,
  checkedAt: "2026-03-01T00:00:00+07:00",
});

const kbank = account("kbank", "K PLUS", "กสิกรไทย", "#138f2d");
const scb = account("scb", "SCB", "ไทยพาณิชย์", "#4e2e7f");
const bitkub = account("bitkub", "Bitkub", "บิทคับ", "#0CCC6C", "invest");
const accounts = [kbank, scb, bitkub];
const pockets = [
  pocket("pocket-kbank-savings", "kbank", "Savings", "trending-up", "#22c55e"),
  pocket("pocket-scb-rent", "scb", "Rent", "home", "#3b82f6"),
];
const holdings = [
  holding("holding-bitkub-btc", "bitkub", "BTC"),
  holding("holding-finnomena-fund", "finnomena", "K-USA-A(A)", "fund"),
];

const record = (fields) => ({
  accountId: null,
  pocketId: null,
  toAccountId: null,
  toPocketId: null,
  toHoldingId: null,
  units: null,
  payeeRaw: null,
  note: null,
  ...fields,
});

test("the main slot draws only the wallet badge", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "scb" }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.pocket, null);
  assert.equal(route.from.name, "K PLUS");
  assert.equal(route.to.account.id, "scb");
  assert.equal(route.to.pocket, null);
  assert.equal(route.to.name, "SCB");
  assert.equal(route.buy, null);
});

test("a pocket draws its own icon disc on its side only", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "kbank", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    holdings,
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
    holdings,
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
    holdings,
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
    holdings,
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
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.from.account, null);
  assert.equal(route.from.name, "From a closed wallet");
  assert.equal(route.to.account.id, "kbank");
});

test("a transfer with no text at all names the unknown side Outside", () => {
  const route = transferRoute(
    record({ accountId: "kbank" }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.account, null);
  assert.equal(route.to.name, "Outside");
});

test("Thai names and the Thai pocket name", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "kbank", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    holdings,
    "th",
    "ภายนอก",
  );
  assert.equal(route.from.name, "กสิกรไทย");
  assert.equal(route.to.name, "กสิกรไทย · Savings");
});

test("a pocket named after an account number reads as Pocket N", () => {
  const maskedPockets = [
    pocket("pocket-scb-savings", "scb", "Savings"),
    pocket("pocket-scb-2218", "scb", "•••2218", null, null, 2),
  ];
  const english = transferRoute(
    record({ toAccountId: "scb", toPocketId: "pocket-scb-2218" }),
    accounts,
    maskedPockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(english.to.pocket.name, "Pocket 2");
  assert.equal(english.to.name, "SCB · Pocket 2");

  const thai = transferRoute(
    record({ toAccountId: "scb", toPocketId: "pocket-scb-2218" }),
    accounts,
    maskedPockets,
    holdings,
    "th",
    "ภายนอก",
  );
  assert.equal(thai.to.pocket.name, "กระเป๋าย่อย 2");
  assert.equal(thai.to.name, "ไทยพาณิชย์ · กระเป๋าย่อย 2");
});

test("a pocket id from another wallet draws no disc", () => {
  const route = transferRoute(
    record({ toAccountId: "scb", toPocketId: "pocket-kbank-savings" }),
    accounts,
    pockets,
    holdings,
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
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.pocket.color, scb.color);
  assert.equal(route.to.pocket.icon, "wallet");
});

test("a buy names the holding after its Wallet and carries its units", () => {
  const route = transferRoute(
    record({
      accountId: "kbank",
      toAccountId: "bitkub",
      toHoldingId: "holding-bitkub-btc",
      units: "0.001",
    }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.from.account.id, "kbank");
  assert.equal(route.from.name, "K PLUS");
  assert.equal(route.to.account.id, "bitkub");
  assert.equal(route.to.name, "Bitkub · BTC");
  assert.equal(route.buy.holding.id, "holding-bitkub-btc");
  assert.equal(route.buy.units, "0.001");
});

test("a buy's Thai route names the Thai Wallet and the holding", () => {
  const route = transferRoute(
    record({
      accountId: "kbank",
      toAccountId: "bitkub",
      toHoldingId: "holding-bitkub-btc",
      units: "0.001",
    }),
    accounts,
    pockets,
    holdings,
    "th",
    "ภายนอก",
  );
  assert.equal(route.to.name, "บิทคับ · BTC");
});

test("a buy whose holding was removed shows the Wallet name alone", () => {
  const route = transferRoute(
    record({
      accountId: "kbank",
      toAccountId: "bitkub",
      toHoldingId: "holding-gone",
      units: "0.001",
    }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.name, "Bitkub");
  assert.equal(route.buy, null);
});

test("a holding of another Wallet never names this buy", () => {
  const route = transferRoute(
    record({
      toAccountId: "bitkub",
      toHoldingId: "holding-finnomena-fund",
      units: "10",
    }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.name, "Bitkub");
  assert.equal(route.buy, null);
});

test("a buy from Outside says Outside, not its note", () => {
  const route = transferRoute(
    record({
      toAccountId: "bitkub",
      toHoldingId: "holding-bitkub-btc",
      units: "0.001",
      note: "Bought on Bitkub",
    }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.from.account, null);
  assert.equal(route.from.name, "Outside");
  assert.equal(route.to.name, "Bitkub · BTC");
});

test("a transfer to outside names the receiver's last four digits", () => {
  const route = transferRoute(
    record({ accountId: "kbank", receiverAcctLast4: "2222" }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.account, null);
  assert.equal(route.to.name, "Outside · •••2222");
});

test("a known destination ignores the receiver's digits", () => {
  const route = transferRoute(
    record({ accountId: "kbank", toAccountId: "scb", receiverAcctLast4: "2222" }),
    accounts,
    pockets,
    holdings,
    "en",
    "Outside",
  );
  assert.equal(route.to.account.id, "scb");
  assert.equal(route.to.name, "SCB");
});
