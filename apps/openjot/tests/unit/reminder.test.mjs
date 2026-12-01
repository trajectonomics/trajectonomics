import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_REMINDER_TIME, localDateKey, parseReminderTime, reminderConfig, reminderText } from "../../src/lib/reminder.ts";
import { CHANGELOG } from "../../src/lib/whatsNew.ts";

// No copy a person sees may name Moo or show its pig: the app is OpenJot and Moo is hidden.
// Thai หมู่ and ข้อมูล contain มู as letters and are fine, hence the lookarounds.
const MOO = /\bMoo\b|(?<!ห)มู(?!ล)|🐷/u;

/** The `key: "value"` pairs of one dictionary in i18n.ts. */
function dictionaryStrings(table) {
  const strings = new Map();
  for (const match of table.matchAll(/^ {2}(\w+): "(.*)",$/gm)) {
    strings.set(match[1], match[2].replace(/\\"/g, '"'));
  }
  return strings;
}

test("the reminder defaults to 20:00", () => {
  assert.equal(DEFAULT_REMINDER_TIME, "20:00");
  assert.deepEqual(parseReminderTime(DEFAULT_REMINDER_TIME), { hour: 20, minute: 0 });
});

test("a saved time is read as hour and minute", () => {
  assert.deepEqual(parseReminderTime("07:05"), { hour: 7, minute: 5 });
  assert.deepEqual(parseReminderTime("00:00"), { hour: 0, minute: 0 });
  assert.deepEqual(parseReminderTime("23:59"), { hour: 23, minute: 59 });
});

test("anything that isn't a real HH:MM time falls back to 20:00", () => {
  for (const bad of ["24:00", "12:60", "7:05", "", null, undefined, "noon", "07:05:00"]) {
    assert.deepEqual(parseReminderTime(bad), { hour: 20, minute: 0 }, String(bad));
  }
});

test("a jot counts for the local calendar day", () => {
  // 23:30 on 23 November in Bangkok is still the 23rd there, though it is the 23rd 16:30 UTC.
  assert.equal(localDateKey(new Date(2026, 10, 23, 23, 30)), "2026-11-23");
  assert.equal(localDateKey(new Date(2026, 0, 5, 0, 0)), "2026-01-05");
});

test("the notification follows the app's language", () => {
  assert.match(reminderText("en").title, /jot/i);
  assert.match(reminderText("th").title, /จด/);
  assert.notEqual(reminderText("en").body, reminderText("th").body);
});

test("the sync sends the switch, the time and the text", () => {
  assert.deepEqual(reminderConfig({ reminderEnabled: true, reminderTime: "21:15", language: "en" }), {
    enabled: true,
    hour: 21,
    minute: 15,
    ...reminderText("en"),
  });
  assert.equal(reminderConfig({ reminderEnabled: false, reminderTime: "bad", language: "th" }).hour, 20);
});

test("the reminder names no mascot and shows no pig", () => {
  for (const lang of ["en", "th"]) {
    const { title, body } = reminderText(lang);
    assert.doesNotMatch(title, MOO, `${lang} title: ${title}`);
    assert.doesNotMatch(body, MOO, `${lang} body: ${body}`);
  }
});

test("no UI string in either language names Moo", () => {
  const source = readFileSync(new URL("../../src/lib/i18n.ts", import.meta.url), "utf8");
  const thaiStart = source.indexOf("const th:");
  assert.ok(thaiStart > 0, "found the Thai dictionary");
  const tables = {
    en: dictionaryStrings(source.slice(0, thaiStart)),
    th: dictionaryStrings(source.slice(thaiStart)),
  };
  for (const [lang, strings] of Object.entries(tables)) {
    assert.ok(strings.size > 200, `${lang} strings were read: ${strings.size}`);
    for (const key of tables.en.keys()) assert.ok(strings.has(key), `${lang} has ${key}`);
  }
  // The hidden mascot's own name, and the welcome title it used, are kept for its return.
  for (const [lang, strings] of Object.entries(tables)) {
    for (const [key, text] of strings) {
      if (key === "mascotMoo" || key === "onbWelcomeTitle") continue;
      assert.doesNotMatch(text, MOO, `${lang}.${key}: ${text}`);
    }
  }
});

test("no What's new entry names Moo", () => {
  const copy = CHANGELOG.flatMap((release) => release.items).flatMap((item) => [
    ...Object.values(item.title),
    ...Object.values(item.body),
  ]);
  assert.ok(copy.length > 0, "What's new copy was read");
  for (const text of copy) assert.doesNotMatch(text, MOO, text);
});
