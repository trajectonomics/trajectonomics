// The Demo's wallet engine, a TypeScript port of wallet.rs: balances carried forward from a
// check, pockets, reconcile, and holdings. The tests drive the exported functions against the
// Demo's seeded state, so a rule change shows up as a wrong balance or a missing refusal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInitialState, localDate } from "../../src/lib/demo/data.ts";
import {
  BEFORE_EVERY_DATE,
  addHolding,
  archivePocket,
  cleanUnits,
  createPocket,
  isWalletAccount,
  reconcileBalance,
  reconcileGuess,
  removeHolding,
  removePocket,
  removeWallet,
  renamePocket,
  slotBalance,
  updateHolding,
  updatePocket,
  walletsPayload,
} from "../../src/lib/demo/wallet.ts";
import { runCommand } from "../../src/lib/demo/commands.ts";

const NOW = new Date(2026, 2, 18, 12);
const TODAY = localDate(NOW);

function demoState(now = NOW) {
  return buildInitialState(now, "en", "1.10.0");
}

let recordSeq = 0;
function record(overrides = {}) {
  recordSeq += 1;
  return {
    id: `rec-test-${recordSeq}`,
    kind: "spending",
    amountSatang: 1000,
    currency: "THB",
    localDate: TODAY,
    localTime: "12:00",
    accountId: "kbank",
    categoryId: "cat_food",
    payeeRaw: "Test",
    note: null,
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: `${TODAY}T05:00:00`,
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
    ...overrides,
  };
}

function addAccount(state, id, kind, enabled = true) {
  state.accounts.push({
    id,
    nameEn: id,
    nameTh: id,
    kind,
    bankCode: null,
    color: "#123456",
    usesSharedAlbum: false,
    enabled,
  });
}

function addAnchor(state, accountId, pocketId, balanceSatang, localDateValue = "2026-03-01", setAt = "2026-03-01T00:00:00") {
  state.balanceAnchors.push({
    id: `anchor-test-${state.balanceAnchors.length + 1}`,
    accountId,
    pocketId,
    balanceSatang,
    localDate: localDateValue,
    setAt,
  });
}

test("cleanUnits keeps the backend's units grammar and trims only zeroes at the end", () => {
  assert.equal(cleanUnits("1"), "1");
  assert.equal(cleanUnits("01"), "1");
  assert.equal(cleanUnits("000"), "0");
  assert.equal(cleanUnits("1.50"), "1.5");
  assert.equal(cleanUnits("1.00000000"), "1");
  assert.equal(cleanUnits("0.00000001"), "0.00000001");
  assert.equal(cleanUnits("1000000000000"), "1000000000000");
  for (const bad of [
    "",
    " 1",
    "1 ",
    "-1",
    "+1",
    "1.",
    ".5",
    "1e3",
    "1,000",
    "0.000000001",
    "10000000000000",
    "1000000000001",
    "1." + "1".repeat(19),
  ]) {
    assert.equal(cleanUnits(bad), null, JSON.stringify(bad));
  }
});

test("only bank, wallet, cash and invest accounts are wallets", () => {
  const account = (kind) => ({ kind });
  assert.equal(isWalletAccount(account("bank")), true);
  assert.equal(isWalletAccount(account("wallet")), true);
  assert.equal(isWalletAccount(account("cash")), true);
  assert.equal(isWalletAccount(account("invest")), true);
  assert.equal(isWalletAccount(account("card")), false);
  assert.equal(isWalletAccount(account("other")), false);
});

test("a slot with no check has no known balance", () => {
  const state = demoState();
  assert.deepEqual(slotBalance(state, "truemoney", null, TODAY), {
    balanceSatang: null,
    checkedAt: null,
  });
  assert.deepEqual(slotBalance(state, "nope", null, TODAY), {
    balanceSatang: null,
    checkedAt: null,
  });
});

test("a balance carries forward only the records after its check and up to today", () => {
  const state = demoState();
  addAccount(state, "test-bank", "bank");
  addAnchor(state, "test-bank", null, 100_000);

  state.records.push(
    record({ accountId: "test-bank", kind: "spending", amountSatang: 10_000 }),
    record({ accountId: "test-bank", kind: "income", amountSatang: 5_000, categoryId: "cat_salary" }),
    record({
      accountId: "test-bank",
      kind: "transfer",
      amountSatang: 2_000,
      toAccountId: "scb",
    }),
    record({ accountId: "scb", kind: "transfer", amountSatang: 3_000, toAccountId: "test-bank" }),
    record({ accountId: "test-bank", kind: "spending", amountSatang: 9_999, source: "pdf_statement" }),
    record({
      accountId: "test-bank",
      kind: "spending",
      amountSatang: 8_888,
      localDate: "2026-03-19",
    }),
    record({
      accountId: "test-bank",
      kind: "transfer",
      amountSatang: 7_777,
      toAccountId: "test-bank",
      toHoldingId: "holding-x",
    }),
  );

  // 100,000 - 10,000 + 5,000 - 2,000 + 3,000 - 7,777: the statement line and tomorrow's
  // record do not move the slot, and a buy takes its cash from the source wallet.
  assert.deepEqual(slotBalance(state, "test-bank", null, TODAY), {
    balanceSatang: 88_223,
    checkedAt: "2026-03-01T00:00:00",
  });
});

test("a record on the check's own day counts only when it was written after the check", () => {
  const state = demoState();
  addAccount(state, "test-bank", "bank");
  addAnchor(state, "test-bank", null, 50_000, "2026-03-01", "2026-03-01T00:00:00");
  state.records.push(
    record({
      accountId: "test-bank",
      kind: "spending",
      amountSatang: 1_000,
      localDate: "2026-03-01",
      createdAt: "2026-03-01T00:00:00",
    }),
    record({
      accountId: "test-bank",
      kind: "spending",
      amountSatang: 2_000,
      localDate: "2026-03-01",
      createdAt: "2026-03-01T00:00:01",
    }),
    record({
      accountId: "test-bank",
      kind: "spending",
      amountSatang: 4_000,
      localDate: "2026-02-28",
      createdAt: "2026-03-02T00:00:00",
    }),
  );
  assert.equal(slotBalance(state, "test-bank", null, TODAY).balanceSatang, 48_000);
});

test("the latest check is the one that counts, whichever order it was added in", () => {
  const state = demoState();
  addAccount(state, "test-bank", "bank");
  addAnchor(state, "test-bank", null, 10_000, "2026-03-01", "2026-03-01T00:00:00");
  addAnchor(state, "test-bank", null, 30_000, "2026-03-05", "2026-03-05T00:00:00");
  addAnchor(state, "test-bank", null, 20_000, "2026-03-03", "2026-03-03T00:00:00");
  assert.deepEqual(slotBalance(state, "test-bank", null, TODAY), {
    balanceSatang: 30_000,
    checkedAt: "2026-03-05T00:00:00",
  });
});

