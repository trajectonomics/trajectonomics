import { test } from "node:test";
import assert from "node:assert/strict";
import {
  categoryPartSatang,
  isSplit,
  legsFromParts,
  partCount,
  restSatang,
  splitError,
  splitParts,
} from "../../src/lib/split.ts";

const split = {
  kind: "spending",
  amountSatang: 100000,
  categoryId: "cat_food",
  legs: [{ kind: "category", categoryId: "cat_necessities", label: null, amountSatang: 40000 }],
};

test("a split is a spending or income record whose legs are all category parts", () => {
  assert.equal(isSplit(split), true);
  assert.equal(isSplit({ kind: "income", legs: split.legs }), true);
  assert.equal(isSplit({ kind: "transfer", legs: split.legs }), false);
  assert.equal(isSplit({ kind: "spending", legs: [] }), false);
  assert.equal(isSplit({ kind: "spending" }), false);
  assert.equal(
    isSplit({ kind: "income", legs: [{ kind: "tax-withheld", categoryId: null, label: null, amountSatang: 10 }] }),
    false,
  );
});

test("splitParts lists the main category's rest first, then each part as a magnitude", () => {
  assert.deepEqual(splitParts(split), [
    { categoryId: "cat_food", satang: 60000, isRest: true },
    { categoryId: "cat_necessities", satang: 40000, isRest: false },
  ]);
  assert.equal(partCount(split), 2);
});

test("a record without parts is one part, the whole amount", () => {
  const plain = { kind: "spending", amountSatang: 500, categoryId: "cat_food", legs: [] };
  assert.deepEqual(splitParts(plain), [{ categoryId: "cat_food", satang: 500, isRest: false }]);
  assert.equal(partCount(plain), 1);
});

test("an income split takes its credit legs as magnitudes", () => {
  const income = {
    kind: "income",
    amountSatang: 100000,
    categoryId: "cat_salary",
    legs: [{ kind: "category", categoryId: "cat_gifts_in", label: null, amountSatang: -40000 }],
  };
  assert.deepEqual(splitParts(income), [
    { categoryId: "cat_salary", satang: 60000, isRest: true },
    { categoryId: "cat_gifts_in", satang: 40000, isRest: false },
  ]);
});

test("categoryPartSatang reads a record's part for one category, or null", () => {
  assert.equal(categoryPartSatang(split, "cat_food"), 60000);
  assert.equal(categoryPartSatang(split, "cat_necessities"), 40000);
  assert.equal(categoryPartSatang(split, "cat_travel"), null);
  assert.equal(categoryPartSatang({ kind: "spending", amountSatang: 500, categoryId: "cat_food" }, "cat_food"), 500);
});

test("restSatang is the total less every extra part", () => {
  assert.equal(restSatang(100000, [{ satang: 40000 }, { satang: 10000 }]), 50000);
  assert.equal(restSatang(100000, []), 100000);
});

test("legsFromParts makes spending parts debits and income parts credits", () => {
  const parts = [
    { categoryId: "cat_necessities", satang: 40000 },
    { categoryId: "cat_transport", satang: 1500 },
  ];
  assert.deepEqual(legsFromParts("spending", parts), [
    { kind: "category", categoryId: "cat_necessities", label: null, amountSatang: 40000 },
    { kind: "category", categoryId: "cat_transport", label: null, amountSatang: 1500 },
  ]);
  assert.deepEqual(
    legsFromParts("income", [{ categoryId: "cat_gifts_in", satang: 40000 }]).map((leg) => leg.amountSatang),
    [-40000],
  );
  assert.deepEqual(legsFromParts("spending", []), []);
});

test("splitError names the first thing wrong with the parts", () => {
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_necessities", satang: 40000 }]), null);
  assert.equal(splitError(100000, "cat_food", []), null);
  assert.equal(splitError(100000, "cat_food", [{ categoryId: null, satang: 40000 }]), "partCategory");
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_necessities", satang: 0 }]), "partAmount");
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_necessities", satang: Number.NaN }]), "partAmount");
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_food", satang: 40000 }]), "duplicate");
  assert.equal(
    splitError(100000, "cat_food", [
      { categoryId: "cat_necessities", satang: 10000 },
      { categoryId: "cat_necessities", satang: 10000 },
    ]),
    "duplicate",
  );
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_necessities", satang: 100000 }]), "restTooSmall");
  assert.equal(splitError(100000, "cat_food", [{ categoryId: "cat_necessities", satang: 140000 }]), "restTooSmall");
});
