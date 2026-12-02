import { test } from "node:test";
import assert from "node:assert/strict";
import { QUOTES, pickQuote } from "../../src/lib/quotes.ts";

const thai = QUOTES.filter((quote) => quote.lang === "th");
const english = QUOTES.filter((quote) => quote.lang === "en");

test("pickQuote picks only a quote in the asked Language", () => {
  assert.equal(thai.length, 3);
  assert.equal(english.length, 4);
  for (const random of [0, 0.25, 0.5, 0.75, 0.999]) {
    assert.equal(pickQuote(random, "th").lang, "th");
    assert.equal(pickQuote(random, "en").lang, "en");
  }
});

test("pickQuote(0) is the first quote of that Language", () => {
  assert.equal(pickQuote(0, "th"), thai[0]);
  assert.equal(pickQuote(0, "en"), english[0]);
});

test("pickQuote(0.999) is the last quote of that Language", () => {
  assert.equal(pickQuote(0.999, "th"), thai.at(-1));
  assert.equal(pickQuote(0.999, "en"), english.at(-1));
});

test("pickQuote(1) stays inside the Language's list", () => {
  assert.equal(pickQuote(1, "th"), thai.at(-1));
  assert.equal(pickQuote(1, "en"), english.at(-1));
});

test("pickQuote ignores a random outside 0-1", () => {
  assert.equal(pickQuote(-0.5, "th"), thai[0]);
  assert.equal(pickQuote(-0.5, "en"), english[0]);
  assert.equal(pickQuote(42, "th"), thai.at(-1));
  assert.equal(pickQuote(42, "en"), english.at(-1));
  assert.equal(pickQuote(Number.NaN, "th"), thai[0]);
  assert.equal(pickQuote(Number.NaN, "en"), english[0]);
});

test("every quote has a text, an author and a Language", () => {
  for (const quote of QUOTES) {
    assert.equal(typeof quote.text, "string");
    assert.equal(typeof quote.author, "string");
    assert.ok(quote.lang === "th" || quote.lang === "en", "a quote has no Language");
    assert.ok(quote.text.trim().length > 0, "a quote has no text");
    assert.ok(quote.author.trim().length > 0, "a quote has no author");
  }
});

test("no quote is listed twice", () => {
  const texts = QUOTES.map((quote) => quote.text);
  assert.equal(new Set(texts).size, texts.length);
});