test("wallets list only accounts with activity, known value first, and count what is unset", () => {
  const state = demoState();
  addAccount(state, "empty-bank", "bank");
  addAccount(state, "custom-invest", "invest");
  state.holdings.push({
    id: "holding-custom",
    accountId: "custom-invest",
    assetClass: "fund",
    market: null,
    name: "A Fund",
    symbol: "A FUND",
    createdAt: "2026-03-01T00:00:00",
  });
  state.holdingChecks.push({
    id: "check-custom",
    holdingId: "holding-custom",
    units: "10",
    valueSatang: 5_000_000,
    costSatang: 4_000_000,
    localDate: "2026-03-01",
    setAt: "2026-03-01T00:00:00",
  });

  const payload = walletsPayload(state, TODAY);
  const ids = payload.wallets.map((wallet) => wallet.account.id);
  assert.ok(!ids.includes("empty-bank"));
  assert.ok(ids.includes("custom-invest"));
  const custom = payload.wallets.find((wallet) => wallet.account.id === "custom-invest");
  assert.equal(custom.balanceSatang, 5_000_000);
  assert.equal(custom.mainInUse, false);
  assert.equal(custom.isComplete, true);
  assert.equal(custom.holdings[0].gainSatang, 1_000_000);

  // Largest known balance first; an unknown balance sorts last.
  for (let index = 1; index < payload.wallets.length; index += 1) {
    const previous = payload.wallets[index - 1].balanceSatang ?? Number.NEGATIVE_INFINITY;
    const current = payload.wallets[index].balanceSatang ?? Number.NEGATIVE_INFINITY;
    assert.ok(previous >= current, `${ids[index - 1]} before ${ids[index]}`);
  }
  assert.equal(payload.wallets.at(-1).account.id, "truemoney");
  assert.equal(payload.unsetCount, 1);
  assert.equal(payload.availableAccounts.some((account) => account.id === "empty-bank"), true);
  assert.equal(
    payload.wallets.find((wallet) => wallet.account.id === "kbank").accountLast4s.includes("1111"),
    true,
  );
});

test("an investment app's main slot counts only once it is in use", () => {
  const state = demoState();
  addAccount(state, "hold-only", "invest");
  state.balanceAnchors.push({
    id: "anchor-hold-only",
    accountId: "hold-only",
    pocketId: null,
    balanceSatang: 20_000,
    localDate: "2026-03-01",
    setAt: "2026-03-01T00:00:00",
  });
  addHolding(
    state,
    {
      accountId: "hold-only",
      assetClass: "fund",
      market: null,
      name: "Hold Only",
      units: "1",
      valueSatang: 10_000,
      costSatang: 9_000,
    },
    NOW,
  );
  const wallet = walletsPayload(state, TODAY).wallets.find(
    (candidate) => candidate.account.id === "hold-only",
  );
  assert.equal(wallet.mainInUse, true);
  assert.equal(wallet.balanceSatang, 30_000);
});

test("a wallet with an unknown holding is incomplete but still shows what is known", () => {
  const state = demoState();
  addAccount(state, "unknown-invest", "invest");
  state.holdings.push({
    id: "holding-unknown",
    accountId: "unknown-invest",
    assetClass: "fund",
    market: null,
    name: "Unknown Fund",
    symbol: "UNKNOWN FUND",
    createdAt: "2026-03-01T00:00:00",
  });
  state.holdingChecks.push({
    id: "check-unknown",
    holdingId: "holding-unknown",
    units: "not-a-number",
    valueSatang: null,
    costSatang: null,
    localDate: "2026-03-01",
    setAt: "2026-03-01T00:00:00",
  });
  const wallet = walletsPayload(state, TODAY).wallets.find(
    (candidate) => candidate.account.id === "unknown-invest",
  );
  assert.equal(wallet.balanceSatang, null);
  assert.equal(wallet.isComplete, false);
  assert.equal(wallet.holdings[0].valueSatang, null);
  assert.equal(wallet.holdings[0].gainSatang, null);
});

test("a pocket is created empty, next in order, and the wallet is shown", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "  Travel  ", "plane", "#AABBCC", NOW);
  assert.equal(pocket.name, "Travel");
  assert.equal(pocket.icon, "plane");
  assert.equal(pocket.color, "#AABBCC");
  assert.equal(pocket.balanceSatang, 0);
  assert.equal(pocket.sortOrder, 1);
  assert.equal(state.pockets.find((row) => row.id === pocket.id).archived, false);
  assert.equal(
    state.balanceAnchors.some((anchor) => anchor.pocketId === pocket.id && anchor.balanceSatang === 0),
    true,
  );
});

test("a pocket name, icon and colour are held to the wallet rules", () => {
  const state = demoState();
  assert.throws(() => createPocket(state, "card", "X", null, null, NOW), /unknown_account/);
  assert.throws(() => createPocket(state, "nope", "X", null, null, NOW), /unknown_account/);
  for (const name of ["", "   ", "x".repeat(41)]) {
    assert.throws(() => createPocket(state, "scb", name, null, null, NOW), /pocket_name_invalid/);
  }
  assert.equal(createPocket(state, "scb", "x".repeat(40), null, null, NOW).name.length, 40);
  for (const icon of ["", " ", "UP", "a_b", "x".repeat(33)]) {
    assert.throws(() => createPocket(state, "scb", "Icon", icon, null, NOW), /invalid_icon/);
  }
  for (const color of ["", "red", "#12345", "#1234567", "#GGGGGG"]) {
    assert.throws(() => createPocket(state, "scb", "Colour", null, color, NOW), /invalid_color/);
  }
  assert.equal(createPocket(state, "scb", "Colour", null, " #123456 ", NOW).color, "#123456");
  // A name compares case-insensitively within its wallet, and an archived pocket's name is free again.
  assert.throws(() => createPocket(state, "kbank", "SAVINGS", null, null, NOW), /pocket_name_taken/);
  const rent = state.pockets.find((pocket) => pocket.id === "pocket-kbank-rent");
  rent.archived = true;
  assert.equal(createPocket(state, "kbank", "Rent", null, null, NOW).name, "Rent");
});

