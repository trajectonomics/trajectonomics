import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isAccountNumberName,
  pocketLabel,
  pocketOrdinals,
} from "../../src/lib/pocketName.ts";

const pocket = (id, accountId, name, sortOrder, archived = false) => ({
  id,
  accountId,
  name,
  sortOrder,
  archived,
});

test("a masked account number or a blank name is not a pocket name", () => {
  assert.equal(isAccountNumberName("•••2218"), true);
  assert.equal(isAccountNumberName(" •••123 "), true);
  assert.equal(isAccountNumberName(""), true);
  assert.equal(isAccountNumberName("   "), true);
});

test("a real name keeps its digits", () => {
  assert.equal(isAccountNumberName("Savings 2218"), false);
  assert.equal(isAccountNumberName("•••22"), false);
  assert.equal(isAccountNumberName("•••22181"), false);
});

test("every non-archived pocket is numbered inside its own wallet", () => {
  const ordinals = pocketOrdinals([
    pocket("kbank-rent", "kbank", "Rent", 2),
    pocket("kbank-savings", "kbank", "Savings", 1),
    pocket("scb-main", "scb", "Savings", 1),
  ]);
  assert.equal(ordinals.get("kbank-savings"), 1);
  assert.equal(ordinals.get("kbank-rent"), 2);
  assert.equal(ordinals.get("scb-main"), 1);
});

test("an archived pocket is left out of the numbering", () => {
  const ordinals = pocketOrdinals([
    pocket("kbank-old", "kbank", "Old", 1, true),
    pocket("kbank-savings", "kbank", "Savings", 2),
    pocket("kbank-rent", "kbank", "Rent", 3),
  ]);
  assert.equal(ordinals.has("kbank-old"), false);
  assert.equal(ordinals.get("kbank-savings"), 1);
  assert.equal(ordinals.get("kbank-rent"), 2);
});

test("a sortOrder tie is broken by id", () => {
  const ordinals = pocketOrdinals([
    pocket("pocket-b", "kbank", "Second", 1),
    pocket("pocket-a", "kbank", "First", 1),
  ]);
  assert.equal(ordinals.get("pocket-a"), 1);
  assert.equal(ordinals.get("pocket-b"), 2);
});

test("a masked name reads as Pocket N, an unnumbered one as Pocket", () => {
  assert.equal(pocketLabel("•••2218", 3, "en"), "Pocket 3");
  assert.equal(pocketLabel("•••2218", 3, "th"), "กระเป๋าย่อย 3");
  assert.equal(pocketLabel("•••2218", undefined, "en"), "Pocket");
  assert.equal(pocketLabel("•••2218", undefined, "th"), "กระเป๋าย่อย");
});

test("a real name is shown as stored in both languages", () => {
  assert.equal(pocketLabel("Savings 2218", 2, "en"), "Savings 2218");
  assert.equal(pocketLabel("Savings 2218", 2, "th"), "Savings 2218");
});
