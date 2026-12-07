// "What's new" (#104): the changelog the app shows after an update, plus the pure rules for
// which releases to show. No Svelte, Tauri or i18n imports, so the unit tests can load it in
// plain Node. The changelog texts live here (not in i18n.ts) for the same reason.

export type WhatsNewLang = "en" | "th";
export type WhatsNewIcon = "lock" | "bell-ring" | "smartphone" | "mail" | "bell" | "sparkles";
export type WhatsNewAction = "app-lock" | "reminder" | "widget-help" | "feedback";

export interface WhatsNewItem {
  id: string;
  /** A brand icon name, picked to a component in the UI. */
  icon: WhatsNewIcon;
  title: Record<WhatsNewLang, string>;
  body: Record<WhatsNewLang, string>;
  action?: WhatsNewAction;
}

export interface WhatsNewRelease {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  items: WhatsNewItem[];
}

/** Newest first. Add an entry for every release: a unit test fails when the newest one is older than package.json. */
export const CHANGELOG: WhatsNewRelease[] = [
  {
    version: "1.12.0",
    date: "2026-12-08",
    items: [
      {
        id: "play-update",
        icon: "sparkles",
        title: { en: "Updates on Home", th: "อัปเดตได้จากหน้าหลัก" },
        body: {
          en: "If you installed from Google Play, Home shows a card when a newer version is ready. It downloads while you keep using the app.",
          th: "ถ้าติดตั้งจาก Google Play หน้าหลักจะแสดงการ์ดเมื่อมีเวอร์ชันใหม่ และดาวน์โหลดไปพร้อมกับที่คุณใช้แอปต่อได้",
        },
      },
    ],
  },
  {
    version: "1.11.0",
    date: "2026-12-07",
    items: [
      {
        id: "credit-cards",
        icon: "sparkles",
        title: { en: "Credit cards", th: "บัตรเครดิต" },
        body: {
          en: "A card is a wallet that shows what you owe. Pay the bill from the card, and a card-bill slip files as a transfer to it.",
          th: "บัตรคือกระเป๋าที่แสดงยอดที่คุณค้างจ่าย จ่ายบิลจากหน้าบัตรได้ และสลิปจ่ายบิลบัตรจะบันทึกเป็นการโอนเข้าบัตร",
        },
      },
      {
        id: "balance-session",
        icon: "bell",
        title: { en: "Update every balance at once", th: "อัปเดตยอดทั้งหมดในครั้งเดียว" },
        body: {
          en: "Go through all wallets and holdings in one session. If the app restarts, you can pick up where you left off.",
          th: "ไล่ตรวจกระเป๋าและสินทรัพย์ทั้งหมดต่อกันได้ ถ้าแอปปิดไปก็ทำต่อจากเดิมได้",
        },
      },
      {
        id: "quicker-recording",
        icon: "smartphone",
        action: "widget-help",
        title: { en: "Quicker recording", th: "จดได้เร็วขึ้น" },
        body: {
          en: "Add and Scan on the widget and app shortcuts. The last wallet is remembered, a copied amount is offered, and you can save and add another.",
          th: "มีปุ่มเพิ่มและสแกนบนวิดเจ็ตและเมนูลัดของแอป จำกระเป๋าล่าสุด เสนอยอดที่คัดลอกมา และบันทึกแล้วเพิ่มต่อได้",
        },
      },
      {
        id: "crypto-prices",
        icon: "bell-ring",
        title: { en: "Crypto prices update", th: "ราคาคริปโตอัปเดตเอง" },
        body: {
          en: "Crypto you hold is priced from a public list. Turn it off in Info.",
          th: "คริปโตที่คุณถือคิดราคาจากรายการสาธารณะ ปิดได้ในหน้าข้อมูล",
        },
      },
      {
        id: "sign-in-stays",
        icon: "lock",
        title: { en: "Sign-in stays", th: "ล็อกอินแล้วไม่หลุด" },
        body: {
          en: "Signing in to the optional account now stays signed in.",
          th: "บัญชีที่ใช้หรือไม่ใช้ก็ได้ ตอนนี้ล็อกอินแล้วยังอยู่",
        },
      },
    ],
  },
  {
    version: "1.10.0",
    date: "2026-12-06",
    items: [
      {
        id: "feedback-and-slips",
        icon: "mail",
        title: { en: "Feedback and shared slips", th: "ความคิดเห็นและสลิปที่แชร์" },
        body: {
          en: "Send feedback in the app, with an optional reply email. A slip OpenJot filed in the wrong wallet can be shared with its details masked, after you see exactly what is sent, and deleted later in Info.",
          th: "ส่งความคิดเห็นได้ในแอป พร้อมอีเมลตอบกลับถ้าต้องการ สลิปที่ OpenJot เก็บผิดกระเป๋าแชร์ได้โดยปิดข้อมูลให้ดูตัวอย่างก่อนส่ง และลบภายหลังได้ในหน้าข้อมูล",
        },
      },
      {
        id: "sign-in-handback",
        icon: "lock",
        title: { en: "Sign-in finishes properly", th: "เข้าสู่ระบบเสร็จเรียบร้อย" },
        body: {
          en: "If the browser does not hand you back to OpenJot, the page's Open OpenJot link finishes it, and Sign in has Try again.",
          th: "ถ้าเบราว์เซอร์ไม่พากลับมาที่ OpenJot ลิงก์เปิด OpenJot บนหน้าเว็บจะทำให้เสร็จ และปุ่มเข้าสู่ระบบมีลองอีกครั้ง",
        },
      },
      {
        id: "screen-guides",
        icon: "smartphone",
        title: { en: "Screens explain themselves", th: "หน้าจออธิบายตัวเอง" },
        body: {
          en: "Wallet, Debts, Summary and Budget open with a short guide once per session. Info → How to opens any of them again.",
          th: "กระเป๋าเงิน หนี้ สรุป และงบประมาณ มีคำอธิบายสั้น ๆ เปิดครั้งเดียวต่อเซสชัน และเปิดซ้ำได้ที่ ข้อมูล → วิธีใช้",
        },
      },
      {
        id: "not-in-budget",
        icon: "bell",
        title: { en: "Spending outside the budget", th: "รายจ่ายนอกงบ" },
        body: {
          en: "Mark a spending record Not in budget, and Home can hide those records with Hide records not in budget.",
          th: "ทำเครื่องหมายรายจ่ายว่า นอกงบ แล้วหน้าหลักซ่อนรายการเหล่านั้นได้ด้วย ซ่อนรายการนอกงบ",
        },
      },
      {
        id: "qr-shop-names",
        icon: "sparkles",
        title: { en: "Shop names on Thai QR slips", th: "ชื่อร้านบนสลิป QR" },
        body: {
          en: "The shop's name on a Thai QR slip now comes through, so the record is filed under the right shop.",
          th: "ชื่อร้านบนสลิป QR ไทยอ่านได้แล้ว รายการจึงถูกจัดไว้ใต้ร้านที่ถูกต้อง",
        },
      },
    ],
  },
  {
    version: "1.9.0",
    date: "2026-12-05",
    items: [
      {
        id: "optional-account",
        icon: "lock",
        title: { en: "Sign in, if you like", th: "เข้าสู่ระบบได้ ถ้าต้องการ" },
        body: {
          en: "A Trajectonomics account is optional, in Info → Account. Your records are never sent to it.",
          th: "บัญชี Trajectonomics ไม่บังคับ อยู่ที่หน้าข้อมูล → บัญชี และรายการของคุณจะไม่ถูกส่งไปที่บัญชี",
        },
      },
      {
        id: "wallets-and-investments",
        icon: "sparkles",
        title: { en: "Wallets and investments", th: "กระเป๋าเงินและการลงทุน" },
        body: {
          en: "See bank balances and pockets, and track funds, stocks, crypto and gold.",
          th: "ดูยอดธนาคารและกระเป๋าย่อย และติดตามกองทุน หุ้น คริปโต และทอง",
        },
      },
      {
        id: "debts-and-paybacks",
        icon: "bell",
        title: { en: "Debts and paybacks", th: "หนี้และการคืนเงิน" },
        body: {
          en: "Keep track of what others owe you and what you owe.",
          th: "จดไว้ว่าใครต้องคืนคุณ และคุณต้องคืนใคร",
        },
      },
      {
        id: "category-guesses",
        icon: "smartphone",
        title: { en: "Category guesses", th: "เดาหมวดให้" },
        body: {
          en: "OpenJot guesses a category on your phone. A dashed outline marks a guess for you to check.",
          th: "OpenJot เดาหมวดในเครื่องคุณ เส้นประแสดงว่าเป็นการเดาให้คุณตรวจสอบ",
        },
      },
    ],
  },
  {
    version: "1.8.0",
    date: "2026-11-30",
    items: [
      {
        id: "auto-scan-on-open",
        icon: "sparkles",
        title: { en: "New slips, scanned for you", th: "สแกนสลิปใหม่ให้คุณเอง" },
        body: {
          en: "OpenJot scans for new slips when you open the app or come back to it.",
          th: "OpenJot จะสแกนหาสลิปใหม่เมื่อคุณเปิดแอปหรือกลับมาใช้แอป",
        },
      },
      {
        id: "pull-and-picker-fixes",
        icon: "smartphone",
        title: { en: "Smoother scanning", th: "สแกนลื่นขึ้น" },
        body: {
          en: "Scrolling back to the top no longer starts a scan by mistake, and cancelling the photo picker no longer blocks refresh.",
          th: "การเลื่อนกลับขึ้นบนสุดไม่ทำให้สแกนโดยไม่ตั้งใจ และการยกเลิกตัวเลือกรูปไม่ทำให้แอปค้างอีกต่อไป",
        },
      },
      {
        id: "pick-your-mascot",
        icon: "sparkles",
        title: { en: "Meet the robot", th: "พบกับหุ่นยนต์" },
        body: {
          en: "The robot is OpenJot's mascot now, on the app icon and the widget too.",
          th: "หุ่นยนต์เป็นมาสคอตของ OpenJot แล้ว ทั้งไอคอนแอปและวิดเจ็ต",
        },
      },
    ],
  },
  {
    version: "1.7.0",
    date: "2026-11-27",
    items: [
      {
        id: "pull-to-refresh-anywhere",
        icon: "smartphone",
        title: {
          en: "Pull to refresh from anywhere",
          th: "ดึงลงเพื่อรีเฟรชได้ทุกที่",
        },
        body: {
          en: "Pull down on any record to scan for new slips, not only at the top of the screen.",
          th: "ดึงรายการไหนลงก็ได้เพื่อสแกนสลิปใหม่ ไม่ต้องดึงจากด้านบนของหน้าจออย่างเดียว",
        },
      },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-11-25",
    items: [
      {
        id: "rename",
        icon: "sparkles",
        title: {
          en: "MooJot is now OpenJot",
          th: "MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว",
        },
        body: {
          en: "Same app, now by Trajectonomics. Your records, settings and app lock stay exactly as they were.",
          th: "แอปเดิม ตอนนี้โดย Trajectonomics รายการ การตั้งค่า และล็อกแอปของคุณยังอยู่ครบเหมือนเดิม",
        },
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-11-24",
    items: [
      {
        id: "news",
        icon: "bell",
        title: { en: "News stays on Home", th: "ข่าวอัปเดตอยู่บนหน้าหลัก" },
        body: {
          en: "The latest news waits on Home until you close it. Tap the bell in Info to read every update again.",
          th: "ข่าวล่าสุดจะอยู่บนหน้าหลักจนกว่าคุณจะปิด แตะกระดิ่งในหน้าข้อมูลเพื่ออ่านทุกอัปเดตได้อีกครั้ง",
        },
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-24",
    items: [
      {
        id: "app-lock",
        icon: "lock",
        action: "app-lock",
        title: { en: "Fingerprint app lock", th: "ล็อกแอปด้วยลายนิ้วมือ" },
        body: {
          en: "Keep your records private. It's off unless you turn it on.",
          th: "เก็บข้อมูลให้เป็นส่วนตัว ปิดไว้จนกว่าคุณจะเปิดเอง",
        },
      },
      {
        id: "reminder",
        icon: "bell-ring",
        action: "reminder",
        title: { en: "Daily reminder", th: "เตือนให้จดทุกวัน" },
        body: {
          en: "A nudge at a time you choose, skipped on days you already jotted.",
          th: "เตือนตามเวลาที่คุณเลือก และข้ามวันที่คุณจดแล้ว",
        },
      },
      {
        id: "widget",
        icon: "smartphone",
        action: "widget-help",
        title: { en: "Home-screen widget", th: "วิดเจ็ตหน้าจอหลัก" },
        body: {
          en: "Your OpenJot streak on the home screen. Tap it to open the app.",
          th: "สถิติการเปิด OpenJot บนหน้าจอหลัก แตะเพื่อเปิดแอป",
        },
      },
      {
        id: "feedback",
        icon: "mail",
        action: "feedback",
        title: { en: "Send feedback", th: "ส่งความคิดเห็น" },
        body: {
          en: "Tell us what to fix or build next.",
          th: "บอกเราได้ว่าควรแก้หรือทำอะไรต่อ",
        },
      },
    ],
  },
];

/** Numeric parts of "1.10.0"; a missing or non-numeric part counts as 0 and a "-beta" suffix is ignored. */
function versionParts(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, "")
    .split(/[-+]/)[0]
    .split(".")
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/** Negative when a is older than b, 0 when equal, positive when newer. 1.10.0 is newer than 1.9.0. */
export function compareVersions(a: string, b: string): number {
  const left = versionParts(a);
  const right = versionParts(b);
  const length = Math.max(left.length, right.length, 3);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * The releases to show after an update: newer than `lastSeen`, and not newer than `current`.
 * With nothing recorded yet, the install is from before 1.3.0, when these notes started, so
 * every release up to `current` is new to it (an update from 1.2.x to 1.4.0 shows 1.4.0 and 1.3.0).
 * A brand-new install sees nothing: there is nothing "new" to it.
 */
export function releasesToShow(input: {
  lastSeen: string | null;
  current: string;
  freshInstall: boolean;
  releases?: WhatsNewRelease[];
}): WhatsNewRelease[] {
  const { lastSeen, current, freshInstall, releases = CHANGELOG } = input;
  if (freshInstall) return [];
  if (lastSeen === null) {
    return releases.filter((release) => compareVersions(release.version, current) <= 0);
  }
  return releases.filter(
    (release) =>
      compareVersions(release.version, lastSeen) > 0 && compareVersions(release.version, current) <= 0,
  );
}

/** The newest release that is not newer than the installed version, or null when there is none. */
export function latestRelease(current: string, releases: WhatsNewRelease[] = CHANGELOG): WhatsNewRelease | null {
  return releases.find((release) => compareVersions(release.version, current) <= 0) ?? null;
}

/**
 * The releases the Home banner announces, newest first: every one up to the installed version
 * that is newer than the version whose banner the person closed (all of them when they never
 * closed one, as after an update from 1.2.x). Empty means no banner. Opening the notes or
 * turning a feature on does not hide it, so they can come back to it; a newer release brings
 * it back.
 */
export function bannerReleases(input: {
  current: string | null;
  hiddenFor: string | null;
  releases?: WhatsNewRelease[];
}): WhatsNewRelease[] {
  const { current, hiddenFor, releases = CHANGELOG } = input;
  if (current === null) return [];
  return releases.filter(
    (release) =>
      compareVersions(release.version, current) <= 0 &&
      (hiddenFor === null || compareVersions(release.version, hiddenFor) > 0),
  );
}

// ---- Remembering the last version the person has seen ----

const KEY = "moojot_whats_new_seen";

/** The version whose notes were last shown or opened, or null when none was recorded. */
export function loadWhatsNewSeen(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw && /^\d+(\.\d+)*/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveWhatsNewSeen(version: string): void {
  try {
    window.localStorage.setItem(KEY, version);
  } catch {
    // ignore storage restrictions
  }
}

// ---- Remembering the release whose Home banner was closed ----

const BANNER_KEY = "moojot_whats_new_banner_hidden";

/** The version whose Home banner the person closed, or null when they have not closed one. */
export function loadBannerHidden(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BANNER_KEY);
    return raw && /^\d+(\.\d+)*/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveBannerHidden(version: string): void {
  try {
    window.localStorage.setItem(BANNER_KEY, version);
  } catch {
    // ignore storage restrictions
  }
}
