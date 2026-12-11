import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { INVEST_APPS, investAppClasses, isInvestApp } from "../../src/lib/investApps.ts";
import { BANK_ICON_IDS, USE_BANK_ICONS, investIconSrc } from "../../src/lib/bankIcons.ts";
import { ASSET_CLASS_ICON } from "../../src/lib/holdings.ts";

const REGISTRY = fileURLToPath(new URL("../../src-tauri/src/invest_apps.rs", import.meta.url));
const MANIFEST = fileURLToPath(
  new URL("../../docs/design/invest-icons/manifest.json", import.meta.url),
);
const ICON_DIR = new URL("../../static/invest-icons/", import.meta.url);

/** The ids and classes in `ALL_INVEST_APPS`, read from the Rust registry. */
function registryApps() {
  const source = readFileSync(REGISTRY, "utf8");
  return [...source.matchAll(/^\s*id:\s*"([^"]+)"/gm)].map((match) => match[1]);
}

test("the TypeScript list names exactly the 59 registry ids, in the same order", () => {
  const ids = INVEST_APPS.map((app) => app.id);
  assert.equal(ids.length, 59);
  assert.deepEqual(ids, registryApps());
});

test("the list agrees with the icon manifest and every app ships its WebP", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  assert.deepEqual(
    INVEST_APPS.map((app) => app.id),
    manifest.icons.map((app) => app.id),
  );
  assert.ok(existsSync(ICON_DIR), "static/invest-icons/ exists");
  for (const app of INVEST_APPS) {
    assert.ok(existsSync(new URL(`${app.id}.webp`, ICON_DIR)), `${app.id} has its WebP`);
    assert.match(app.color, /^#[0-9a-fA-F]{6}$/, `${app.id} has a hex colour`);
    assert.ok(app.classes.length > 0, `${app.id} names an asset class`);
    for (const assetClass of app.classes) {
      assert.ok(ASSET_CLASS_ICON[assetClass], `${assetClass} draws an icon`);
    }
    assert.ok(app.nameEn.length > 0 && app.nameTh.length > 0, `${app.id} is named in both languages`);
  }
});

test("the list and the manifest agree on each app's classes", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  for (const entry of manifest.icons) {
    assert.deepEqual(
      [...investAppClasses(entry.id)],
      entry.assetClasses,
      `${entry.id}'s classes match the manifest`,
    );
  }
});

test("an investment app's icon loads from static/invest-icons, under the same switch", () => {
  assert.equal(USE_BANK_ICONS, true, "real app icons are the decided default");
  for (const app of INVEST_APPS) {
    assert.equal(investIconSrc(app.id), `/invest-icons/${app.id}.webp`);
  }
  assert.equal(investIconSrc("kbank"), null, "a bank id is not an investment app");
  assert.equal(investIconSrc("nope"), null);
});

test("Dime! is both a bank wallet for its cash and an investment app for its stock and fund holdings", () => {
  const dime = INVEST_APPS.find((app) => app.id === "dimeinvest");
  assert.ok(dime, "dimeinvest is in the list");
  assert.equal(dime.nameEn, "DIME Invest");
  assert.equal(dime.nameTh, "ไดม์ อินเวสต์");
  assert.equal(dime.color, "#F04E98");
  assert.deepEqual([...dime.classes], ["stock", "fund"]);
  assert.ok(BANK_ICON_IDS.includes("dime"), "the dime bank entry stays");
  assert.equal(isInvestApp("dime"), false, "dime itself stays the bank wallet");
  assert.equal(investIconSrc("dimeinvest"), "/invest-icons/dimeinvest.webp");
});

test("the app list answers lookups without a bank or cash id", () => {
  assert.equal(isInvestApp("bitkub"), true);
  assert.equal(isInvestApp("cash"), false);
  assert.equal(isInvestApp("kbank"), false);
  assert.deepEqual(investAppClasses("bitkub"), ["crypto"]);
  assert.deepEqual(investAppClasses("nope"), []);
});
