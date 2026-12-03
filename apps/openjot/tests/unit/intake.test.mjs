import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FEEDBACK_MAX_CHARS,
  INTAKE_LIVE,
  feedbackProblem,
  isReplyEmail,
} from "../../src/lib/intake.ts";

test("the form stays off until the intake Worker is deployed", () => {
  assert.equal(INTAKE_LIVE, false);
});

test("the message cap is the server's 4,000", () => {
  assert.equal(FEEDBACK_MAX_CHARS, 4000);
});

test("a plain reply email is accepted", () => {
  for (const email of [
    "nok@example.com",
    "a@b.co",
    "first.last+tag@mail.example.co.th",
    "a_b-c@example.io",
    "a@b-c.example",
  ]) {
    assert.equal(isReplyEmail(email), true, email);
  }
});

test("a malformed reply email is refused", () => {
  for (const email of [
    "a@b",
    "a b@c.co",
    '"x"@c.co',
    "a@b.co\r\nBcc: x@y.co",
    "a,b@c.co",
    "<a@b.co>",
    "a@b.c",
    "a@b.co ",
    " a@b.co",
    "a@@b.co",
    "a@b.co,",
    "a(comment)@b.co",
  ]) {
    assert.equal(isReplyEmail(email), false, JSON.stringify(email));
  }
});

test("a reply email is ASCII and at most 254 characters", () => {
  assert.equal(isReplyEmail(`${"a".repeat(242)}@example.com`), true, "254 characters");
  assert.equal(isReplyEmail(`${"a".repeat(243)}@example.com`), false, "255 characters");
  assert.equal(isReplyEmail("โนก@example.com"), false, "non-ASCII local part");
  assert.equal(isReplyEmail("nok@example.ไทย"), false, "non-ASCII domain");
});

test("an empty message or one over the cap is a problem", () => {
  assert.equal(feedbackProblem("", null), "empty");
  assert.equal(feedbackProblem("   \n\t ", null), "empty");
  assert.equal(feedbackProblem("a".repeat(FEEDBACK_MAX_CHARS), null), null);
  assert.equal(feedbackProblem("a".repeat(FEEDBACK_MAX_CHARS + 1), null), "too_long");
  // The limit is counted after trim, like the server's 1..4000.
  assert.equal(
    feedbackProblem(`  ${"a".repeat(FEEDBACK_MAX_CHARS)}  `, null),
    null,
    "padding is trimmed before the count",
  );
});

test("the email is optional, and one that is there must be valid", () => {
  assert.equal(feedbackProblem("Hello", null), null);
  assert.equal(feedbackProblem("Hello", ""), null);
  assert.equal(feedbackProblem("Hello", "nok@example.com"), null);
  assert.equal(feedbackProblem("Hello", "a@b"), "bad_email");
  assert.equal(feedbackProblem("Hello", "โนก@example.com"), "bad_email");
});

test("the empty message is reported before the email", () => {
  assert.equal(feedbackProblem("", "a@b"), "empty");
});
