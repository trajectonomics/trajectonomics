import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { walletBadgeLabel, walletBadgeTextColor } from "../../src/lib/walletBadge.ts";

const BANKS = fileURLToPath(new URL("../../src-tauri/src/banks.rs", import.meta.url));

/** The ids in `ALL_BANKS`, read from the Rust registry the way demo.test.mjs reads api.ts. */
function bankIds() {
  const source = readFileSync(BANKS, "utf8");
  return [...source.matchAll(/^\s*id:\s*"([^"]+)"/gm)].map((match) => match[1]);
}

test("every bank in banks.rs has a badge label of at most five characters", () => {
  const ids = bankIds();
  assert.ok(ids.length >= 20, `banks.rs names ${ids.length} banks`);
  for (const id of ids) {
    const label = walletBadgeLabel(id);
    assert.ok(label, `${id} has a badge label`);
    assert.ok([...label].length <= 5, `${id} label "${label}" is at most five characters`);
  }
});

test("cash and unknown ids draw the Wallet icon instead of a label", () => {
  assert.equal(walletBadgeLabel("cash"), null);
  assert.equal(walletBadgeLabel("not-a-bank"), null);
});

test("a light badge colour gets dark text and a dark colour gets white", () => {
  assert.equal(walletBadgeTextColor("#FEC43B"), "#18181b");
  assert.equal(walletBadgeTextColor("#138F2D"), "#ffffff");
  assert.equal(walletBadgeTextColor("#4E2A84"), "#ffffff");
});
