// The streak the home-screen widget shows: days in a row the person opened OpenJot.
// Opening the app is the habit we want (it scans new slips), so this counts opens, not jots.
// Pure date arithmetic so the unit tests can check it without a clock or a time zone.

export interface OpenStreak {
  /** The local day of the last counted open, YYYY-MM-DD. */
  last: string;
  /** Days in a row, ending on `last`. */
  days: number;
  /** The longest run ever reached. */
  best: number;
}

const STORAGE_KEY = "openjot_open_streak";
const DAY_MS = 86_400_000;

/** A YYYY-MM-DD key as a whole day count, using Date.UTC on the parts so no time zone shifts it. */
function dayNumber(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS;
}

/**
 * Records an open on `today` (the local date, YYYY-MM-DD): same day does not count twice,
 * the day after `last` extends the run, and a gap or a clock that went backwards starts at 1.
 * `best` never falls.
 */
export function recordOpen(prev: OpenStreak | null, today: string): OpenStreak {
  if (prev && prev.last === today) return prev;
  const isNextDay = prev !== null && dayNumber(prev.last) === dayNumber(today) - 1;
  const days = isNextDay ? prev.days + 1 : 1;
  return { last: today, days, best: Math.max(prev?.best ?? 0, days) };
}

/**
 * The days still counted on `today` (the local date, YYYY-MM-DD): the run when it ends
 * today or yesterday, else 0. A clock that went backwards counts as a missed day.
 */
export function currentStreak(streak: OpenStreak | null, today: string): number {
  if (!streak) return 0;
  const gap = dayNumber(today) - dayNumber(streak.last);
  return gap === 0 || gap === 1 ? streak.days : 0;
}

/** The saved streak, or null before the first open or when what was stored is unusable. */
export function loadOpenStreak(): OpenStreak | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<OpenStreak> | null;
    if (!value || typeof value.last !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.last)) return null;
    if (typeof value.days !== "number" || !Number.isInteger(value.days) || value.days < 1) return null;
    if (typeof value.best !== "number" || !Number.isInteger(value.best) || value.best < value.days) return null;
    return { last: value.last, days: value.days, best: value.best };
  } catch {
    return null;
  }
}

export function saveOpenStreak(streak: OpenStreak) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(streak));
  } catch {
    // ignore storage restrictions
  }
}