test("renaming and updating a pocket check the same rules, and a pocket may keep its name", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", "plane", "#aabbcc", NOW);
  assert.equal(renamePocket(state, pocket.id, "Travel", TODAY).name, "Travel");
  assert.equal(renamePocket(state, pocket.id, "Trip", TODAY).name, "Trip");
  assert.throws(() => renamePocket(state, "nope", "X", TODAY), /unknown_pocket/);
  assert.throws(() => renamePocket(state, pocket.id, "", TODAY), /pocket_name_invalid/);
  const other = createPocket(state, "scb", "Other", null, null, NOW);
  assert.throws(() => renamePocket(state, pocket.id, "other", TODAY), /pocket_name_taken/);

  const updated = updatePocket(state, other.id, "Other 2", "home", "#FFFFFF", TODAY);
  assert.equal(updated.name, "Other 2");
  assert.equal(updated.icon, "home");
  assert.equal(updated.color, "#FFFFFF");
  assert.throws(() => updatePocket(state, "nope", "X", null, null, TODAY), /unknown_pocket/);
  assert.throws(() => updatePocket(state, other.id, "", null, null, TODAY), /pocket_name_invalid/);
  assert.throws(() => updatePocket(state, other.id, "X", "BAD", null, TODAY), /invalid_icon/);
  assert.throws(() => updatePocket(state, other.id, "X", null, "red", TODAY), /invalid_color/);
});

test("a pocket with money cannot be archived until it is emptied", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  rechargePocket(state, pocket.id, 50_000);
  assert.throws(() => archivePocket(state, pocket.id, TODAY), /pocket_not_empty/);
  rechargePocket(state, pocket.id, 0, "spending");
  archivePocket(state, pocket.id, TODAY);
  assert.equal(state.pockets.find((row) => row.id === pocket.id).archived, true);
  // Archiving again is a no-op, not an error.
  assert.doesNotThrow(() => archivePocket(state, pocket.id, TODAY));
});

test("a scheduled transfer or rule keeps a pocket, and a missing pocket is refused", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  state.records.push(
    record({
      accountId: "scb",
      kind: "transfer",
      localDate: "2026-03-19",
      toAccountId: "scb",
      toPocketId: pocket.id,
    }),
  );
  assert.throws(() => archivePocket(state, pocket.id, TODAY), /pocket_has_scheduled/);
  state.records.pop();
  state.recurringRules.push({
    id: "rule-pocket",
    kind: "transfer",
    amountSatang: 1000,
    categoryId: null,
    accountId: "scb",
    note: null,
    frequency: "monthly",
    dayOfMonth: 1,
    nextDue: "2026-04-01",
    pocketId: pocket.id,
    toAccountId: "scb",
    toPocketId: null,
    countsAsIncome: true,
  });
  assert.throws(() => archivePocket(state, pocket.id, TODAY), /pocket_has_scheduled/);
  assert.throws(() => archivePocket(state, "nope", TODAY), /unknown_pocket/);
});

function rechargePocket(state, pocketId, satang, kind = "income") {
  reconcileBalance(
    state,
    {
      accountId: "scb",
      pocketId,
      actualSatang: satang,
      localDate: TODAY,
      resolution: {
        kind,
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      },
    },
    NOW,
  );
}

test("removing a wallet with no scheduled money only hides it", () => {
  const state = demoState();
  removeWallet(state, "cash", TODAY);
  assert.equal(state.accounts.find((account) => account.id === "cash").enabled, false);
  assert.equal(walletsPayload(state, TODAY).wallets.some((wallet) => wallet.account.id === "cash"), false);
  assert.throws(() => removeWallet(state, "card", TODAY), /unknown_account/);
  assert.throws(() => removeWallet(state, "nope", TODAY), /unknown_account/);
});

test("a scheduled record or rule keeps a wallet from being removed", () => {
  const state = demoState();
  state.records.push(
    record({ accountId: "scb", kind: "spending", localDate: "2026-03-19" }),
  );
  assert.throws(() => removeWallet(state, "scb", TODAY), /wallet_has_scheduled/);
  state.records.pop();
  state.recurringRules.push({
    id: "rule-wallet",
    kind: "spending",
    amountSatang: 1000,
    categoryId: "cat_food",
    accountId: "scb",
    note: null,
    frequency: "monthly",
    dayOfMonth: 1,
    nextDue: "2026-04-01",
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
  });
  assert.throws(() => removeWallet(state, "scb", TODAY), /wallet_has_scheduled/);
});

test("removing a pocket moves its money to the wallet's main slot", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  rechargePocket(state, pocket.id, 50_000);
  const before = walletsPayload(state, TODAY);
  removePocket(state, pocket.id, true, NOW);
  const after = walletsPayload(state, TODAY);
  const scbBefore = before.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang;
  const scbAfter = after.wallets.find((wallet) => wallet.account.id === "scb").balanceSatang;
  assert.equal(scbAfter, scbBefore);
  assert.equal(after.wallets.find((wallet) => wallet.account.id === "scb").pockets.some((row) => row.id === pocket.id), false);
  const move = state.records.find((row) => row.note === "Moved out when Travel was removed");
  assert.equal(move.kind, "transfer");
  assert.equal(move.amountSatang, 50_000);
  assert.equal(move.pocketId, pocket.id);
  assert.equal(move.toPocketId, null);
});

test("removing a pocket without moving money is refused while it has a balance", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  rechargePocket(state, pocket.id, 50_000);
  assert.throws(() => removePocket(state, pocket.id, false, NOW), /pocket_not_empty/);
  assert.throws(() => removePocket(state, "nope", true, NOW), /unknown_pocket/);
});

test("moving a pocket's money into an unchecked main slot is refused", () => {
  const state = demoState();
  const pocket = createPocket(state, "truemoney", "Change", null, null, NOW);
  rechargePocketOn(state, "truemoney", pocket.id, 10_000);
  assert.throws(() => removePocket(state, pocket.id, true, NOW), /main_unchecked/);
});

function rechargePocketOn(state, accountId, pocketId, satang, kind = "income") {
  reconcileBalance(
    state,
    {
      accountId,
      pocketId,
      actualSatang: satang,
      localDate: TODAY,
      resolution: {
        kind,
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      },
    },
    NOW,
  );
}

test("removing a pocket with a negative balance moves the shortfall out of the main slot", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  // First give the pocket a check, then spend from it so it is overdrawn.
  rechargePocket(state, pocket.id, 0, "spending");
  const anchor = state.balanceAnchors
    .filter((row) => row.accountId === "scb" && row.pocketId === pocket.id)
    .at(-1);
  state.records.push(
    record({
      accountId: "scb",
      pocketId: pocket.id,
      kind: "spending",
      amountSatang: 12_000,
      createdAt: new Date(Date.parse(anchor.setAt) + 1000).toISOString(),
    }),
  );
  removePocket(state, pocket.id, true, NOW);
  const move = state.records.find((row) => row.note === "Moved out when Travel was removed");
  assert.equal(move.pocketId, null);
  assert.equal(move.toPocketId, pocket.id);
  assert.equal(move.amountSatang, 12_000);
});

