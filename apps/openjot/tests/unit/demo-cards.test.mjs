// The Demo's credit cards follow the engine's card rules (ADR 0020 sections 1 to 5): a card
// takes a signed balance, owed = −balance, and no other wallet does. See src/lib/demo/wallet.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInitialState, localDate } from "../../src/lib/demo/data.ts";
import {
  reconcileBalance,
  reconcileGuess,
  removeWallet,
  slotBalance,
  walletsPayload,
} from "../../src/lib/demo/wallet.ts";

const NOW = new Date(2026, 2, 18, 12);
const TODAY = localDate(NOW);

function demoState() {
  return buildInitialState(NOW, "en", "1.7.0");
}

function cardWallet(state, id = "card_kbank") {
  return walletsPayload(state, TODAY).wallets.find((wallet) => wallet.account.id === id);
}

// KTC is the Demo's one listed card (see the KTC test below), so it is in every owedSatang.
const KTC_OWED = 985_000;

test("a Demo card takes the amount it owes as a negative balance, and owedSatang follows it", () => {
  const state = demoState();
  // The first check of an unchecked card needs no resolution: it sets the starting point.
  reconcileBalance(
    state,
    { accountId: "card_kbank", pocketId: null, actualSatang: -820_000, localDate: TODAY, resolution: null },
    NOW,
  );
  const payload = walletsPayload(state, TODAY);
  const card = cardWallet(state);
  assert.equal(card.main.balanceSatang, slotBalance(state, "card_kbank", null, TODAY).balanceSatang);
  assert.equal(payload.owedSatang, KTC_OWED - card.balanceSatang);
  assert.ok(card.balanceSatang < 0, "a card that owes money adds to owedSatang");
});

test("a Demo card in credit takes a positive balance, which lowers owedSatang and adds to the total", () => {
  const state = demoState();
  reconcileBalance(
    state,
    { accountId: "card_kbank", pocketId: null, actualSatang: -820_000, localDate: TODAY, resolution: null },
    NOW,
  );
  const computed = slotBalance(state, "card_kbank", null, TODAY).balanceSatang;
  const before = walletsPayload(state, TODAY);
  // A refund larger than the amount owed: the card holds 200 ฿ of credit, booked as income that
  // does not count as income.
  reconcileBalance(
    state,
    {
      accountId: "card_kbank",
      pocketId: null,
      actualSatang: 20_000,
      localDate: TODAY,
      expectedSatang: computed,
      resolution: {
        kind: "income",
        categoryId: null,
        countsAsIncome: false,
        counterpartAccountId: null,
        counterpartPocketId: null,
        note: null,
      },
    },
    NOW,
  );
  const after = walletsPayload(state, TODAY);
  assert.equal(slotBalance(state, "card_kbank", null, TODAY).balanceSatang, 20_000);
  assert.equal(after.owedSatang, KTC_OWED - 20_000);
  assert.equal(after.totalAssetsSatang, before.totalAssetsSatang - computed + 20_000);
});

test("a Demo card refuses paybacks, and a bank still refuses a negative balance", () => {
  const state = demoState();
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "card_kbank",
          pocketId: null,
          actualSatang: -100_000,
          localDate: TODAY,
          resolution: null,
          paybacks: [{ debtId: "debt-none", amountSatang: 1_000 }],
        },
        NOW,
      ),
    /invalid_payback/,
  );
  assert.throws(
    () =>
      reconcileBalance(
        state,
        { accountId: "scb", pocketId: null, actualSatang: -1, localDate: TODAY, resolution: null },
        NOW,
      ),
    /negative_balance/,
  );
});

test("the Demo's KTC card owes its anchor's 8,200 ฿ plus the three purchases after it", () => {
  const state = demoState();
  const ktc = cardWallet(state, "card_ktc");
  // 8,200 ฿ at the start of the month, then 520 + 380 + 750 ฿ of purchases dated after it.
  assert.equal(ktc.balanceSatang, -985_000);
  assert.equal(ktc.main.checkedAt !== null, true);
  assert.equal(walletsPayload(state, TODAY).owedSatang, KTC_OWED);
});

test("the Demo lists only KTC of the eight cards, and offers the other seven in Add wallet", () => {
  const payload = walletsPayload(demoState(), TODAY);
  assert.deepEqual(payload.wallets.filter((wallet) => wallet.account.kind === "card").map((wallet) => wallet.account.id), ["card_ktc"]);
  assert.equal(payload.availableAccounts.filter((account) => account.kind === "card").length, 7);
});

test("a Demo statement record on a bank moves nothing (ADR 0020 section 3)", () => {
  const state = demoState();
  const before = slotBalance(state, "kbank", null, TODAY).balanceSatang;
  state.records.push({
    id: "rec-statement-on-bank",
    kind: "spending",
    amountSatang: 50_000,
    currency: "THB",
    localDate: TODAY,
    localTime: "10:00",
    accountId: "kbank",
    categoryId: null,
    payeeRaw: "Statement line",
    note: null,
    source: "pdf_statement",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: NOW.toISOString(),
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
  });
  assert.equal(slotBalance(state, "kbank", null, TODAY).balanceSatang, before);
});

test("a Demo card that owes money is refused on removal with the card error, and stays listed", () => {
  const state = demoState();
  assert.throws(() => removeWallet(state, "card_ktc", TODAY), /card_has_balance/);
  assert.equal(state.accounts.find((account) => account.id === "card_ktc").enabled, true);
});

test("a Demo card paid to 0 can be removed", () => {
  const state = demoState();
  // Owing less by 9,850 ฿ is a transfer from a bank, the unrecorded bill payment (ADR 0020 section 5).
  reconcileBalance(
    state,
    {
      accountId: "card_ktc",
      pocketId: null,
      actualSatang: 0,
      localDate: TODAY,
      resolution: {
        kind: "transfer",
        categoryId: null,
        countsAsIncome: false,
        counterpartAccountId: "kbank",
        counterpartPocketId: null,
        note: null,
      },
    },
    NOW,
  );
  assert.equal(slotBalance(state, "card_ktc", null, TODAY).balanceSatang, 0);
  removeWallet(state, "card_ktc", TODAY);
  assert.equal(state.accounts.find((account) => account.id === "card_ktc").enabled, false);
});

test("Pay the bill's From guess works on a card instead of throwing", () => {
  const guess = reconcileGuess(demoState(), "card_ktc", null, TODAY);
  assert.notEqual(guess.counterpartAccountId, "card_ktc");
  assert.ok(guess.counterpartAccountId !== null, "a Demo card has a counterpart to guess");
});
