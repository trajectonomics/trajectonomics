import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { applyDocumentLanguage, languageTag, t } from "../../src/lib/i18n.ts";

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

// Intake trust wording (#1687): the 180-day claim must keep the record and the
// email copy apart, the Home card must not promise anonymity for shared slips,
// and both success lines must point at where a sent item can be deleted.
test("the feedback privacy line distinguishes the record from the email copy", () => {
  assert.equal(
    t("en", "feedbackPrivacyLine"),
    "The record is kept 180 days at most and you can delete it sooner. The email copy stays in our inbox until deleted — privacy@trajectonomics.com.",
  );
  const th = t("th", "feedbackPrivacyLine");
  assert.equal(
    th,
    "รายการนี้เก็บไว้ไม่เกิน 180 วัน และลบได้ก่อนกำหนด สำเนาอีเมลจะอยู่ในกล่องจดหมายของเราจนกว่าจะถูกลบ — privacy@trajectonomics.com",
  );
  assert.ok(th.includes("180"), "the Thai line keeps the 180 days exact");
  assert.ok(th.includes("privacy@trajectonomics.com"), "the Thai line keeps the email exact");
});

test("the Home slip card promises masked names and account numbers, not anonymity", () => {
  assert.equal(t("en", "slipFeedbackAction"), "Share with names and account numbers masked");
  assert.equal(t("th", "slipFeedbackAction"), "แชร์แบบปิดชื่อและเลขบัญชี");
  for (const key of ["slipFeedbackBodyOne", "slipFeedbackBody", "slipFeedbackAction", "slipFeedbackThanks"]) {
    assert.ok(!t("en", key).includes("anonymously"), `${key} (en) makes no anonymity promise`);
    assert.ok(!t("th", key).includes("ไม่ระบุตัวตน"), `${key} (th) makes no anonymity promise`);
    assert.ok(t("th", key).length > 0, `${key} exists in Thai`);
  }
  assert.ok(t("en", "slipFeedbackBodyOne").includes("with names and account numbers masked"));
  assert.ok(t("en", "slipFeedbackBody").includes("with names and account numbers masked"));
  assert.ok(t("en", "slipFeedbackThanks").includes("with names and account numbers masked"));
  for (const key of ["slipFeedbackBodyOne", "slipFeedbackBody"]) {
    assert.ok(t("th", key).includes("ปิดชื่อและเลขบัญชี"), `${key} (th) promises masked names and account numbers`);
  }
});

test("both success lines signpost where a sent item is deleted", () => {
  const signpostEn = "Info → Backup & export → Shared with Trajectonomics";
  assert.equal(
    t("en", "feedbackSent"),
    `Got it. Thank you. You can delete it sooner in ${signpostEn}.`,
  );
  assert.equal(
    t("en", "donationShared"),
    `Shared. Kept until {date}. You can delete it sooner in ${signpostEn}.`,
  );
  const signpostTh = "ข้อมูล → สำรองและส่งออกข้อมูล → แชร์ให้ Trajectonomics แล้ว";
  assert.equal(t("th", "feedbackSent"), `ได้รับแล้ว ขอบคุณ ลบได้ก่อนกำหนดที่ ${signpostTh}`);
  assert.equal(t("th", "donationShared"), `แชร์แล้ว เก็บถึง {date} ลบได้ก่อนกำหนดที่ ${signpostTh}`);
  // The signpost words are the real screen labels, in both languages.
  assert.equal(`${t("en", "myMoo")} → ${t("en", "backupAndExport")} → ${t("en", "intakeSharedTitle")}`, signpostEn);
  assert.equal(`${t("th", "myMoo")} → ${t("th", "backupAndExport")} → ${t("th", "intakeSharedTitle")}`, signpostTh);
});