test("a scheduled record keeps a pocket from being removed", () => {
  const state = demoState();
  const pocket = createPocket(state, "scb", "Travel", null, null, NOW);
  state.records.push(
    record({
      accountId: "scb",
      localDate: "2026-03-19",
      kind: "transfer",
      pocketId: pocket.id,
      toAccountId: "scb",
    }),
  );
  assert.throws(() => removePocket(state, pocket.id, true, NOW), /pocket_has_scheduled/);
});

test("the reconcile guess learns the pocket's own wallet and the payee's categories", () => {
  const state = demoState();
  const guess = reconcileGuess(state, "kbank", "pocket-kbank-savings", TODAY);
  assert.equal(guess.counterpartAccountId, "kbank");
  assert.equal(guess.counterpartPocketId, null);
  assert.equal(typeof guess.spendingCategoryId, "string");
  assert.throws(
    () => reconcileGuess(state, "scb", "pocket-kbank-savings", TODAY),
    /unknown_pocket/,
  );
  assert.throws(() => reconcileGuess(state, "card", null, TODAY), /unknown_account/);
});

test("the reconcile guess prefers the account most transferred with", () => {
  const state = demoState();
  state.records = [];
  state.records.push(
    record({ accountId: "scb", kind: "transfer", toAccountId: "kbank" }),
    record({ accountId: "scb", kind: "transfer", toAccountId: "kbank" }),
    record({ accountId: "cash", kind: "transfer", toAccountId: "kbank" }),
    record({ accountId: "kbank", kind: "spending", amountSatang: 100 }),
  );
  assert.equal(reconcileGuess(state, "kbank", null, TODAY).counterpartAccountId, "scb");
});

test("without a transfer the reconcile guess picks the busiest other wallet", () => {
  const state = demoState();
  state.records = [];
  state.records.push(
    record({ accountId: "scb", kind: "spending" }),
    record({ accountId: "scb", kind: "spending" }),
    record({ accountId: "cash", kind: "spending" }),
    record({ accountId: "kbank", kind: "spending" }),
  );
  assert.equal(reconcileGuess(state, "kbank", null, TODAY).counterpartAccountId, "scb");
  state.records = [];
  assert.equal(reconcileGuess(state, "kbank", null, TODAY).counterpartAccountId, null);
});

test("the reconcile guess ignores old records and archived categories", () => {
  const state = demoState();
  state.records = [];
  state.categories.find((category) => category.id === "cat_food").archived = true;
  state.records.push(
    record({ accountId: "kbank", categoryId: "cat_food", localDate: "2026-03-17" }),
    record({ accountId: "kbank", categoryId: "cat_home", localDate: "2026-03-16" }),
    record({ accountId: "kbank", categoryId: "cat_home", localDate: "2026-03-15" }),
    record({ accountId: "kbank", categoryId: "cat_travel", localDate: "2025-01-01" }),
    record({ accountId: "scb", categoryId: "cat_travel", localDate: "2026-03-17" }),
  );
  assert.equal(reconcileGuess(state, "kbank", null, TODAY).spendingCategoryId, "cat_home");
});

test("a reconcile cannot go negative or name another wallet's pocket", () => {
  const state = demoState();
  assert.throws(
    () =>
      reconcileBalance(
        state,
        { accountId: "scb", pocketId: null, actualSatang: -1, localDate: TODAY, resolution: null },
        NOW,
      ),
    /negative_balance/,
  );
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "scb",
          pocketId: "pocket-kbank-savings",
          actualSatang: 1,
          localDate: TODAY,
          resolution: null,
        },
        NOW,
      ),
    /unknown_pocket/,
  );
});

test("the first check of a wallet only sets its starting balance", () => {
  const state = demoState();
  const before = walletsPayload(state, TODAY);
  const after = reconcileBalance(
    state,
    {
      accountId: "truemoney",
      pocketId: "",
      actualSatang: 123_400,
      localDate: TODAY,
      resolution: null,
    },
    NOW,
  );
  assert.equal(after.wallets.find((wallet) => wallet.account.id === "truemoney").balanceSatang, 123_400);
  assert.equal(after.unsetCount, before.unsetCount - 1);
});

test("a first check with paybacks is refused, because there is no difference yet", () => {
  const state = demoState();
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "truemoney",
          pocketId: null,
          actualSatang: 100,
          localDate: TODAY,
          resolution: null,
          paybacks: [{ debtId: "debt-dinner-ann", amountSatang: 100 }],
        },
        NOW,
      ),
    /invalid_payback/,
  );
});

function scbBalance(state) {
  return walletsPayload(state, TODAY).wallets.find((wallet) => wallet.account.id === "scb")
    .balanceSatang;
}

function reconcile(state, actualSatang, resolution, paybacks, now = NOW) {
  return reconcileBalance(
    state,
    {
      accountId: "scb",
      pocketId: null,
      actualSatang,
      localDate: TODAY,
      resolution,
      ...(paybacks === undefined ? {} : { paybacks }),
    },
    now,
  );
}

test("a difference with no resolution or the wrong kind is refused", () => {
  const state = demoState();
  const actual = scbBalance(state) - 10_000;
  assert.throws(() => reconcile(state, actual, null), /resolution_required/);
  assert.throws(
    () =>
      reconcile(state, actual, {
        kind: "income",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      }),
    /resolution_kind_invalid/,
  );
  assert.throws(
    () =>
      reconcile(state, scbBalance(state) + 10_000, {
        kind: "spending",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      }),
    /resolution_kind_invalid/,
  );
});

test("a missing difference writes nothing and just records the check", () => {
  const state = demoState();
  const before = state.records.length;
  const actual = scbBalance(state);
  reconcile(state, actual, null);
  assert.equal(state.records.length, before);
  assert.equal(scbBalance(state), actual);
});

test("a spending or income resolution writes the adjustment with the chosen label", () => {
  const state = demoState();
  const actual = scbBalance(state) - 12_345;
  reconcile(state, actual, {
    kind: "spending",
    categoryId: "cat_other_spend",
    countsAsIncome: true,
    counterpartAccountId: null,
    counterpartPocketId: null,
    note: "  ",
  });
  const record = state.records.find((row) => row.note === "Balance adjustment");
  assert.equal(record.amountSatang, 12_345);
  assert.equal(record.kind, "spending");

  const state2 = demoState();
  reconcile(state2, scbBalance(state2) + 5_000, {
    kind: "income",
    categoryId: "cat_salary",
    countsAsIncome: false,
    counterpartAccountId: null,
    counterpartPocketId: null,
    note: "Found money",
  });
  const income = state2.records.find((row) => row.note === "Found money");
  assert.equal(income.kind, "income");
  assert.equal(income.countsAsIncome, false);
});

