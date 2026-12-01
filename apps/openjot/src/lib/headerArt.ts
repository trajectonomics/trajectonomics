// The picture the Home hero shows for a period: its month art, the shared past picture, one
// of the next three months, the far future, or last week's art while its window is open.
// Kept pure and free of the clock: the page passes the period it shows, today's local date
// and the period offset (0 = current, negative = past, positive = future).

export interface HeaderArt {
  src: string;
  alt: { en: string; th: string };
  // Shown as a small pill under the total, for the future pictures only.
  label?: { en: string; th: string };
}

// Calendar-month art: shown on the past period that contains the 1st of that month.
export const MONTH_ART: Readonly<Record<string, HeaderArt>> = {
  "2026-10": {
    src: "/header-art/2026-10.webp",
    alt: {
      en: "The robot as a rock star on a talent-show stage under golden confetti",
      th: "หุ่นยนต์เป็นร็อกสตาร์บนเวทีประกวด ท่ามกลางพลุกระดาษสีทอง",
    },
  },
  "2026-11": {
    src: "/header-art/2026-11.webp",
    alt: {
      en: "The robot floating a krathong on Loy Krathong night",
      th: "หุ่นยนต์ลอยกระทงในคืนวันลอยกระทง",
    },
  },
};

// Older past periods with no month art of their own.
export const PAST_ART: HeaderArt = {
  src: "/header-art/past.webp",
  alt: {
    en: "The robot looking through an old photo album",
    th: "หุ่นยนต์เปิดดูอัลบั้มรูปเก่า",
  },
};

// The next three periods, reused every month they come round.
export const FUTURE_ART: readonly HeaderArt[] = [
  {
    src: "/header-art/next-1.webp",
    label: { en: "Next month", th: "เดือนหน้า" },
    alt: {
      en: "The robot flipping a calendar page",
      th: "หุ่นยนต์พลิกหน้าปฏิทิน",
    },
  },
  {
    src: "/header-art/next-2.webp",
    label: { en: "In 2 months", th: "อีก 2 เดือน" },
    alt: {
      en: "The robot looking through binoculars at the horizon",
      th: "หุ่นยนต์ส่องกล้องดูขอบฟ้า",
    },
  },
  {
    src: "/header-art/next-3.webp",
    label: { en: "In 3 months", th: "อีก 3 เดือน" },
    alt: {
      en: "The robot looking through a telescope at the stars",
      th: "หุ่นยนต์ส่องกล้องดูดาว",
    },
  },
];

// Anything further ahead.
export const FAR_FUTURE_ART: HeaderArt = {
  src: "/header-art/far.webp",
  label: { en: "Further ahead", th: "อีกนานเลย" },
  alt: {
    en: "The robot riding a small rocket among the planets",
    th: "หุ่นยนต์ขี่จรวดลำเล็กท่ามกลางดวงดาว",
  },
};

// Last week's art: shown on the CURRENT period while today is within [from, until].
export const RECENT_ART: { from: string; until: string; art: HeaderArt } = {
  from: "2026-11-24",
  until: "2026-12-07",
  art: {
    src: "/header-art/recent.webp",
    alt: {
      en: "Two robots on a TV talk show: one speaks into a microphone, the other bows with a wai",
      th: "หุ่นยนต์สองตัวในรายการทอล์กโชว์ ตัวหนึ่งพูดใส่ไมค์ อีกตัวไหว้ขอบคุณ",
    },
  },
};

/** The "YYYY-MM" of the first day-1 date inside [periodStart, periodEnd], or null. */
function firstOfMonthKey(periodStart: string, periodEnd: string): string | null {
  const [year, month, day] = periodStart.split("-").map(Number);
  if (!year || !month || !day) return null;
  let firstYear = year;
  let firstMonth = month;
  if (day !== 1) {
    // A period starting on the 28th contains the 1st of the next month.
    firstMonth += 1;
    if (firstMonth > 12) {
      firstMonth = 1;
      firstYear += 1;
    }
  }
  const key = `${firstYear}-${String(firstMonth).padStart(2, "0")}`;
  const first = `${key}-01`;
  return first >= periodStart && first <= periodEnd ? key : null;
}

/**
 * Dates are local YYYY-MM-DD; periodStart..periodEnd inclusive. `offset` is the page's
 * periodOffset. Null means draw the robot.
 */
export function headerArtFor(
  periodStart: string,
  periodEnd: string,
  today: string,
  offset: number
): HeaderArt | null {
  // More than three periods ahead: one shared picture.
  if (offset > 3) return FAR_FUTURE_ART;
  // The next three periods: one picture each.
  if (offset >= 1) return FUTURE_ART[offset - 1] ?? FAR_FUTURE_ART;

  if (offset === 0 || (periodStart <= today && today <= periodEnd)) {
    // The current period: last week's art only while its window is open.
    if (RECENT_ART.from <= today && today <= RECENT_ART.until) return RECENT_ART.art;
    return null;
  }

  // A past period: the month that contains its 1st, else the shared past picture.
  const key = firstOfMonthKey(periodStart, periodEnd);
  return key === null ? PAST_ART : (MONTH_ART[key] ?? PAST_ART);
}
