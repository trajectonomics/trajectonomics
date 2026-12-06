// The wallet list's four sort modes, the up/down reorder step, and the storage that keeps
// the person's choice. The module is pure except the storage helpers, which take a
// `Storage` in the tests so no test depends on a browser.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_WALLET_SORT,
  WALLET_ORDER_KEY,
  WALLET_SORT_KEY,
  WALLET_SORT_MODES,
  isWalletSortMode,
  loadWalletOrder,
  loadWalletSortMode,
  moveWalletOrder,
  saveWalletOrder,
  saveWalletSortMode,
  sortWallets,
} from "../../src/lib/walletSort.ts";

const wallet = (id, nameEn, nameTh, balanceSatang) => ({
  account: { id, nameEn, nameTh },
  balanceSatang,
});

const WALLETS = [
  wallet("a", "Alpha", "อัลฟา", 100_00),
  wallet("b", "Beta", "เบตา", null),
  wallet("c", "Charlie", "ชาร์ลี", 900_00),
  wallet("d", "Delta", "เดลตา", 100_00),
];

const ids = (wallets) => wallets.map((item) => item.account.id);

/** A Storage stand-in that keeps values in a Map, with the two methods the module uses. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
}

test("the default is the backend's order: highest balance first", () => {
  assert.equal(DEFAULT_WALLET_SORT, "balance_desc");
  assert.deepEqual(ids(sortWallets(WALLETS, "balance_desc", [])), ["c", "a", "d", "b"]);
});

test("balance_desc puts the unknown balance last and breaks a tie by English name", () => {
  const wallets = [
    wallet("x", "Zulu", "ซูลู", null),
    wallet("y", "Yankee", "แยงกี", 500_00),
    wallet("z", "Xray", "เอ็กซ์เรย์", 500_00),
    wallet("w", "Whiskey", "วิสกี้", null),
  ];
  assert.deepEqual(ids(sortWallets(wallets, "balance_desc", [])), ["z", "y", "w", "x"]);
});

test("two wallets with the same name and balance keep their input order", () => {
  const twins = [
    wallet("first", "Same", "เหมือนกัน", 500_00),
    wallet("second", "Same", "เหมือนกัน", 500_00),
  ];
  assert.deepEqual(ids(sortWallets(twins, "balance_desc", [])), ["first", "second"]);
  assert.deepEqual(ids(sortWallets(twins, "balance_asc", [])), ["first", "second"]);
  assert.deepEqual(ids(sortWallets(twins, "name", [])), ["first", "second"]);
});

test("balance_asc puts the lowest balance first, still with the unknown last", () => {
  assert.deepEqual(ids(sortWallets(WALLETS, "balance_asc", [])), ["a", "d", "c", "b"]);
  const ties = [
    wallet("z", "Zulu", "ซูลู", null),
    wallet("b", "Beta", "เบตา", 0),
    wallet("a", "Alpha", "อัลฟา", 0),
  ];
  assert.deepEqual(ids(sortWallets(ties, "balance_asc", [])), ["a", "b", "z"]);
});

test("a wallet with no known balance sorts last in both directions", () => {
  const onlyUnknown = [wallet("n", "November", "พฤศจิกายน", null)];
  assert.deepEqual(ids(sortWallets(onlyUnknown, "balance_desc", [])), ["n"]);
  assert.deepEqual(ids(sortWallets(onlyUnknown, "balance_asc", [])), ["n"]);
  const mixed = [wallet("n", "November", "พฤศจิกายน", null), wallet("d", "Delta", "เดลตา", 1)];
  assert.deepEqual(ids(sortWallets(mixed, "balance_desc", [])), ["d", "n"]);
  assert.deepEqual(ids(sortWallets(mixed, "balance_asc", [])), ["d", "n"]);
});

test("name sorts by the Language on screen", () => {
  assert.deepEqual(ids(sortWallets(WALLETS, "name", [])), ["a", "b", "c", "d"]);
  // Thai alphabetical order: เดลตา (ด), เบตา (บ), ชาร์ลี (ช)... so the Thai names differ.
  const thai = [
    wallet("k", "Kbank", "กสิกร", 1),
    wallet("s", "SCB", "ไทยพาณิชย์", 2),
    wallet("b", "Bangkok Bank", "กรุงเทพ", 3),
  ];
  assert.deepEqual(ids(sortWallets(thai, "name", [], "th")), ["b", "k", "s"]);
  assert.deepEqual(ids(sortWallets(thai, "name", [], "en")), ["b", "k", "s"]);
  assert.deepEqual(ids(sortWallets(thai, "name", [])), ["b", "k", "s"]);
});

test("custom follows the saved ids, then the rest in their input order", () => {
  assert.deepEqual(ids(sortWallets(WALLETS, "custom", ["c", "a", "d", "b"])), ["c", "a", "d", "b"]);
  // A wallet the saved order does not name keeps its place at the end.
  assert.deepEqual(ids(sortWallets(WALLETS, "custom", ["b", "c"])), ["b", "c", "a", "d"]);
  // An id no wallet has is ignored, and a repeated id takes its first place.
  assert.deepEqual(ids(sortWallets(WALLETS, "custom", ["gone", "d", "d", "b"])), ["d", "b", "a", "c"]);
  // No saved order is the input order.
  assert.deepEqual(ids(sortWallets(WALLETS, "custom", [])), ["a", "b", "c", "d"]);
});

test("sorting never mutates the list it was given", () => {
  const original = [...WALLETS];
  sortWallets(WALLETS, "balance_desc", []);
  sortWallets(WALLETS, "balance_asc", []);
  sortWallets(WALLETS, "name", []);
  sortWallets(WALLETS, "custom", ["c"]);
  assert.deepEqual(WALLETS, original);
});

test("an empty list stays empty in every mode", () => {
  for (const mode of WALLET_SORT_MODES) {
    assert.deepEqual(sortWallets([], mode, []), []);
  }
});

test("moveWalletOrder steps one place and clamps at both ends", () => {
  assert.deepEqual(moveWalletOrder(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveWalletOrder(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
  assert.deepEqual(moveWalletOrder(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(moveWalletOrder(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
  assert.deepEqual(moveWalletOrder(["a"], "a", -1), ["a"]);
  assert.deepEqual(moveWalletOrder(["a"], "a", 1), ["a"]);
  assert.deepEqual(moveWalletOrder(["a", "b"], "missing", 1), ["a", "b"]);
  assert.deepEqual(moveWalletOrder([], "a", 1), []);
});

test("moveWalletOrder returns a new list and leaves the old one alone", () => {
  const current = ["a", "b", "c"];
  const next = moveWalletOrder(current, "a", 1);
  assert.deepEqual(next, ["b", "a", "c"]);
  assert.deepEqual(current, ["a", "b", "c"]);
  assert.notEqual(next, current);
});

test("only the four modes are accepted from storage", () => {
  assert.equal(isWalletSortMode("balance_desc"), true);
  assert.equal(isWalletSortMode("balance_asc"), true);
  assert.equal(isWalletSortMode("name"), true);
  assert.equal(isWalletSortMode("custom"), true);
  assert.equal(isWalletSortMode("balance"), false);
  assert.equal(isWalletSortMode(""), false);
  assert.equal(isWalletSortMode(null), false);
  assert.equal(isWalletSortMode(undefined), false);
});

test("the sort mode round-trips through storage, and junk reads the default", () => {
  const storage = memoryStorage();
  assert.equal(loadWalletSortMode(storage), "balance_desc");
  saveWalletSortMode("name", storage);
  assert.equal(storage.map.get(WALLET_SORT_KEY), "name");
  assert.equal(loadWalletSortMode(storage), "name");
  saveWalletSortMode("custom", storage);
  assert.equal(loadWalletSortMode(storage), "custom");

  storage.map.set(WALLET_SORT_KEY, "newest");
  assert.equal(loadWalletSortMode(storage), "balance_desc");
});

test("the custom order round-trips through storage", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadWalletOrder(storage), []);
  saveWalletOrder(["c", "a", "b"], storage);
  assert.equal(storage.map.get(WALLET_ORDER_KEY), '["c","a","b"]');
  assert.deepEqual(loadWalletOrder(storage), ["c", "a", "b"]);
  saveWalletOrder([], storage);
  assert.deepEqual(loadWalletOrder(storage), []);
});

test("a stored order that is not a list of ids reads as no order", () => {
  const storage = memoryStorage();
  storage.map.set(WALLET_ORDER_KEY, "not json");
  assert.deepEqual(loadWalletOrder(storage), []);
  storage.map.set(WALLET_ORDER_KEY, '{"a":1}');
  assert.deepEqual(loadWalletOrder(storage), []);
  storage.map.set(WALLET_ORDER_KEY, '["a",1,null,"a","b"]');
  assert.deepEqual(loadWalletOrder(storage), ["a", "b"]);
});

test("a storage that throws never breaks the list", () => {
  const throwing = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(loadWalletSortMode(throwing), "balance_desc");
  assert.deepEqual(loadWalletOrder(throwing), []);
  saveWalletSortMode("name", throwing);
  saveWalletOrder(["a"], throwing);
});

test("with no storage given, the browser's localStorage is used when there is one", () => {
  const saved = globalThis.window;
  try {
    const storage = memoryStorage();
    globalThis.window = { localStorage: storage };
    assert.equal(loadWalletSortMode(), "balance_desc");
    saveWalletSortMode("balance_asc");
    assert.equal(loadWalletSortMode(), "balance_asc");
    saveWalletOrder(["b", "a"]);
    assert.deepEqual(loadWalletOrder(), ["b", "a"]);
  } finally {
    globalThis.window = saved;
  }
});

test("no window (SSR, a test) reads the defaults and writes nowhere", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(loadWalletSortMode(), "balance_desc");
    assert.deepEqual(loadWalletOrder(), []);
    saveWalletSortMode("name");
    saveWalletOrder(["a"]);
    assert.equal(loadWalletSortMode(), "balance_desc");
    assert.deepEqual(loadWalletOrder(), []);
  } finally {
    globalThis.window = saved;
  }
});

test("a localStorage that throws on access reads the defaults and drops writes", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = {
      get localStorage() {
        throw new Error("denied");
      },
    };
    assert.equal(loadWalletSortMode(), "balance_desc");
    assert.deepEqual(loadWalletOrder(), []);
    saveWalletSortMode("custom");
    saveWalletOrder(["a"]);
  } finally {
    globalThis.window = saved;
  }
});

test("an explicit null storage means nowhere", () => {
  assert.equal(loadWalletSortMode(null), "balance_desc");
  assert.deepEqual(loadWalletOrder(null), []);
  saveWalletSortMode("name", null);
  saveWalletOrder(["a"], null);
});
