// The Demo's credit card follows the engine's card rules (ADR 0020 sections 4 and 5): a card
// takes a signed balance, owed = −balance, and no other wallet does. See src/lib/demo/wallet.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInitialState, localDate } from "../../src/lib/demo/data.ts";
import { reconcileBalance, slotBalance, walletsPayload } from "../../src/lib/demo/wallet.ts";

const NOW = new Date(2026, 2, 18, 12);
const TODAY = localDate(NOW);

function demoState() {
  return buildInitialState(NOW, "en", "1.7.0");
}

function cardWallet(state) {
  return walletsPayload(state, TODAY).wallets.find((wallet) => wallet.account.id === "card");
}

test("a Demo card takes the amount it owes as a negative balance, and owedSatang follows it", () => {
  const state = demoState();
  // The first check of an unchecked card needs no resolution: it sets the starting point.
  reconcileBalance(
    state,
    { accountId: "card", pocketId: null, actualSatang: -820_000, localDate: TODAY, resolution: null },
    NOW,
  );
  const payload = walletsPayload(state, TODAY);
  const card = cardWallet(state);
  assert.equal(card.main.balanceSatang, slotBalance(state, "card", null, TODAY).balanceSatang);
  assert.equal(payload.owedSatang, -card.balanceSatang);
  assert.ok(payload.owedSatang > 0, "a card that owes money adds to owedSatang");
});

test("a Demo card in credit takes a positive balance, which lowers owedSatang and adds to the total", () => {
  const state = demoState();
  reconcileBalance(
    state,
    { accountId: "card", pocketId: null, actualSatang: -820_000, localDate: TODAY, resolution: null },
    NOW,
  );
  const computed = slotBalance(state, "card", null, TODAY).balanceSatang;
  const before = walletsPayload(state, TODAY);
  // A refund larger than the amount owed: the card holds 200 ฿ of credit, booked as income that
  // does not count as income (the refund wording waits for PR 2).
  reconcileBalance(
    state,
    {
      accountId: "card",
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
  assert.equal(slotBalance(state, "card", null, TODAY).balanceSatang, 20_000);
  assert.equal(after.owedSatang, -20_000);
  assert.equal(after.totalAssetsSatang, before.totalAssetsSatang - computed + 20_000);
});

test("a Demo card refuses paybacks, and a bank still refuses a negative balance", () => {
  const state = demoState();
  assert.throws(
    () =>
      reconcileBalance(
        state,
        {
          accountId: "card",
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
