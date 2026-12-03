// The launch greeting's copy and pools, pinned so a kind or a day part cannot silently
// change which words the robot says. Pure functions only: the clock, the name and `rand`
// are all passed in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGreeting, dayPart, greetingKind } from "../../src/lib/launchGreeting.ts";

const streak = (last, days = 3) => ({ last, days, best: days });

test("the streak before today's open decides the kind", () => {
  assert.equal(greetingKind(null, "2026-12-03"), "first");
  assert.equal(greetingKind(streak("2026-12-03"), "2026-12-03"), "sameDay");
  assert.equal(greetingKind(streak("2026-12-02"), "2026-12-03"), "nextDay");
  assert.equal(greetingKind(streak("2026-11-30"), "2026-12-03"), "afterGap");
  // A clock that went backwards is a gap too, not the next day.
  assert.equal(greetingKind(streak("2026-12-04"), "2026-12-03"), "afterGap");
  // Month and year boundaries are next days.
  assert.equal(greetingKind(streak("2026-11-30"), "2026-12-01"), "nextDay");
  assert.equal(greetingKind(streak("2026-12-31"), "2027-01-01"), "nextDay");
});

test("the day-part boundaries are 05, 12, 17 and 22", () => {
  assert.equal(dayPart(4), "night");
  assert.equal(dayPart(5), "morning");
  assert.equal(dayPart(11), "morning");
  assert.equal(dayPart(12), "afternoon");
  assert.equal(dayPart(16), "afternoon");
  assert.equal(dayPart(17), "evening");
  assert.equal(dayPart(21), "evening");
  assert.equal(dayPart(22), "night");
  assert.equal(dayPart(0), "night");
  assert.equal(dayPart(23), "night");
});

test("a first open gets the one first-open line, whatever the day part", () => {
  for (const part of ["morning", "afternoon", "evening", "night"]) {
    assert.deepEqual(
      chooseGreeting({ kind: "first", part, days: 1, name: "", lang: "en", rand: () => 0.9 }),
      { line: "Let's go! 🚀", sub: "Day 1. See you tomorrow? 😉" },
    );
  }
});

test("every line can be reached, and a name only joins the pool when it is set", () => {
  const cases = [
    { kind: "sameDay", part: "morning", lines: 4 },
    { kind: "afterGap", part: "morning", lines: 3 },
    { kind: "nextDay", part: "morning", lines: 3 },
    { kind: "nextDay", part: "afternoon", lines: 3 },
    { kind: "nextDay", part: "evening", lines: 3 },
    { kind: "nextDay", part: "night", lines: 3 },
  ];
  for (const { kind, part, lines } of cases) {
    const seen = new Set();
    for (let step = 0; step < 100; step += 1) {
      const greeted = chooseGreeting({
        kind,
        part,
        days: 3,
        name: "Prame",
        lang: "en",
        rand: () => step / 100,
      });
      assert.ok(!greeted.line.includes("{name}"), `${kind}: ${greeted.line}`);
      seen.add(greeted.line);
    }
    assert.equal(seen.size, lines, `${kind}/${part} reaches every line`);
  }

  // Without a name the named lines are not in the pool, so the person is never named
  // and a raw {name} can never reach the bubble.
  for (const kind of ["first", "sameDay", "nextDay", "afterGap"]) {
    const seen = new Set();
    for (let step = 0; step < 100; step += 1) {
      const greeted = chooseGreeting({
        kind,
        part: "night",
        days: 4,
        name: "",
        lang: "en",
        rand: () => step / 100,
      });
      assert.ok(!greeted.line.includes("{name}"), `${kind}: ${greeted.line}`);
      assert.ok(!greeted.line.includes("Prame"), `${kind}: ${greeted.line}`);
      seen.add(greeted.line);
    }
    assert.equal(
      seen.size,
      kind === "first" ? 1 : kind === "sameDay" ? 3 : 2,
      `${kind} without a name`,
    );
  }
});

test("the name replaces {name} wherever the line carries it", () => {
  const named = chooseGreeting({
    kind: "sameDay",
    part: "morning",
    days: 2,
    name: "  Prame  ",
    lang: "en",
    rand: () => 0.99,
  });
  assert.equal(named.line, "Welcome back, Prame!");
});

test("the streak line covers day one, the milestones and every other day", () => {
  const sub = (days, kind = "nextDay") =>
    chooseGreeting({ kind, part: "morning", days, name: "", lang: "en", rand: () => 0 }).sub;
  assert.equal(sub(1), "Day 1. See you tomorrow? 😉");
  assert.equal(sub(1, "afterGap"), "Day 1 again. Let's go 💪");
  assert.equal(sub(2), "🔥 Day 2 in a row");
  assert.equal(sub(7), "🔥 A whole week! 🎉");
  assert.equal(sub(14), "🔥 Two weeks strong 💪");
  assert.equal(sub(30), "🔥 30 days! Legend 🏆");
  assert.equal(sub(100), "🔥 100 days!! 💯");
  assert.equal(sub(365), "🔥 A whole year! 🎂");
  assert.equal(sub(456), "🔥 Day 456 in a row");
});

test("Thai in gives Thai out, line and streak alike", () => {
  const greeted = chooseGreeting({
    kind: "nextDay",
    part: "morning",
    days: 7,
    name: "Prame",
    lang: "th",
    rand: () => 0,
  });
  assert.deepEqual(greeted, {
    line: "อรุณสวัสดิ์! ☀️",
    sub: "🔥 ครบหนึ่งสัปดาห์แล้ว! 🎉",
  });
  assert.equal(
    chooseGreeting({ kind: "first", part: "night", days: 1, name: "", lang: "th", rand: () => 0 })
      .line,
    "ลุยกันเลย! 🚀",
  );
  assert.equal(
    chooseGreeting({
      kind: "afterGap",
      part: "night",
      days: 1,
      name: "",
      lang: "th",
      rand: () => 0,
    }).sub,
    "เริ่มนับวันแรกใหม่ ลุยกัน 💪",
  );
});

test("the same rand gives the same greeting", () => {
  for (const rand of [0, 0.25, 0.5, 0.999]) {
    const input = {
      kind: "sameDay",
      part: "evening",
      days: 5,
      name: "Prame",
      lang: "th",
      rand: () => rand,
    };
    assert.deepEqual(chooseGreeting(input), chooseGreeting(input));
  }
});
