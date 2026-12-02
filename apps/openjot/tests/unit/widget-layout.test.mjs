import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

// A home-screen widget is inflated by the launcher through RemoteViews, which accepts only the
// classes Android marks @RemoteView. One other tag (a plain <View> spacer did it on 2026-12-02)
// makes the launcher show "Couldn't load widget" instead of the widget.
const REMOTE_VIEWS_SAFE = new Set([
  "FrameLayout", "LinearLayout", "RelativeLayout", "GridLayout",
  "AnalogClock", "Button", "Chronometer", "ImageButton", "ImageView", "ProgressBar", "TextClock",
  "TextView", "ListView", "GridView", "StackView", "AdapterViewFlipper", "ViewFlipper",
  "CheckBox", "Switch", "RadioButton", "RadioGroup", "ViewStub",
]);

test("the widget layout uses only RemoteViews-safe views", () => {
  const xml = readFileSync(
    new URL("../../src-tauri/gen/android/app/src/main/res/layout/moo_widget.xml", import.meta.url),
    "utf8",
  ).replace(/<!--[\s\S]*?-->/g, "");
  const tags = [...xml.matchAll(/<([A-Za-z][\w.]*)[\s/>]/g)].map((match) => match[1]);
  assert.ok(tags.length > 0);
  for (const tag of tags) {
    assert.ok(REMOTE_VIEWS_SAFE.has(tag), `<${tag}> is not allowed in a widget layout`);
  }
});
