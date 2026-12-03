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
  assert.equal(bitkub.balanceSatang, 18_600_000);
  assert.equal(bitkub.isComplete, true);
  assert.equal(bitkub.mainInUse, false, "an untouched cash slot does not count");
  assert.equal(bitkub.main.balanceSatang, null);
  assert.equal(bitkub.holdings.length, 1);
  assert.equal(bitkub.holdings[0].symbol, "BITCOIN");
  assert.equal(bitkub.holdings[0].units, "0.062", "the seeded buy adds 0.01 BTC");
  assert.equal(bitkub.holdings[0].valueSatang, 18_600_000);
  assert.equal(bitkub.holdings[0].costSatang, 15_000_000);
  assert.equal(bitkub.holdings[0].gainSatang, 3_600_000);

  assert.equal(wallet(state, "finnomena").holdings[0].symbol, "K-USA-A(A)");
  assert.equal(payload(state).investedSatang, 22_100_000);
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
  assert.equal(btc.valueSatang, 31_200_000);
  assert.equal(btc.priceSource, "buy", "the seeded buy is the newest price");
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

test("removing a holding deletes it and its checks, and its buy keeps the app listed", () => {
  const state = demoState();
  const before = payload(state).investedSatang;
  runCommand(state, "remove_holding", { holdingId: "holding-demo-btc" }, NOW);
  assert.ok(!state.holdings.some((holding) => holding.id === "holding-demo-btc"));
  assert.ok(!state.holdingChecks.some((check) => check.holdingId === "holding-demo-btc"));
  assert.equal(payload(state).investedSatang, before - 18_600_000);
  const bitkub = wallet(state, "bitkub");
  assert.equal(bitkub.mainInUse, false, "the buy's target is the holding, not the cash slot");
  assert.deepEqual(bitkub.holdings, []);
  assert.equal(bitkub.balanceSatang, null);
});

test("a Demo buy subtracts from its source slot and prices the holding", () => {
  const state = demoState();
  // The seeded K PLUS → Bitkub buy paid 30,000 ฿ out of the K PLUS cash slot.
  const sourceBefore = wallet(state, "kbank").main.balanceSatang;
  assert.ok(sourceBefore !== null);
  assert.equal(wallet(state, "bitkub").main.balanceSatang, null, "the buy adds no cash");

  const before = wallet(state, "bitkub").holdings[0];
  runCommand(
    state,
    "buy_holding",
    {
      input: {
        holdingId: "holding-demo-btc",
        record: {
          kind: "transfer",
          amountSatang: 290_000,
          localDate: "2026-03-18",
          accountId: "kbank",
          tagIds: [],
          units: "0.001",
        },
      },
    },
    NOW,
  );
  const after = wallet(state, "bitkub").holdings[0];
  assert.equal(after.units, "0.063");
  assert.equal(after.costSatang, before.costSatang + 290_000);
  assert.equal(after.valueSatang, 18_270_000);
  assert.equal(after.priceSource, "buy");
  assert.equal(wallet(state, "kbank").main.balanceSatang, sourceBefore - 290_000);
});

test("a Demo buy into a new holding writes its starting check before every buy", () => {
  const state = demoState();
  const before = state.holdings.length;
  runCommand(
    state,
    "buy_holding",
    {
      input: {
        newHolding: {
          accountId: "innovestx",
          assetClass: "stock",
          market: "th",
          name: "PTT",
        },
        record: {
          kind: "transfer",
          amountSatang: 3_000_000,
          localDate: "2026-03-18",
          accountId: "kbank",
          tagIds: [],
          units: "100",
        },
      },
    },
    NOW,
  );
  const holding = state.holdings[before];
  assert.ok(holding);
  const checks = state.holdingChecks.filter((check) => check.holdingId === holding.id);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].units, "0");
  assert.equal(checks[0].valueSatang, null);
  assert.equal(checks[0].costSatang, 0);
  assert.equal(checks[0].localDate, "0000-01-01", "the starting check sorts before every buy");
  const buy = state.records.find((record) => record.toHoldingId === holding.id);
  assert.ok(buy);
  assert.ok(Date.parse(checks[0].setAt) < Date.parse(buy.createdAt));

  const innovestx = wallet(state, "innovestx");
  assert.equal(innovestx.account.enabled, true);
  assert.equal(innovestx.holdings[0].units, "100");
  assert.equal(innovestx.holdings[0].costSatang, 3_000_000);
  assert.equal(innovestx.holdings[0].valueSatang, 3_000_000);
  assert.equal(innovestx.holdings[0].priceSource, "buy");
});