test("a transfer adjustment names both sides and refuses to move money to itself", () => {
  const state = demoState();
  const actual = scbBalance(state) - 7_000;
  reconcile(state, actual, {
    kind: "transfer",
    categoryId: null,
    countsAsIncome: true,
    counterpartAccountId: "kbank",
    counterpartPocketId: "",
    note: null,
  });
  const record = state.records.find((row) => row.note === "Balance adjustment");
  assert.equal(record.accountId, "scb");
  assert.equal(record.toAccountId, "kbank");

  assert.throws(
    () =>
      reconcile(demoState(), scbBalance(demoState()) - 1_000, {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "scb",
        counterpartPocketId: "",
        note: null,
      }),
    /transfer_same_slot/,
  );
});

test("a transfer adjustment can pull money in from another wallet", () => {
  const state = demoState();
  const actual = scbBalance(state) + 9_000;
  reconcile(state, actual, {
    kind: "transfer",
    categoryId: null,
    countsAsIncome: true,
    counterpartAccountId: "kbank",
    counterpartPocketId: "",
    note: "Top up",
  });
  const record = state.records.find((row) => row.note === "Top up");
  assert.equal(record.accountId, "kbank");
  assert.equal(record.toAccountId, "scb");
});

test("a transfer's counterpart must exist and a pocket needs its account", () => {
  const state = demoState();
  const actual = scbBalance(state) - 1_000;
  assert.throws(
    () =>
      reconcile(state, actual, {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "nope",
        counterpartPocketId: "",
        note: null,
      }),
    /unknown_account/,
  );
  assert.throws(
    () =>
      reconcile(state, actual, {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "",
        counterpartPocketId: "pocket-kbank-savings",
        note: null,
      }),
    /unknown_pocket/,
  );
  assert.throws(
    () =>
      reconcile(state, actual, {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "scb",
        counterpartPocketId: "pocket-kbank-savings",
        note: null,
      }),
    /unknown_pocket/,
  );
});

test("a payback needs a non-zero difference, a real debt, and the right direction", () => {
  const state = demoState();
  assert.throws(
    () => reconcile(state, scbBalance(state), null, [{ debtId: "debt-dinner-ann", amountSatang: 100 }]),
    /invalid_payback/,
  );
  assert.throws(
    () => reconcile(state, scbBalance(state) + 1_000, null, [{ debtId: "nope", amountSatang: 100 }]),
    /unknown_debt/,
  );
  // A borrowed debt is money owed, not money owed to you; a positive difference is the latter.
  state.debts.push({
    id: "debt-borrowed-test",
    recordId: "rec-borrowed",
    personId: "person-ann",
    kind: "borrowed",
    amountSatang: 10_000,
    forgivenAt: null,
    photoPath: null,
    createdAt: "2026-03-10T00:00:00",
  });
  assert.throws(
    () =>
      reconcile(state, scbBalance(state) + 1_000, null, [
        { debtId: "debt-borrowed-test", amountSatang: 100 },
      ]),
    /invalid_payback/,
  );
  for (const amountSatang of [0, -1, 20_001]) {
    assert.throws(
      () =>
        reconcile(state, scbBalance(state) + 100_000, null, [
          { debtId: "debt-dinner-ann", amountSatang },
        ]),
      /invalid_payback/,
      String(amountSatang),
    );
  }
  assert.throws(
    () =>
      reconcile(state, scbBalance(state) + 1_000, null, [
        { debtId: "debt-dinner-ann", amountSatang: 100 },
        { debtId: "debt-dinner-ann", amountSatang: 100 },
      ]),
    /invalid_payback/,
  );
});

test("paybacks may not add up to more than the difference found", () => {
  const state = demoState();
  state.debts.push({
    id: "debt-extra-ann",
    recordId: "rec-extra",
    personId: "person-ann",
    kind: "lent",
    amountSatang: 50_000,
    forgivenAt: null,
    photoPath: null,
    createdAt: "2026-03-11T00:00:00",
  });
  assert.throws(
    () =>
      reconcile(state, scbBalance(state) + 10_000, null, [
        { debtId: "debt-dinner-ann", amountSatang: 10_000 },
        { debtId: "debt-extra-ann", amountSatang: 10_000 },
      ]),
    /paybacks_exceed_difference/,
  );
});

test("paying two debts of one person settles them with one income record", () => {
  const state = demoState();
  state.debts.push({
    id: "debt-extra-ann",
    recordId: "rec-extra",
    personId: "person-ann",
    kind: "lent",
    amountSatang: 50_000,
    forgivenAt: null,
    photoPath: null,
    createdAt: "2026-03-11T00:00:00",
  });
  state.records.push(record({ id: "rec-extra", accountId: "scb", amountSatang: 50_000 }));
  const actual = scbBalance(state) + 30_000;
  reconcile(state, actual, null, [
    { debtId: "debt-dinner-ann", amountSatang: 10_000 },
    { debtId: "debt-extra-ann", amountSatang: 20_000 },
  ]);
  const paybackRecords = state.records.filter(
    (row) => row.note === "Paid back" && row.kind === "income" && row.amountSatang === 30_000,
  );
  assert.equal(paybackRecords.length, 1);
  assert.equal(paybackRecords[0].payeeRaw, "Ann");
  assert.equal(paybackRecords[0].countsAsIncome, false);
});

test("a repayment is a spending record that settles money the person borrowed", () => {
  const state = demoState();
  state.debts.push({
    id: "debt-borrowed-test",
    recordId: "rec-borrowed",
    personId: "person-ann",
    kind: "borrowed",
    amountSatang: 40_000,
    forgivenAt: null,
    photoPath: null,
    createdAt: "2026-03-10T00:00:00",
  });
  const actual = scbBalance(state) - 25_000;
  reconcile(
    state,
    actual,
    {
      kind: "spending",
      categoryId: null,
      countsAsIncome: true,
      counterpartAccountId: null,
      counterpartPocketId: null,
      note: null,
    },
    [{ debtId: "debt-borrowed-test", amountSatang: 20_000 }],
  );
  const repayment = state.records.find((row) => row.note === "Paid back" && row.kind === "spending");
  assert.equal(repayment.amountSatang, 20_000);
  assert.equal(repayment.countsAsIncome, true);
  const adjustment = state.records.find((row) => row.note === "Balance adjustment");
  assert.equal(adjustment.amountSatang, 5_000);
});

