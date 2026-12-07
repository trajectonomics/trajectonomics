import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWidgetAction, widgetSnapshot } from "../../src/lib/widget.ts";

const streak = { last: "2026-11-23", days: 5, best: 9 };

test("the widget shows the open streak and the day it ends on", () => {
  const s = widgetSnapshot(streak, { lang: "en", theme: "pink-white" });
  assert.equal(s.date, "2026-11-23");
  assert.equal(s.streakDays, 5);
  assert.equal(s.theme, "pink-white");
});

test("with no streak yet the snapshot is empty, so Android invites the person in", () => {
  const s = widgetSnapshot(null, { lang: "en", theme: "orange-black" });
  assert.equal(s.streakDays, 0);
  assert.equal(s.date, "");
});

test("labels follow the app's language", () => {
  const en = widgetSnapshot(streak, { lang: "en", theme: "pink-white" });
  const th = widgetSnapshot(streak, { lang: "th", theme: "orange-black" });
  assert.equal(en.labels.streakUnit, "day streak");
  assert.equal(en.labels.doneToday, "See you tomorrow!");
  assert.equal(en.labels.keepItUp, "Open today to keep it!");
  assert.equal(en.labels.tapToStart, "Tap to start!");
  assert.equal(en.labels.comeBack, "{n} days away. Come back!");
  assert.equal(th.labels.streakUnit, "วันต่อเนื่อง");
  assert.equal(th.labels.doneToday, "เจอกันพรุ่งนี้!");
  assert.equal(th.labels.keepItUp, "เปิดวันนี้นะ อย่าให้หลุด!");
  assert.equal(th.labels.tapToStart, "แตะเพื่อเริ่ม!");
  assert.equal(th.labels.comeBack, "หายไป {n} วันแล้ว กลับมานะ!");
  assert.equal(en.labels.add, "Add");
  assert.equal(en.labels.scan, "Scan");
  assert.equal(th.labels.add, "เพิ่ม");
  assert.equal(th.labels.scan, "สแกน");
  assert.equal(th.theme, "orange-black");
});

test("every label exists in both languages, and comeBack names the days", () => {
  const en = widgetSnapshot(null, { lang: "en", theme: "pink-white" }).labels;
  const th = widgetSnapshot(null, { lang: "th", theme: "pink-white" }).labels;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(th).sort());
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, "string", key);
    assert.ok(value.length > 0, key);
    assert.equal(typeof th[key], "string", key);
    assert.ok(th[key].length > 0, key);
  }
  assert.match(en.comeBack, /\{n\}/);
  assert.match(th.comeBack, /\{n\}/);
});

test("only the two legacy widget actions are accepted", () => {
  assert.equal(parseWidgetAction("add"), "add");
  assert.equal(parseWidgetAction("scan"), "scan");
  for (const bad of ["", null, undefined, "delete", 1]) assert.equal(parseWidgetAction(bad), null);
});

const { widgetCount, requestPinWidget } = await import("../../src/lib/widget.ts");

test("the widget count is a whole positive number, and zero everywhere else", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(widgetCount(), 0);

    globalThis.window = {};
    assert.equal(widgetCount(), 0);

    globalThis.window = { MooJotAndroid: { widgetCount: () => 0 } };
    assert.equal(widgetCount(), 0);

    globalThis.window = { MooJotAndroid: { widgetCount: () => -2 } };
    assert.equal(widgetCount(), 0);

    globalThis.window = { MooJotAndroid: { widgetCount: () => 2.9 } };
    assert.equal(widgetCount(), 2);

    globalThis.window = { MooJotAndroid: { widgetCount: () => 3 } };
    assert.equal(widgetCount(), 3);

    globalThis.window = { MooJotAndroid: { widgetCount: () => "3" } };
    assert.equal(widgetCount(), 0);

    globalThis.window = { MooJotAndroid: { widgetCount: () => Number.POSITIVE_INFINITY } };
    assert.equal(widgetCount(), 0);

    globalThis.window = {
      MooJotAndroid: {
        widgetCount() {
          throw new Error("bridge missing");
        },
      },
    };
    assert.equal(widgetCount(), 0);
  } finally {
    globalThis.window = saved;
  }
});

test("asking to pin the widget is true only when Android says yes", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(requestPinWidget(), false);

    globalThis.window = {};
    assert.equal(requestPinWidget(), false);

    globalThis.window = { MooJotAndroid: { requestPinWidget: () => true } };
    assert.equal(requestPinWidget(), true);

    globalThis.window = { MooJotAndroid: { requestPinWidget: () => false } };
    assert.equal(requestPinWidget(), false);

    // A bridge that answers something other than a boolean means no.
    globalThis.window = { MooJotAndroid: { requestPinWidget: () => "yes" } };
    assert.equal(requestPinWidget(), false);

    globalThis.window = {
      MooJotAndroid: {
        requestPinWidget() {
          throw new Error("launcher refused");
        },
      },
    };
    assert.equal(requestPinWidget(), false);
  } finally {
    globalThis.window = saved;
  }
});
