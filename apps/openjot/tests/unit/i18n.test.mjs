import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { applyDocumentLanguage, languageTag } from "../../src/lib/i18n.ts";

// i18n.ts only touches the browser globals when applyDocumentLanguage is called,
// so a tiny fake is enough (as in theme.test.mjs).
globalThis.document = { documentElement: { lang: "en" } };

beforeEach(() => {
  globalThis.document.documentElement.lang = "en";
});

test("the app's language codes are valid BCP 47 tags", () => {
  assert.equal(languageTag("en"), "en");
  assert.equal(languageTag("th"), "th");
});

test("switching the language updates the document language", () => {
  applyDocumentLanguage("th");
  assert.equal(globalThis.document.documentElement.lang, "th");

  applyDocumentLanguage("en");
  assert.equal(globalThis.document.documentElement.lang, "en");
});

test("applying the document language is a no-op without a document", () => {
  const saved = globalThis.document;
  globalThis.document = undefined;
  try {
    assert.doesNotThrow(() => applyDocumentLanguage("th"));
  } finally {
    globalThis.document = saved;
  }
});
