// The Wallet tab's header split: cash is what the cards owe added back, less the investments
// (ADR 0020 section 4). See src/lib/walletTotals.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heroSplit } from "../../src/lib/walletTotals.ts";

test("with no card, cash is the total less the investments", () => {
  const split = heroSplit({ totalAssetsSatang: 100_000, investedSatang: 30_000, owedSatang: 0 });
  assert.equal(split.cash, 70_000);
  assert.equal(split.invested, 30_000);
  assert.equal(split.cashWidth, 70);
  assert.equal(split.investedWidth, 30);
});

test("with a card owing, cash is the bank money behind the net total, less the investments", () => {
  // The total is net of the 200 owed; the bank money behind it is 1,200.
  const split = heroSplit({ totalAssetsSatang: 80_000, investedSatang: 30_000, owedSatang: 20_000 });
  assert.equal(split.cash, 70_000);
});

test("with a card in credit, the credit is taken off the cash", () => {
  // The total is net of a 200 credit; the bank money behind it is 800.
  const split = heroSplit({ totalAssetsSatang: 100_000, investedSatang: 30_000, owedSatang: -20_000 });
  assert.equal(split.cash, 50_000);
});

test("cash below 0 has no split to show", () => {
  assert.equal(heroSplit({ totalAssetsSatang: 10_000, investedSatang: 30_000, owedSatang: 0 }), null);
  assert.equal(heroSplit({ totalAssetsSatang: 100_000, investedSatang: 0, owedSatang: 0 }), null);
  assert.equal(heroSplit(null), null);
});

test("a tiny part keeps a 3% floor, and the bar never fills past 97%", () => {
  // 1 ฿ of cash against 99,999 ฿ invested: 0.001% of the bar, shown at the 3% floor.
  const floor = heroSplit({ totalAssetsSatang: 100_000, investedSatang: 99_999, owedSatang: 0 });
  assert.equal(floor.cash, 1);
  assert.equal(floor.cashWidth, 3);
  // Nothing invested is no split at all, and an almost-all-cash bar caps at 97%.
  const capped = heroSplit({ totalAssetsSatang: 100_000, investedSatang: 1, owedSatang: 0 });
  assert.equal(capped.cashWidth, 97);
});
