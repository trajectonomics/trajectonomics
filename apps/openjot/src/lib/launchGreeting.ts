// The line the robot says once the walk into Home is over. Which pool it draws from is
// decided from the streak read *before* today's open was recorded, so a first open, a
// second open the same day, the next day, and a return after a gap each get their own
// words. Pure: the caller passes the clock's hour, the name and `rand`, so the unit tests
// can pin the copy without a clock, storage or randomness of their own.

import type { OpenStreak } from "./openStreak.ts";

export type GreetingKind = "first" | "sameDay" | "nextDay" | "afterGap";
export type DayPart = "morning" | "afternoon" | "evening" | "night";

const DAY_MS = 86_400_000;

/** A YYYY-MM-DD key as a whole day count, using Date.UTC on the parts so no time zone shifts it. */
function dayNumber(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS;
}

/**
 * The kind of greeting today's open earns, from the streak read before `recordOpen`:
 * no streak is the first open, the same `last` day is a second open, the day after it is
 * the next day, and anything else (a gap or a clock that went backwards) is after a gap.
 */
export function greetingKind(prev: OpenStreak | null, today: string): GreetingKind {
  if (!prev) return "first";
  if (prev.last === today) return "sameDay";
  if (dayNumber(prev.last) === dayNumber(today) - 1) return "nextDay";
  return "afterGap";
}

/** The day's part by the local hour: 05–11 morning, 12–16 afternoon, 17–21 evening, 22–04 night. */
export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

interface GreetingLine {
  en: string;
  th: string;
  /** Uses the person's name; only joins the pool when a name is set. */
  named?: boolean;
}

const FIRST: GreetingLine[] = [{ en: "Let's go! 🚀", th: "ลุยกันเลย! 🚀" }];

const SAME_DAY: GreetingLine[] = [
  { en: "Back again? 👀", th: "กลับมาอีกแล้ว 👀" },
  { en: "Couldn't stay away, huh? 😆", th: "คิดถึงกันล่ะสิ 😆" },
  { en: "I knew you'd be back, hehe 😆", th: "รู้อยู่แล้วว่าต้องกลับมา อิอิ 😆" },
  { en: "Welcome back, {name}!", th: "ยินดีต้อนรับกลับมา {name}!", named: true },
];

const AFTER_GAP: GreetingLine[] = [
  { en: "Missed you! 🥺", th: "คิดถึงนะ! 🥺" },
  { en: "Long time no see! 👋", th: "ไม่ได้เจอกันนานเลย! 👋" },
  { en: "{name}! You're back 🥹", th: "{name} กลับมาแล้ว 🥹", named: true },
];

const DAY_PART: Record<DayPart, GreetingLine[]> = {
  morning: [
    { en: "Good morning! ☀️", th: "อรุณสวัสดิ์! ☀️" },
    { en: "Morning! Coffee first? ☕", th: "ตื่นแล้วเหรอ กาแฟก่อนไหม ☕" },
    { en: "Morning, {name}! ☀️", th: "เช้านี้สดใสนะ {name} ☀️", named: true },
  ],
  afternoon: [
    { en: "Good afternoon! 😊", th: "สวัสดีตอนบ่าย! 😊" },
    { en: "Had lunch yet? 🍜", th: "กินข้าวเที่ยงยัง? 🍜" },
    { en: "Hey {name}! 👋", th: "หวัดดี {name}! 👋", named: true },
  ],
  evening: [
    { en: "Good evening! 🌙", th: "สวัสดีตอนเย็น! 🌙" },
    { en: "How was today?", th: "วันนี้เป็นไงบ้าง?" },
    { en: "Evening, {name}! 🌆", th: "เย็นแล้วนะ {name} 🌆", named: true },
  ],
  night: [
    { en: "Still up? 🦉", th: "ยังไม่นอนอีกเหรอ? 🦉" },
    { en: "Late-night jotting? 🌙", th: "จดดึกเลยนะเนี่ย 🌙" },
    { en: "Night owl {name} 🦉", th: "{name} นกฮูกตัวจริง 🦉", named: true },
  ],
};

/** Clamp a caller's randomness to [0, 1); a broken value picks the first line. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.999999, Math.max(0, value));
}

function pick<T>(pool: readonly T[], rand: () => number): T {
  return pool[Math.floor(clamp01(rand()) * pool.length)];
}

/** The line pool for the kind; `nextDay` uses the day part's pool. */
function poolFor(kind: GreetingKind, part: DayPart, named: boolean): GreetingLine[] {
  const pool =
    kind === "first"
      ? FIRST
      : kind === "sameDay"
        ? SAME_DAY
        : kind === "afterGap"
          ? AFTER_GAP
          : DAY_PART[part];
  return pool.filter((line) => !line.named || named);
}

/** The streak line under the greeting. */
function subFor(kind: GreetingKind, days: number, lang: "en" | "th"): string {
  if (days === 1 && kind === "afterGap") {
    return lang === "th" ? "เริ่มนับวันแรกใหม่ ลุยกัน 💪" : "Day 1 again. Let's go 💪";
  }
  if (days === 1) {
    return lang === "th" ? "วันแรกแล้ว พรุ่งนี้มาอีกนะ 😉" : "Day 1. See you tomorrow? 😉";
  }
  const milestones: Record<number, { en: string; th: string }> = {
    7: { en: "🔥 A whole week! 🎉", th: "🔥 ครบหนึ่งสัปดาห์แล้ว! 🎉" },
    14: { en: "🔥 Two weeks strong 💪", th: "🔥 สองสัปดาห์ติดแล้ว 💪" },
    30: { en: "🔥 30 days! Legend 🏆", th: "🔥 30 วันแล้ว ตำนานชัด ๆ 🏆" },
    100: { en: "🔥 100 days!! 💯", th: "🔥 100 วัน!! 💯" },
    365: { en: "🔥 A whole year! 🎂", th: "🔥 ครบหนึ่งปีแล้ว! 🎂" },
  };
  const milestone = milestones[days];
  if (milestone) return milestone[lang];
  return lang === "th" ? `🔥 ติดกัน ${days} วันแล้ว` : `🔥 Day ${days} in a row`;
}

/**
 * The greeting the robot says: a line from the pool its kind earns (the day part's pool
 * on the next day) and the streak line for the days counted after today's open. Named
 * lines join the pool only when `name` is set, so the robot does not name the person every
 * time. `rand` is called once, so the same function gives the same greeting.
 */
export function chooseGreeting(input: {
  kind: GreetingKind;
  part: DayPart;
  days: number;
  name: string;
  lang: "en" | "th";
  rand: () => number;
}): { line: string; sub: string } {
  const person = input.name.trim();
  const pool = poolFor(input.kind, input.part, person !== "");
  const line = pick(pool, input.rand)[input.lang].replaceAll("{name}", person);
  return { line, sub: subFor(input.kind, input.days, input.lang) };
}