test("a Demo buy dated before a new holding's first buy still counts", () => {
  const state = demoState();
  const buy = (input) => runCommand(state, "buy_holding", { input }, NOW);
  const record = {
    kind: "transfer",
    amountSatang: 100_000,
    localDate: "2026-03-18",
    accountId: "kbank",
    tagIds: [],
    units: "1",
  };
  buy({
    newHolding: { accountId: "bitkub", assetClass: "crypto", market: null, name: "ETH" },
    record,
  });
  const holdingId = state.holdings.find((holding) => holding.name === "ETH").id;
  buy({ holdingId, record: { ...record, localDate: "2026-03-11" } });

  const holding = wallet(state, "bitkub").holdings.find((item) => item.id === holdingId);
  assert.equal(holding.units, "2", "both buys are after the starting check");
  assert.equal(holding.costSatang, 200_000);
});

test("a Demo buy re-dated before its new holding's starting check keeps its units", () => {
  const state = demoState();
  const buy = (input) => runCommand(state, "buy_holding", { input }, NOW);
  buy({
    newHolding: { accountId: "bitkub", assetClass: "crypto", market: null, name: "ETH" },
    record: {
      kind: "transfer",
      amountSatang: 100_000,
      localDate: "2026-03-18",
      accountId: "kbank",
      tagIds: [],
      units: "1",
    },
  });
  const holdingId = state.holdings.find((holding) => holding.name === "ETH").id;
  const saved = state.records.find((item) => item.toHoldingId === holdingId);
  assert.ok(saved);
  runCommand(
    state,
    "save_record",
    {
      input: {
        id: saved.id,
        kind: "transfer",
        amountSatang: 100_000,
        localDate: "2026-03-17",
        accountId: "kbank",
        tagIds: [],
        toHoldingId: holdingId,
        units: "1",
      },
    },
    NOW,
  );

  const holding = wallet(state, "bitkub").holdings.find((item) => item.id === holdingId);
  assert.equal(holding.units, "1", "the buy still counts after its date moves");
  assert.equal(holding.costSatang, 100_000);
});

test("a Demo future-dated new holding buy waits for its day", () => {
  const state = demoState();
  const buy = (input) => runCommand(state, "buy_holding", { input }, NOW);
  buy({
    newHolding: { accountId: "bitkub", assetClass: "crypto", market: null, name: "ETH" },
    record: {
      kind: "transfer",
      amountSatang: 100_000,
      localDate: "2026-03-25",
      accountId: "kbank",
      tagIds: [],
      units: "1",
    },
  });
  const holdingId = state.holdings.find((holding) => holding.name === "ETH").id;
  runCommand(
    state,
    "update_holding",
    {
      input: {
        holdingId,
        name: "ETH",
        units: "5",
        valueSatang: 500_000,
        costSatang: null,
      },
    },
    NOW,
  );
  const holdingAt = (now) =>
    runCommand(state, "get_wallets", {}, now)
      .wallets.find((item) => item.account.id === "bitkub")
      .holdings.find((item) => item.id === holdingId);

  assert.equal(holdingAt(NOW).units, "5", "the future buy has not arrived");
  assert.equal(
    holdingAt(new Date(2026, 2, 25, 12)).units,
    "6",
    "the future buy counts on its day",
  );
});

test("a Demo statement row edited into a buy adds units and no cash", () => {
  const state = demoState();
  const save = (input) => runCommand(state, "save_record", { input }, NOW);
  const saved = save({
    kind: "spending",
    amountSatang: 50_000,
    localDate: "2026-03-18",
    accountId: "kbank",
    tagIds: [],
  });
  const statement = state.records.find((item) => item.id === saved.id);
  assert.ok(statement);
  statement.source = "pdf_statement";
  const balanceBefore = wallet(state, "kbank").main.balanceSatang;
  const unitsBefore = wallet(state, "bitkub").holdings.find(
    (item) => item.id === "holding-demo-btc",
  ).units;
  assert.equal(unitsBefore, "0.062");

  save({
    id: saved.id,
    kind: "transfer",
    amountSatang: 50_000,
    localDate: "2026-03-18",
    accountId: "kbank",
    tagIds: [],
    toHoldingId: "holding-demo-btc",
    units: "1",
  });

  const holding = wallet(state, "bitkub").holdings.find(
    (item) => item.id === "holding-demo-btc",
  );
  assert.equal(holding.units, "1.062", "the statement buy adds its unit whatever its source");
  assert.equal(
    wallet(state, "kbank").main.balanceSatang,
    balanceBefore,
    "a statement row's money stays out of balances",
  );
});

