import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ASSET_CLASS_COLOR,
  ASSET_CLASS_ICON,
  ASSET_CLASSES,
  cleanUnitsInput,
  formatUnits,
  gainPercent,
  parseBahtInput,
  parseUnitsInput,
} from "../../src/lib/holdings.ts";
import { HANDLED_COMMANDS, runCommand } from "../../src/lib/demo/commands.ts";
import { buildInitialState } from "../../src/lib/demo/data.ts";

const NOW = new Date(2026, 2, 18, 12);

function demoState() {
  return buildInitialState(NOW, "en", "1.7.0");
}

function payload(state) {
  return runCommand(state, "get_wallets", {}, NOW);
}

function wallet(state, id) {
  return payload(state).wallets.find((candidate) => candidate.account.id === id);
}

const BTC_INPUT = {
  accountId: "bitkub",
  assetClass: "crypto",
  market: null,
  name: "BTC",
  units: "1",
  valueSatang: 1_000_000,
  costSatang: 900_000,
};

test("the units field strips commas and spaces before it is parsed", () => {
  assert.equal(cleanUnitsInput(" 1,250.5 "), "1250.5");
  assert.equal(parseUnitsInput("007.50"), "7.5");
  assert.equal(parseUnitsInput("0"), "0");
  assert.equal(parseUnitsInput("0.000"), "0");
  assert.equal(parseUnitsInput("1,000"), "1000");
  assert.equal(parseUnitsInput("999999999999"), "999999999999");
  assert.equal(parseUnitsInput("0000000000007"), "7", "13 integer digits, leading zeros included");
  assert.equal(
    parseUnitsInput("00000000000007"),
    null,
    "14 integer digits are refused even when they pad a small value",
  );
  assert.equal(parseUnitsInput("0.123456789012345678"), "0.123456789012345678");
  assert.equal(
    parseUnitsInput("1.000000000000000001"),
    "1.000000000000000001",
    "the stored text keeps what the person typed",
  );
});

test("a units string outside the backend's grammar is refused", () => {
  for (const text of ["", ".5", "5.", "-1", "1e3", "1.2.3", "12345678901234", "0.1234567890123456789", "1000000000001"]) {
    assert.equal(parseUnitsInput(text), null, `${text} is refused`);
  }
});

test("the baht field rounds half up to whole satang", () => {
  assert.equal(parseBahtInput("2,922.50"), 292_250);
  assert.equal(parseBahtInput("0"), 0);
  assert.equal(parseBahtInput("10.004"), 1_000);
  assert.equal(parseBahtInput("10.005"), 1_001);
  assert.equal(parseBahtInput("0.5"), 50);
  assert.equal(parseBahtInput("-1"), null);
  assert.equal(parseBahtInput("1000000000000.01"), null);
  assert.equal(parseBahtInput("abc"), null);
});

test("units format with thousands separators and a gain is a percentage of cost", () => {
  assert.equal(formatUnits("1250.5"), "1,250.5");
  assert.equal(formatUnits("0"), "0");
  assert.equal(formatUnits("1234567.0001"), "1,234,567.0001");
  assert.equal(gainPercent(15_000, 12_000), 25);
  assert.equal(gainPercent(9_000, 12_000), -25);
  assert.equal(gainPercent(null, 12_000), null);
  assert.equal(gainPercent(15_000, null), null);
  assert.equal(gainPercent(15_000, 0), null);
});

