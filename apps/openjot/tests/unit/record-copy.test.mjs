import { test } from "node:test";
import assert from "node:assert/strict";
import { copiedFlags } from "../../src/lib/recordCopy.ts";

test("a blank form keeps the defaults", () => {
  assert.deepEqual(copiedFlags(null), { countsAsIncome: true, outOfBudget: false, tagIds: [] });
  assert.deepEqual(copiedFlags(undefined), { countsAsIncome: true, outOfBudget: false, tagIds: [] });
});

test("a duplicate keeps the source's flags and tags", () => {
  const source = { countsAsIncome: false, outOfBudget: true, tagIds: ["trip", "food"] };
  assert.deepEqual(copiedFlags(source), {
    countsAsIncome: false,
    outOfBudget: true,
    tagIds: ["trip", "food"],
  });
});

test("the tags are a copy, so the form never edits the source record", () => {
  const source = { countsAsIncome: true, outOfBudget: false, tagIds: ["trip"] };
  copiedFlags(source).tagIds.push("food");
  assert.deepEqual(source.tagIds, ["trip"]);
});
