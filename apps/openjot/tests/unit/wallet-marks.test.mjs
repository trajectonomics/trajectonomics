import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { WALLET_MARKS, walletMark } from "../../src/lib/walletMarks.ts";

const BANKS = fileURLToPath(new URL("../../src-tauri/src/banks.rs", import.meta.url));

/** The ids in `ALL_BANKS`, read from the Rust registry the way demo.test.mjs reads api.ts. */
function bankIds() {
  const source = readFileSync(BANKS, "utf8");
  return [...source.matchAll(/^\s*id:\s*"([^"]+)"/gm)].map((match) => match[1]);
}

test("every bank in banks.rs has its own drawn mark", () => {
  const ids = bankIds();
  assert.ok(ids.length >= 20, `banks.rs names ${ids.length} banks`);
  for (const id of ids) {
    assert.ok(walletMark(id), `${id} has a mark`);
  }
});

test("a mark is a self-contained 48x48 drawing with no script, link or outside image", () => {
  for (const [id, mark] of Object.entries(WALLET_MARKS)) {
    assert.ok(
      mark.startsWith('<rect width="48" height="48"'),
      `${id} starts with the rounded background rectangle`,
    );
    assert.ok(!mark.includes("<script"), `${id} carries no script`);
    assert.ok(!/\son\w+=/.test(mark), `${id} carries no event handler`);
    assert.ok(!mark.includes("href"), `${id} carries no link`);
    assert.ok(!mark.includes("<image"), `${id} carries no outside image`);
  }
});

test("cash and unknown ids have no mark and fall back to the Wallet badge", () => {
  assert.equal(walletMark("cash"), null);
  assert.equal(walletMark("nope"), null);
});