test("every asset class has its own icon and badge colour", () => {
  assert.deepEqual([...ASSET_CLASSES], ["fund", "stock", "crypto", "gold"]);
  const icons = ASSET_CLASSES.map((assetClass) => ASSET_CLASS_ICON[assetClass]);
  const colors = ASSET_CLASSES.map((assetClass) => ASSET_CLASS_COLOR[assetClass]);
  assert.equal(new Set(icons).size, icons.length);
  assert.equal(new Set(colors).size, colors.length);
  for (const color of colors) assert.match(color, /^#[0-9A-F]{6}$/);
});

test("the Demo seeds two investments and leaves the other apps disabled", () => {
  const state = demoState();
  const investAccounts = state.accounts.filter((account) => account.kind === "invest");
  assert.equal(investAccounts.length, 58);
  assert.deepEqual(
    investAccounts.filter((account) => account.enabled).map((account) => account.id),
    ["bitkub", "finnomena"],
  );

  const bitkub = wallet(state, "bitkub");
  assert.equal(bitkub.balanceSatang, 15_000_000);
  assert.equal(bitkub.isComplete, true);
  assert.equal(bitkub.mainInUse, false, "an untouched cash slot does not count");
  assert.equal(bitkub.main.balanceSatang, null);
  assert.equal(bitkub.holdings.length, 1);
  assert.equal(bitkub.holdings[0].symbol, "BITCOIN");
  assert.equal(bitkub.holdings[0].valueSatang, 15_000_000);
  assert.equal(bitkub.holdings[0].costSatang, 12_000_000);
  assert.equal(bitkub.holdings[0].gainSatang, 3_000_000);

  assert.equal(wallet(state, "finnomena").holdings[0].symbol, "K-USA-A(A)");
  assert.equal(payload(state).investedSatang, 18_500_000);
  assert.ok(
    !payload(state).availableAccounts.some((account) => account.id === "bitkub"),
    "a listed app is not offered again",
  );
});

test("adding a holding enables a disabled app and lists it", () => {
  const state = demoState();
  assert.ok(
    payload(state).availableAccounts.some((account) => account.kind === "invest"),
    "the 56 untouched apps stay available to add",
  );

  runCommand(
    state,
    "add_holding",
    {
      input: {
        accountId: "innovestx",
        assetClass: "stock",
        market: "th",
        name: " PTT ",
        units: "100",
        valueSatang: 3_000_000,
        costSatang: null,
      },
    },
    NOW,
  );
  const innovestx = wallet(state, "innovestx");
  assert.equal(innovestx.account.enabled, true);
  assert.equal(innovestx.holdings[0].name, "PTT");
  assert.equal(innovestx.holdings[0].symbol, "PTT");
  assert.equal(innovestx.holdings[0].market, "th");
  assert.equal(innovestx.balanceSatang, 3_000_000);
});

test("a new check with units only keeps the last price it saw", () => {
  const state = demoState();
  runCommand(
    state,
    "update_holding",
    {
      input: {
        holdingId: "holding-demo-btc",
        name: "Bitcoin",
        units: "0.104",
        valueSatang: null,
        costSatang: null,
      },
    },
    NOW,
  );
  const btc = wallet(state, "bitkub").holdings[0];
  assert.equal(btc.units, "0.104", "the newest check carries the units");
  assert.equal(btc.valueSatang, 30_000_000);
  assert.equal(btc.priceSource, "check");
  assert.equal(btc.costSatang, null, "cost is not carried forward");
  assert.equal(btc.gainSatang, null);

  runCommand(
    state,
    "update_holding",
    {
      input: {
        holdingId: "holding-demo-btc",
        name: "Bitcoin",
        units: "0",
        valueSatang: null,
        costSatang: null,
      },
    },
    NOW,
  );
  assert.equal(wallet(state, "bitkub").holdings[0].valueSatang, 0, "a sold-out holding is worth 0");
});

test("the Demo refuses what the backend refuses", () => {
  const state = demoState();
  const add = (input) => runCommand(state, "add_holding", { input }, NOW);

  assert.throws(() => add({ ...BTC_INPUT, accountId: "nope" }), /unknown_account/);
  assert.throws(() => add({ ...BTC_INPUT, accountId: "cash" }), /unknown_account/);
  assert.throws(() => add({ ...BTC_INPUT, assetClass: "bond" }), /asset_class_invalid/);
  assert.throws(() => add({ ...BTC_INPUT, name: "   " }), /holding_name_invalid/);
  assert.throws(() => add({ ...BTC_INPUT, name: "x".repeat(41) }), /holding_name_invalid/);
  assert.throws(() => add({ ...BTC_INPUT, units: "1,000" }), /units_invalid/);
  assert.throws(() => add({ ...BTC_INPUT, valueSatang: -1 }), /amount_invalid/);
  assert.throws(() => add({ ...BTC_INPUT, valueSatang: 100_000_000_000_001 }), /amount_invalid/);
  assert.throws(
    () => add({ ...BTC_INPUT, assetClass: "stock", market: null }),
    /market_invalid/,
  );
  assert.throws(
    () => add({ ...BTC_INPUT, assetClass: "stock", market: "hk" }),
    /market_invalid/,
  );
  assert.throws(() => add({ ...BTC_INPUT, market: "th" }), /market_invalid/);

  add({ ...BTC_INPUT, accountId: "scb" });
  assert.throws(() => add({ ...BTC_INPUT, accountId: "scb" }), /holding_taken/);
  assert.throws(
    () =>
      runCommand(
        state,
        "update_holding",
        { input: { holdingId: "nope", name: "X", units: "1", valueSatang: null, costSatang: null } },
        NOW,
      ),
    /unknown_holding/,
  );
  assert.throws(() => runCommand(state, "remove_holding", { holdingId: "nope" }, NOW), /unknown_holding/);
});

test("removing a holding deletes it and its checks, and the app leaves the list", () => {
  const state = demoState();
  const before = payload(state).investedSatang;
  runCommand(state, "remove_holding", { holdingId: "holding-demo-btc" }, NOW);
  assert.ok(!state.holdings.some((holding) => holding.id === "holding-demo-btc"));
  assert.ok(!state.holdingChecks.some((check) => check.holdingId === "holding-demo-btc"));
  assert.equal(payload(state).investedSatang, before - 15_000_000);
  assert.equal(
    payload(state).wallets.some((row) => row.account.id === "bitkub"),
    false,
    "a Wallet with no slot and no holding has no activity to list",
  );
});

test("every holding command api.ts invokes has a Demo handler", () => {
  for (const command of ["add_holding", "update_holding", "remove_holding"]) {
    assert.ok(HANDLED_COMMANDS.includes(command), `${command} is handled`);
  }
});