test("a payback can leave a remainder that a resolution then writes", () => {
  const state = demoState();
  const actual = scbBalance(state) + 15_000;
  reconcile(state, actual, {
    kind: "income",
    categoryId: "cat_salary",
    countsAsIncome: true,
    counterpartAccountId: null,
    counterpartPocketId: null,
    note: null,
  }, [{ debtId: "debt-dinner-ann", amountSatang: 5_000 }]);
  const payback = state.records.find((row) => row.note === "Paid back");
  assert.equal(payback.amountSatang, 5_000);
  const adjustment = state.records.find((row) => row.note === "Balance adjustment");
  assert.equal(adjustment.amountSatang, 10_000);
  assert.equal(adjustment.kind, "income");
});

test("a check is stamped after the record it explains and after the check before it", () => {
  const state = demoState();
  reconcile(state, scbBalance(state) - 1_000, {
    kind: "spending",
    categoryId: null,
    countsAsIncome: true,
    counterpartAccountId: null,
    counterpartPocketId: null,
    note: null,
  });
  const record = state.records.find((row) => row.note === "Balance adjustment");
  const anchors = state.balanceAnchors.filter((anchor) => anchor.accountId === "scb" && anchor.pocketId === null);
  const last = anchors.at(-1);
  assert.ok(Date.parse(last.setAt) > Date.parse(record.createdAt));
  reconcile(state, scbBalance(state), null);
  const next = state.balanceAnchors.filter((anchor) => anchor.accountId === "scb" && anchor.pocketId === null).at(-1);
  assert.ok(Date.parse(next.setAt) > Date.parse(last.setAt));
});

test("adding a holding writes its first check, enables the wallet and values it", () => {
  const state = demoState();
  const payload = addHolding(
    state,
    {
      accountId: "scb",
      assetClass: "stock",
      market: "th",
      name: "  SCB  ",
      units: "10.50",
      valueSatang: 100_000,
      costSatang: 90_000,
    },
    NOW,
  );
  const wallet = payload.wallets.find((row) => row.account.id === "scb");
  const holding = wallet.holdings[0];
  assert.equal(holding.name, "SCB");
  assert.equal(holding.symbol, "SCB");
  assert.equal(holding.units, "10.5");
  assert.equal(holding.valueSatang, 100_000);
  assert.equal(holding.costSatang, 90_000);
  assert.equal(holding.gainSatang, 10_000);
  assert.equal(holding.priceSource, "check");
  assert.equal(holding.market, "th");
});

test("a holding's account, class, market, name, units and amounts are validated", () => {
  const state = demoState();
  const base = {
    accountId: "scb",
    assetClass: "stock",
    market: "th",
    name: "Test",
    units: "1",
    valueSatang: 100,
    costSatang: 100,
  };
  const bad = [
    { accountId: "cash" },
    { accountId: "card" },
    { accountId: "nope" },
    { assetClass: "not-an-asset" },
    { assetClass: "stock", market: null },
    { assetClass: "stock", market: "uk" },
    { assetClass: "fund", market: "th" },
    { name: "   " },
    { name: "x".repeat(41) },
    { units: "abc" },
    { units: "1." },
    { valueSatang: -1 },
    { valueSatang: 1.5 },
    { valueSatang: 100_000_000_000_001 },
    { costSatang: -1 },
    { costSatang: 1.5 },
  ];
  for (const change of bad) {
    assert.throws(() => addHolding(state, { ...base, ...change }, NOW), /unknown_account|asset_class_invalid|market_invalid|holding_name_invalid|units_invalid|amount_invalid/, JSON.stringify(change));
  }
  addHolding(state, base, NOW);
  assert.throws(
    () => addHolding(state, { ...base, name: " test " }, NOW),
    /holding_taken/,
  );
});

test("a fund and a stock may share a name on different wallets", () => {
  const state = demoState();
  addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "SCB", units: "1", valueSatang: 100, costSatang: 100 },
    NOW,
  );
  assert.doesNotThrow(() =>
    addHolding(
      state,
      { accountId: "kbank", assetClass: "fund", market: null, name: "SCB", units: "1", valueSatang: 100, costSatang: 100 },
      NOW,
    ),
  );
});

test("updating a holding renames it and appends a check with the new value", () => {
  const state = demoState();
  const added = addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "Old", units: "10", valueSatang: 100_000, costSatang: 90_000 },
    NOW,
  );
  const holding = added.wallets.find((wallet) => wallet.account.id === "scb").holdings[0];
  const later = new Date(2026, 2, 19, 12);
  const payload = updateHolding(
    state,
    { holdingId: holding.id, name: "New Name", units: "20", valueSatang: 300_000, costSatang: 250_000 },
    later,
  );
  const updated = payload.wallets.find((wallet) => wallet.account.id === "scb").holdings[0];
  assert.equal(updated.name, "New Name");
  assert.equal(updated.units, "20");
  assert.equal(updated.valueSatang, 300_000);
  assert.equal(updated.costSatang, 250_000);
  assert.equal(
    state.holdingChecks.filter((check) => check.holdingId === holding.id).length,
    2,
  );
});

test("an update is refused for an unknown holding or a duplicated key", () => {
  const state = demoState();
  const added = addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "First", units: "1", valueSatang: 100, costSatang: 100 },
    NOW,
  );
  const holding = added.wallets.find((wallet) => wallet.account.id === "scb").holdings[0];
  assert.throws(
    () => updateHolding(state, { holdingId: "nope", name: "X", units: "1", valueSatang: 1, costSatang: 1 }, NOW),
    /unknown_holding/,
  );
  assert.throws(
    () => updateHolding(state, { holdingId: holding.id, name: "  ", units: "1", valueSatang: 1, costSatang: 1 }, NOW),
    /holding_name_invalid/,
  );
  assert.throws(
    () => updateHolding(state, { holdingId: holding.id, name: "X", units: "bad", valueSatang: 1, costSatang: 1 }, NOW),
    /units_invalid/,
  );
  addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "Second", units: "1", valueSatang: 100, costSatang: 100 },
    NOW,
  );
  assert.throws(
    () => updateHolding(state, { holdingId: holding.id, name: "Second", units: "1", valueSatang: 1, costSatang: 1 }, NOW),
    /holding_taken/,
  );
});

test("removing a holding drops its checks and hides an investment app left empty", () => {
  const state = demoState();
  addAccount(state, "solo-invest", "invest");
  const added = addHolding(
    state,
    { accountId: "solo-invest", assetClass: "fund", market: null, name: "Solo", units: "1", valueSatang: 100, costSatang: 100 },
    NOW,
  );
  const holding = added.wallets.find((wallet) => wallet.account.id === "solo-invest").holdings[0];
  assert.equal(walletsPayload(state, TODAY).wallets.some((wallet) => wallet.account.id === "solo-invest"), true);
  removeHolding(state, holding.id, NOW);
  assert.equal(walletsPayload(state, TODAY).wallets.some((wallet) => wallet.account.id === "solo-invest"), false);
  assert.equal(state.accounts.find((account) => account.id === "solo-invest").enabled, false);
  assert.equal(state.holdingChecks.some((check) => check.holdingId === holding.id), false);
  assert.throws(() => removeHolding(state, "nope", NOW), /unknown_holding/);
});

