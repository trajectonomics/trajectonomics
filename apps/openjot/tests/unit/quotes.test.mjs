import { test } from "node:test";
import assert from "node:assert/strict";
import { QUOTES, pickQuote } from "../../src/lib/quotes.ts";

test("pickQuote(0) is the first quote", () => {
  assert.equal(pickQuote(0), QUOTES[0]);
});

test("pickQuote(0.999) is the last quote", () => {
  assert.equal(pickQuote(0.999), QUOTES.at(-1));
});

test("pickQuote(1) stays inside the list", () => {
  assert.equal(pickQuote(1), QUOTES.at(-1));
});

test("pickQuote ignores a random outside 0-1", () => {
  assert.equal(pickQuote(-0.5), QUOTES[0]);
  assert.equal(pickQuote(42), QUOTES.at(-1));
  assert.equal(pickQuote(Number.NaN), QUOTES[0]);
});

test("every quote has a text and an author", () => {
  for (const quote of QUOTES) {
    assert.equal(typeof quote.text, "string");
    assert.equal(typeof quote.author, "string");
    assert.ok(quote.text.trim().length > 0, "a quote has no text");
    assert.ok(quote.author.trim().length > 0, "a quote has no author");
  }
});

test("no quote is listed twice", () => {
  const texts = QUOTES.map((quote) => quote.text);
  assert.equal(new Set(texts).size, texts.length);
});