test("the Demo refuses a buy the backend refuses and rolls the new holding back", () => {
  const state = demoState();
  const buy = (input) => runCommand(state, "buy_holding", { input }, NOW);
  const record = {
    kind: "transfer",
    amountSatang: 30_000,
    localDate: "2026-03-18",
    accountId: "kbank",
    tagIds: [],
    units: "0.001",
  };
  assert.throws(() => buy({ record }), /buy_target_invalid/);
  assert.throws(
    () =>
      buy({
        holdingId: "holding-demo-btc",
        newHolding: { accountId: "kbank", assetClass: "crypto", market: null, name: "ETH" },
        record,
      }),
    /buy_target_invalid/,
  );
  assert.throws(
    () => buy({ holdingId: "holding-demo-btc", record: { ...record, kind: "spending" } }),
    /buy_kind_invalid/,
  );
  assert.throws(() => buy({ holdingId: "nope", record }), /unknown_holding/);
  assert.throws(
    () => buy({ holdingId: "holding-demo-btc", record: { ...record, units: "0" } }),
    /units_invalid/,
  );
  assert.throws(
    () => buy({ holdingId: "holding-demo-btc", record: { ...record, units: "abc" } }),
    /units_invalid/,
  );
  assert.throws(
    () =>
      buy({
        holdingId: "holding-demo-btc",
        record: { ...record, recurringFrequency: "monthly" },
      }),
    /buy_not_recurring/,
  );
  // As in Rust: an empty holding id is no holding, and "none" is no repeat.
  assert.throws(() => buy({ holdingId: "", record }), /buy_target_invalid/);
  assert.doesNotThrow(() =>
    buy({ holdingId: "holding-demo-btc", record: { ...record, recurringFrequency: "none" } }),
  );
  const emptyTarget = runCommand(
    state,
    "save_record",
    { input: { ...record, toHoldingId: "" } },
    NOW,
  );
  assert.equal(emptyTarget.toHoldingId, null, "an empty toHoldingId means no holding");

  const before = state.holdings.length;
  assert.throws(
    () =>
      buy({
        newHolding: { accountId: "innovestx", assetClass: "crypto", market: null, name: "ETH" },
        record: { ...record, units: "0" },
      }),
    /units_invalid/,
  );
  assert.equal(state.holdings.length, before, "the new holding is rolled back");
  assert.equal(
    state.accounts.find((account) => account.id === "innovestx")?.enabled,
    false,
    "the Wallet's enabled flag is rolled back too",
  );
});

test("a Demo buy from the holding's own Wallet cash is accepted", () => {
  const state = demoState();
  const input = {
    holdingId: "holding-demo-btc",
    record: {
      kind: "transfer",
      amountSatang: 30_000,
      localDate: "2026-03-18",
      accountId: "bitkub",
      pocketId: null,
      toAccountId: "kbank",
      toPocketId: "pocket-kbank-savings",
      tagIds: [],
      units: "0.001",
    },
  };
  const payloadAfter = runCommand(state, "buy_holding", { input }, NOW);
  const buy = state.records.find(
    (record) => record.toHoldingId === "holding-demo-btc" && record.amountSatang === 30_000,
  );
  assert.ok(buy);
  assert.equal(buy.toAccountId, "bitkub");
  assert.equal(buy.toPocketId, null);
  const bitkub = payloadAfter.wallets.find((row) => row.account.id === "bitkub");
  assert.equal(bitkub.main.balanceSatang, null, "the buy adds no cash to the app");
});

test("every holding command api.ts invokes has a Demo handler", () => {
  for (const command of ["add_holding", "buy_holding", "update_holding", "remove_holding"]) {
    assert.ok(HANDLED_COMMANDS.includes(command), `${command} is handled`);
  }
});