test("a buy after a check adds units and is priced by the newest buy", () => {
  const state = demoState();
  const added = addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "Buy Fund", units: "10", valueSatang: 100_000, costSatang: 90_000 },
    NOW,
  );
  const holding = added.wallets.find((wallet) => wallet.account.id === "scb").holdings[0];
  const check = state.holdingChecks.find((row) => row.holdingId === holding.id);
  state.records.push(
    record({
      kind: "transfer",
      accountId: "scb",
      amountSatang: 60_000,
      toHoldingId: holding.id,
      units: "5",
      createdAt: new Date(Date.parse(check.setAt) + 1000).toISOString(),
    }),
  );
  const wallet = walletsPayload(state, TODAY).wallets.find((row) => row.account.id === "scb");
  const after = wallet.holdings.find((row) => row.id === holding.id);
  assert.equal(after.units, "15");
  assert.equal(after.valueSatang, 180_000);
  assert.equal(after.priceSource, "buy");
});

test("a buy dated tomorrow does not count yet", () => {
  const state = demoState();
  const added = addHolding(
    state,
    { accountId: "scb", assetClass: "fund", market: null, name: "Future Fund", units: "10", valueSatang: 100_000, costSatang: 90_000 },
    NOW,
  );
  const holding = added.wallets.find((wallet) => wallet.account.id === "scb").holdings[0];
  state.records.push(
    record({
      kind: "transfer",
      accountId: "scb",
      amountSatang: 60_000,
      toHoldingId: holding.id,
      units: "5",
      localDate: "2026-03-19",
    }),
  );
  const wallet = walletsPayload(state, TODAY).wallets.find((row) => row.account.id === "scb");
  const after = wallet.holdings.find((row) => row.id === holding.id);
  assert.equal(after.units, "10");
  assert.equal(after.valueSatang, 100_000);
});

test("a holding whose latest check has no value still shows its units and cost", () => {
  const state = demoState();
  state.holdings.push({
    id: "holding-no-value",
    accountId: "scb",
    assetClass: "fund",
    market: null,
    name: "No Value",
    symbol: "NO VALUE",
    createdAt: "2026-03-01T00:00:00",
  });
  state.holdingChecks.push({
    id: "check-no-value",
    holdingId: "holding-no-value",
    units: "10",
    valueSatang: null,
    costSatang: 50_000,
    localDate: "2026-03-01",
    setAt: "2026-03-01T00:00:00",
  });
  const wallet = walletsPayload(state, TODAY).wallets.find((row) => row.account.id === "scb");
  const holding = wallet.holdings.find((row) => row.id === "holding-no-value");
  assert.equal(holding.units, "10");
  assert.equal(holding.valueSatang, null);
  assert.equal(holding.costSatang, 50_000);
  assert.equal(holding.gainSatang, null);
  assert.equal(holding.checkedAt, "2026-03-01T00:00:00");
});

test("the Demo's starting holdings keep their units, value and cost", () => {
  const state = demoState();
  const payload = walletsPayload(state, TODAY);
  const bitkub = payload.wallets.find((wallet) => wallet.account.id === "bitkub");
  const btc = bitkub.holdings.find((holding) => holding.id === "holding-demo-btc");
  // The seeded buy of 0.01 units is after the starting check, so it adds units and cost,
  // and the newest buy prices the whole holding.
  assert.equal(btc.units, "0.062");
  assert.equal(btc.valueSatang, 18_600_000);
  assert.equal(btc.costSatang, 15_000_000);
  assert.equal(btc.gainSatang, 3_600_000);
  assert.equal(payload.investedSatang >= 18_500_000, true);
});

test("the before-every-date constant is the earliest date the Buy command writes", () => {
  assert.equal(BEFORE_EVERY_DATE, "0000-01-01");
});

test("the Demo's wallet commands reach the same rules through runCommand", () => {
  const state = demoState();
  const pocket = runCommand(state, "create_pocket", { accountId: "scb", name: "Purse" }, NOW);
  assert.equal(pocket.balanceSatang, 0);
  assert.throws(
    () => runCommand(state, "create_pocket", { accountId: "card", name: "X" }, NOW),
    /unknown_account/,
  );
  const guess = runCommand(state, "reconcile_guess", { accountId: "scb", pocketId: pocket.id }, NOW);
  assert.equal(guess.counterpartAccountId, "scb");
  assert.throws(
    () => runCommand(state, "reconcile_balance", { input: { accountId: "scb", actualSatang: -1 } }, NOW),
    /negative_balance/,
  );
  assert.throws(
    () => runCommand(state, "add_holding", { input: { accountId: "card" } }, NOW),
    /unknown_account/,
  );
});

test("reconcile_balance refuses balance_changed and writes nothing", () => {
  const state = demoState();
  const computed = scbBalance(state);
  const records = state.records.length;
  const anchors = state.balanceAnchors.length;
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "scb",
          pocketId: null,
          actualSatang: computed,
          localDate: TODAY,
          resolution: null,
          expectedSatang: computed + 1,
        },
        NOW,
      ),
    /balance_changed/,
  );
  assert.equal(state.records.length, records);
  assert.equal(state.balanceAnchors.length, anchors);
  assert.equal(scbBalance(state), computed);
});

test("reconcile_balance with the expected balance saves", () => {
  const state = demoState();
  const computed = scbBalance(state);
  const actual = computed - 12_345;
  reconcileBalance(
    state,
    {
      accountId: "scb",
      pocketId: null,
      actualSatang: actual,
      localDate: TODAY,
      resolution: {
        kind: "spending",
        categoryId: "cat_other_spend",
        countsAsIncome: true,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      },
      expectedSatang: computed,
    },
    NOW,
  );
  assert.equal(scbBalance(state), actual);
});

test("reconcile_balance re-anchors an already checked transfer counterpart", () => {
  const moved = (counterpartAlreadyChecked) => {
    const state = demoState();
    const kbankBefore = slotBalance(state, "kbank", null, TODAY).balanceSatang;
    const actual = scbBalance(state) - 7_000;
    reconcileBalance(
      state,
      {
        accountId: "scb",
        pocketId: null,
        actualSatang: actual,
        localDate: TODAY,
        resolution: {
          kind: "transfer",
          categoryId: null,
          countsAsIncome: true,
          counterpartAccountId: "kbank",
          counterpartPocketId: null,
          note: null,
        },
        counterpartAlreadyChecked,
      },
      NOW,
    );
    return {
      before: kbankBefore,
      kbank: slotBalance(state, "kbank", null, TODAY).balanceSatang,
      scb: scbBalance(state),
      actual,
    };
  };

  const held = moved(true);
  assert.equal(held.kbank, held.before, "the counterpart stays at the balance the person confirmed");
  assert.equal(held.scb, held.actual);

  const shifted = moved(false);
  assert.equal(shifted.kbank, shifted.before + 7_000, "without the flag the transfer moves the counterpart");
});

