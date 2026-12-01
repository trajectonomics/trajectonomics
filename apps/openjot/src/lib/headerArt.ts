// The picture the Home hero shows for a past month or the week just gone. Kept pure and
// free of the clock: the page passes the period it shows and today's local date.

export interface HeaderArt {
  src: string;
  alt: { en: string; th: string };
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

// Last week's art: shown on the CURRENT period while today is within [from, until].
export const RECENT_ART: { from: string; until: string; art: HeaderArt } = {
  from: "2026-11-24",
  until: "2026-12-07",
  art: {
    src: "/header-art/recent.webp",
    alt: {
      en: "The robot on a talk show holding up a giant refund slip",
      th: "หุ่นยนต์ในรายการทอล์กโชว์ ชูสลิปคืนเงินขนาดยักษ์",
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

/** Dates are local YYYY-MM-DD; periodStart..periodEnd inclusive. Null means draw the robot. */
export function headerArtFor(periodStart: string, periodEnd: string, today: string): HeaderArt | null {
  // A future period keeps today's hero.
  if (periodStart > today) return null;

  if (today <= periodEnd) {
    // The current period: last week's art only while its window is open.
    if (RECENT_ART.from <= today && today <= RECENT_ART.until) return RECENT_ART.art;
    return null;
  }

  // A past period: the month that contains its 1st.
  const key = firstOfMonthKey(periodStart, periodEnd);
  return key === null ? null : (MONTH_ART[key] ?? null);
}
