import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BANK_ICON_IDS, USE_BANK_ICONS, bankIconSrc } from "../../src/lib/bankIcons.ts";
import { walletMark } from "../../src/lib/walletMarks.ts";

const BANKS = fileURLToPath(new URL("../../src-tauri/src/banks.rs", import.meta.url));
const ICON_DIR = new URL("../../static/bank-icons/", import.meta.url);

/** The ids in `ALL_BANKS`, read from the Rust registry the way wallet-marks.test.mjs reads it. */
function bankIds() {
  const source = readFileSync(BANKS, "utf8");
  return [...source.matchAll(/^\s*id:\s*"([^"]+)"/gm)].map((match) => match[1]);
}

test("every bank in banks.rs ships its real app icon and keeps a drawn mark as fallback", () => {
  const ids = bankIds();
  assert.ok(ids.length >= 20, `banks.rs names ${ids.length} banks`);
  for (const id of ids) {
    assert.ok(existsSync(new URL(`${id}.webp`, ICON_DIR)), `${id} has static/bank-icons/${id}.webp`);
    assert.ok(walletMark(id), `${id} keeps a drawn mark for the fallback`);
  }
});

test("the icon list names exactly the banks in banks.rs", () => {
  assert.deepEqual([...BANK_ICON_IDS].sort(), bankIds().sort());
});

test("cash and unknown ids have no real icon and fall back to the drawn badge", () => {
  assert.equal(bankIconSrc("cash"), null);
  assert.equal(bankIconSrc("nope"), null);
});

test("a known id returns its bundled icon path while the real icons are on", () => {
  assert.equal(USE_BANK_ICONS, true, "real app icons are the decided default");
  for (const id of BANK_ICON_IDS) {
    assert.equal(bankIconSrc(id), `/bank-icons/${id}.webp`);
  }
});