const SPENDING = {
  kind: "spending",
  categoryId: "cat_other_spend",
  countsAsIncome: true,
  counterpartAccountId: null,
  counterpartPocketId: null,
  note: null,
};

test("a Demo session step on card_ktc saves the signed balance", () => {
  const state = demoState();
  const computed = slotBalance(state, "card_ktc", null, TODAY).balanceSatang;
  const actual = computed === null ? -1_245_000 : computed - 50_000;
  reconcileBalance(
    state,
    {
      accountId: "card_ktc",
      pocketId: null,
      actualSatang: actual,
      localDate: TODAY,
      resolution: computed === null ? null : SPENDING,
      expectedSatang: computed,
    },
    NOW,
  );
  assert.equal(slotBalance(state, "card_ktc", null, TODAY).balanceSatang, actual);
});

test("a card step explained as a transfer from an already checked bank leaves the bank where it was", () => {
  const state = demoState();
  const cardComputed = slotBalance(state, "card_ktc", null, TODAY).balanceSatang;
  const kbankBefore = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  // The card's balance rose 10,000: a payment that came from KBank.
  reconcileBalance(
    state,
    {
      accountId: "card_ktc",
      pocketId: null,
      actualSatang: cardComputed + 10_000,
      localDate: TODAY,
      resolution: {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "kbank",
        counterpartPocketId: null,
        note: null,
      },
      expectedSatang: cardComputed,
      counterpartAlreadyChecked: true,
    },
    NOW,
  );
  assert.equal(slotBalance(state, "kbank", null, TODAY).balanceSatang, kbankBefore);
  assert.equal(slotBalance(state, "card_ktc", null, TODAY).balanceSatang, cardComputed + 10_000);
});

test("a transfer from an already checked bank shrinks the spending adjustment that bank's step wrote", () => {
  const state = demoState();
  const kbankComputed = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  reconcileBalance(
    state,
    {
      accountId: "kbank",
      pocketId: null,
      actualSatang: kbankComputed - 5_000,
      localDate: TODAY,
      resolution: SPENDING,
      expectedSatang: kbankComputed,
      adjustmentId: "adj-kbank",
    },
    NOW,
  );
  const kbankAfterStep = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  assert.equal(state.records.find((record) => record.id === "adj-kbank")?.amountSatang, 5_000);

  const scbComputed = scbBalance(state);
  reconcileBalance(
    state,
    {
      accountId: "scb",
      pocketId: null,
      actualSatang: scbComputed + 5_000,
      localDate: TODAY,
      resolution: {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "kbank",
        counterpartPocketId: null,
        note: null,
      },
      expectedSatang: scbComputed,
      counterpartAlreadyChecked: true,
      counterpartAdjustmentIds: ["adj-kbank"],
    },
    NOW,
  );
  assert.equal(state.records.some((record) => record.id === "adj-kbank"), false);
  assert.equal(slotBalance(state, "kbank", null, TODAY).balanceSatang, kbankAfterStep);
});

test("a transfer with no ids shrinks nothing", () => {
  const state = demoState();
  const kbankComputed = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  reconcileBalance(
    state,
    {
      accountId: "kbank",
      pocketId: null,
      actualSatang: kbankComputed - 5_000,
      localDate: TODAY,
      resolution: SPENDING,
      expectedSatang: kbankComputed,
      adjustmentId: "adj-kbank",
    },
    NOW,
  );
  const scbComputed = scbBalance(state);
  reconcileBalance(
    state,
    {
      accountId: "scb",
      pocketId: null,
      actualSatang: scbComputed + 5_000,
      localDate: TODAY,
      resolution: {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: true,
        counterpartAccountId: "kbank",
        counterpartPocketId: null,
        note: null,
      },
      expectedSatang: scbComputed,
      counterpartAlreadyChecked: true,
    },
    NOW,
  );
  assert.equal(state.records.find((record) => record.id === "adj-kbank")?.amountSatang, 5_000);
});

test("reconcile_balance refuses an adjustment id already taken and writes nothing", () => {
  const state = demoState();
  const computed = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  const records = state.records.length;
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "kbank",
          pocketId: null,
          actualSatang: computed - 1_000,
          localDate: TODAY,
          resolution: SPENDING,
          expectedSatang: computed,
          adjustmentId: state.records[0].id,
        },
        NOW,
      ),
    /adjustment_id_taken/,
  );
  assert.equal(state.records.length, records);
});

test("the Demo counts a split's parts under their own categories and keeps their categories (ADR 0022)", () => {
  const state = buildInitialState(NOW, "en", "1.10.0");
  const args = { periodOffset: 0, kind: "spending", accountIds: null, includeNonBudget: false };
  const totals = () =>
    Object.fromEntries(runCommand(state, "get_summary_data", args, NOW).byCategory.map((c) => [c.categoryId, c.amountSatang]));
  const before = totals();
  const saved = runCommand(
    state,
    "save_record",
    {
      input: {
        kind: "spending",
        amountSatang: 100000,
        localDate: "2026-03-18",
        localTime: "12:00",
        accountId: "cash",
        categoryId: "cat_entertainment",
        payeeRaw: null,
        note: null,
        tagIds: [],
        pocketId: null,
        countsAsIncome: true,
        legs: [{ kind: "category", categoryId: "cat_health", label: null, amountSatang: 40000 }],
      },
    },
    NOW,
  );
  assert.equal(saved.legs.length, 1);
  const after = totals();
  assert.equal((after.cat_entertainment ?? 0) - (before.cat_entertainment ?? 0), 60000);
  assert.equal((after.cat_health ?? 0) - (before.cat_health ?? 0), 40000);

  // A category budget counts only its own part.
  runCommand(state, "upsert_budget", { input: { scopeType: "category", scopeId: "cat_health", periodType: "monthly", limitSatang: 1_000_000, alertThresholdPct: 80 } }, NOW);
  const health = runCommand(state, "get_budgets", { periodOffset: 0, accountIds: null }, NOW).find((b) => b.scopeId === "cat_health");
  const healthBefore = before.cat_health ?? 0;
  assert.equal(health.spentSatang, healthBefore + 40000);

  // A category a split uses cannot be deleted, as in the app.
  for (const used of ["cat_entertainment", "cat_health"]) {
    assert.throws(() => runCommand(state, "delete_category", { id: used }, NOW), /used by a split/);
  }
});
