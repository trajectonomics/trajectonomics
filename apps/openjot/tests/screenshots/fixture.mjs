// The fake backend for screenshot scenes. `pageFixture` runs inside the page
// before any app script: it pins the clock, sets the saved preferences and
// replaces Tauri's `invoke` with fixed, synthetic data, so every run draws the
// same pixels. Nothing here is real financial data.
//
// It is serialised with Function.prototype.toString, so it must not use
// anything from this module's scope.

/** The moment every scene believes it is: Wednesday 18 March 2026, 12:00 in Bangkok. */
export const FIXED_NOW = "2026-03-18T12:00:00+07:00";
export const TIMEZONE = "Asia/Bangkok";

/**
 * @param {object} options
 * @param {"en" | "th"} [options.lang]
 * @param {"pink-white" | "orange-black"} [options.theme]
 * @param {"left" | "right"} [options.hand]
 * @param {"full" | "empty" | "debts"} [options.data] "empty" is a month with no records;
 *   "debts" is the default rows plus people, debts, paybacks and repayments (ADR 0013, ADR 0015).
 * @param {"done" | "pending"} [options.onboarding] "pending" opens the first-run tour.
 * @param {"granted" | "denied"} [options.android] Adds a fake Android bridge with photo access
 *   granted or not. Scans it is asked to start are recorded in `window.__moojotScans`.
 * @param {"signed-out" | "signed-in" | "signed-in-phones" | "signing-in" | "signing-in-exchanging" | "signed-out-cancelled"} [options.platform] The fake
 *   Android bridge starts with the optional Trajectonomics account signed out, or signed in as Nok
 *   with no picture. "signed-in-phones" is the same account also signed in on a second phone
 *   (`signIns: 2`). "signing-in" is a sign-in still in the browser; "signing-in-exchanging" is the
 *   browser's hand-back with the token exchange running; "signed-out-cancelled" is a sign-in the
 *   person left without finishing. Needs `android`.
 * @param {boolean} [options.appLock] The app lock (#79) is on. Android's unlock prompt answers
 *   "cancelled", so the app stays on its lock card. Needs `android`.
 * @param {boolean} [options.reminder] The daily reminder (#80) is on, at 20:30.
 * @param {"off" | "idle" | "held" | "problem" | "restored" | "recovery"} [options.sync] Sync (docs/sync-screens.md,
 *   section 11). Absent: the Android bridge has no Sync methods, so the Info hub has no Sync row, as before
 *   Sync shipped. Given: the bridge has Sync's keys, and every Sync command answers the state named here (`off`
 *   has no keys; `recovery` is idle with a recovery key still to confirm; `restored` is needs-setup). A turn-on
 *   or an add moves the state on to idle, and a turn-off back to off. Needs `android`.
 * @param {string} [options.syncTurnOnError] The code `sync_turn_on` rejects with, as the adapter rejects
 *   (for example `account-has-sync`). Absent: the turn-on succeeds. Needs `sync`.
 * @param {string} [options.appVersion] The app version the fake backend reports. Default "1.1.0".
 * @param {string | null} [options.whatsNewSeen] The version "What's new" (#104) was last shown for:
 *   a version string, or `null` for "never recorded". By default it is the app version, so no
 *   scene shows the sheet unless it asks to.
 * @param {boolean} [options.feedbackCard] The one-time feedback card (#90) is due: two
 *   successful scans since 14 March, neither used nor dismissed.
 * @param {boolean} [options.invest] Adds the investment apps and a Bitkub wallet with two
 *   crypto holdings, for the Wallet tab's investments scenes and the Invest record scenes.
 * @param {boolean} [options.numberPocket] Adds SCB's first pocket with the masked account
 *   number name `•••2218`, the pocket the slip learner makes (ADR 0018).
 * @param {boolean} [options.cards] Adds the KTC credit card, which owes ฿8,200 and is listed, and
 *   KBank's card, still available to add, for the card scenes (ADR 0020).
 * @param {boolean} [options.tallWallet] Adds five more pockets to K PLUS, so its sheet is
 *   taller than half the viewport and has a half stop to open at.
 * @param {string[]} [options.showGuides] Guide ids that may auto-show. Every other guide is
 *   dismissed, so a scene stays free of sheets unless it asks.
 * @param {boolean} [options.announcements] The Home invitations are still due. By default every
 *   invitation is already done, so existing Home scenes stay free of the carousel.
 * @param {boolean} [options.reminderPrompt] The daily-reminder prompt has not been answered yet,
 *   so the next qualifying save can open it. By default it already has.
 * @param {boolean} [options.slipFeedback] Home's slip-sharing prompt is due, asking about 3
 *   misfiled slips, so the card is the carousel's first slide.
 */
export function fixtureScript(options = {}) {
  const config = {
    lang: "en",
    theme: "pink-white",
    hand: "right",
    data: "full",
    onboarding: "done",
    appVersion: "1.1.0",
    ...options,
    now: Date.parse(FIXED_NOW),
  };
  return `(${pageFixture.toString()})(${JSON.stringify(config)});`;
}

function pageFixture(config) {
  // ----------------------------------------------------------------- clock ---
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(config.now);
    }
    static now() {
      return config.now;
    }
  }
  window.Date = FixedDate;

  // ----------------------------------------------------------- preferences ---
  try {
    localStorage.clear();
    localStorage.setItem("moojot_theme", config.theme);
    localStorage.setItem("moojot_hand", config.hand);
    localStorage.setItem("moojot_onboarding", config.onboarding);
    // Screenshots start on Home, not on the cold-start greeting, and its timers
    // would make the first captures differ.
    localStorage.setItem("openjot_skip_intro", "1");
    // A scan was just successful, so entering the app must not start another
    // one: the fake bridge's scanBankSlips never answers and would freeze Home.
    localStorage.setItem("openjot_last_scan_at", String(config.now));
    const whatsNewSeen = "whatsNewSeen" in config ? config.whatsNewSeen : config.appVersion;
    if (whatsNewSeen !== null) localStorage.setItem("moojot_whats_new_seen", whatsNewSeen);
    if (config.feedbackCard) {
      localStorage.setItem(
        "moojot.feedbackCard",
        JSON.stringify({ firstSeenDate: "2026-03-14", successfulScans: 2, dismissed: false, used: false }),
      );
    }
    // Guide sheets stay dismissed unless the scene names one. The reminder prompt is
    // already answered, unless the scene is the prompt itself.
    const guideIds = [
      "wallet",
      "invest",
      "debts",
      "summary",
      "budget",
      "not-in-budget",
      "slips",
      "widget",
      "reminder",
    ];
    const showGuides = new Set(config.showGuides || []);
    const dismissed = {};
    for (const id of guideIds) {
      if (!showGuides.has(id)) dismissed[id] = true;
    }
    localStorage.setItem("openjot_guides", JSON.stringify({ dismissed }));
    if (!config.reminderPrompt) localStorage.setItem("openjot_reminder_prompted", "1");
    // Invitations stay finished unless the scene is the carousel itself, so Home
    // baselines that never showed them stay the same.
    if (!config.announcements) {
      const done = {};
      for (const id of ["wallet", "debts", "widget", "reminder"]) done[id] = true;
      localStorage.setItem("openjot_announcements", JSON.stringify({ done }));
    }
  } catch {
    // about:blank has no storage; the real page load sets these.
  }

  // Animations and transitions would leave a screenshot mid-flight, and a
  // blinking caret makes two captures of the same screen differ.
  const freeze = () => {
    const style = document.createElement("style");
    style.textContent =
      "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }";
    document.head.append(style);
  };
  if (document.head) freeze();
  else document.addEventListener("DOMContentLoaded", freeze, { once: true });

  // ------------------------------------------------------------------ data ---
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const today = new RealDate(config.now);

  // Synthetic person and bill photos (ADR 0015), drawn from the path so a scene is stable.
  const PHOTO_PATH = /^photos\/[A-Za-z0-9_-]{1,64}\.jpg$/;
  const photoSvg = (path) => {
    let hash = 0x811c9dc5;
    for (let index = 0; index < path.length; index += 1) {
      hash ^= path.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    const hue = (hash >>> 0) % 360;
    const bill = /bill|receipt|debt/.test(path) ? true : (hash >>> 0) % 3 === 1;
    const art = bill
      ? '<rect x="30" y="20" width="36" height="56" rx="4" fill="#ffffff" opacity="0.92"/>' +
        '<path d="M37 32h22M37 40h22M37 48h22M37 56h14" stroke="#334155" stroke-width="3" stroke-linecap="round"/>'
      : '<circle cx="48" cy="40" r="14" fill="#ffffff" opacity="0.92"/>' +
        '<circle cx="43" cy="38" r="2.4" fill="#334155"/><circle cx="53" cy="38" r="2.4" fill="#334155"/>' +
        '<path d="M42 46c3.5 3 8.5 3 12 0" stroke="#334155" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
        '<path d="M30 78c3-12 33-12 36 0" fill="#ffffff" opacity="0.55"/>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">' +
      '<rect width="96" height="96" rx="20" fill="hsl(' + hue + ' 55% 45%)"/>' + art + '</svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  const category = (id, nameEn, nameTh, kind, icon, color, sortOrder) => ({
    id, nameEn, nameTh, kind, icon, color, isSystem: true, sortOrder, archived: false,
  });
  // The default categories the app seeds (src-tauri/src/db.rs).
  const categories = [
    category("cat_food", "Food", "อาหารและเครื่องดื่ม", "spending", "utensils", "#f97316", 1),
    category("cat_transport", "Transport & car", "เดินทางและรถยนต์", "spending", "car", "#06b6d4", 2),
    category("cat_necessities", "Necessities", "ของใช้จำเป็น", "spending", "shopping-basket", "#eab308", 3),
    category("cat_shopping", "Shopping", "ช้อปปิ้ง", "spending", "shopping-bag", "#ec4899", 4),
    category("cat_entertainment", "Entertainment", "บันเทิง", "spending", "film", "#ef4444", 5),
    category("cat_home", "Home & utilities", "บ้านและสาธารณูปโภค", "spending", "home", "#3b82f6", 6),
    category("cat_health", "Health & wellness", "สุขภาพ", "spending", "heart-pulse", "#14b8a6", 7),
    category("cat_family", "Family & pets", "ครอบครัวและสัตว์เลี้ยง", "spending", "users", "#a855f7", 8),
    category("cat_giving", "Giving", "ให้และทำบุญ", "spending", "gift", "#8b5cf6", 9),
    category("cat_travel", "Travel", "ท่องเที่ยว", "spending", "plane", "#0ea5e9", 10),
    category("cat_education", "Education", "การศึกษา", "spending", "graduation-cap", "#6366f1", 11),
    category("cat_work", "Work & business", "งานและธุรกิจ", "spending", "briefcase", "#d97706", 12),
    category("cat_invest", "Save & invest", "ออมและลงทุน", "spending", "trending-up", "#84cc16", 13),
    category("cat_loans", "Loans & cards", "สินเชื่อและบัตรเครดิต", "spending", "credit-card", "#64748b", 14),
    category("cat_other_spend", "Other", "อื่นๆ", "spending", "ellipsis", "#94a3b8", 15),
    category("cat_salary", "Salary", "เงินเดือน", "income", "wallet", "#22c55e", 1),
    category("cat_wages", "Wages", "ค่าจ้าง", "income", "hand-coins", "#10b981", 2),
    category("cat_gifts_in", "Gifts", "ของขวัญ / โบนัส", "income", "gift", "#84cc16", 3),
    category("cat_trade", "Trade & business", "ค้าขาย / ธุรกิจ", "income", "store", "#14b8a6", 4),
    category("cat_cashback", "Cashback", "เงินคืน", "income", "rotate-ccw", "#06b6d4", 5),
    category("cat_other_in", "Other", "อื่นๆ", "income", "ellipsis", "#94a3b8", 6),
  ];
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const accounts = [
    { id: "cash", nameEn: "Cash", nameTh: "เงินสด", kind: "cash", bankCode: null, color: "#10b981", usesSharedAlbum: false, enabled: true },
    { id: "kbank", nameEn: "K PLUS", nameTh: "กสิกรไทย", kind: "bank", bankCode: "004", color: "#138f2d", usesSharedAlbum: false, enabled: true },
    { id: "scb", nameEn: "SCB", nameTh: "ไทยพาณิชย์", kind: "bank", bankCode: "014", color: "#4e2e7f", usesSharedAlbum: false, enabled: true },
    { id: "truemoney", nameEn: "TrueMoney Wallet", nameTh: "ทรูมันนี่", kind: "wallet", bankCode: null, color: "#f36f21", usesSharedAlbum: false, enabled: true },
    { id: "bay", nameEn: "Krungsri", nameTh: "กรุงศรีอยุธยา", kind: "bank", bankCode: "025", color: "#fec43b", usesSharedAlbum: false, enabled: true },
  ];
  // The investment apps the invest scenes add: Bitkub is a wallet, the rest are still
  // available to add. Names and colours come from docs/design/invest-icons/manifest.json.
  const investAccounts = config.invest
    ? [
        { id: "bitkub", nameEn: "Bitkub", nameTh: "บิทคับ", kind: "invest", bankCode: null, color: "#0CCC6C", usesSharedAlbum: false, enabled: true },
        { id: "innovestx", nameEn: "InnovestX", nameTh: "อินโนเวสท์เอกซ์", kind: "invest", bankCode: null, color: "#542484", usesSharedAlbum: false, enabled: false },
        { id: "webullth", nameEn: "Webull TH", nameTh: "เว็บบูล ประเทศไทย", kind: "invest", bankCode: null, color: "#0C3CFC", usesSharedAlbum: false, enabled: false },
        { id: "finnomena", nameEn: "Finnomena", nameTh: "ฟินโนมีนา", kind: "invest", bankCode: null, color: "#E4FC3C", usesSharedAlbum: false, enabled: false },
        { id: "hshgoldnow", nameEn: "Gold Now (HSH)", nameTh: "ฮั่วเซ่งเฮง โกลด์ นาว", kind: "invest", bankCode: null, color: "#243C54", usesSharedAlbum: false, enabled: false },
      ]
    : [];
  if (config.invest) accounts.push(...investAccounts);

  // The credit cards the card scenes add (ADR 0020): KTC is listed and owes ฿8,200, and KBank's
  // card is still available to add.
  const cardAccounts = config.cards
    ? [
        { id: "card_ktc", nameEn: "KTC", nameTh: "เคทีซี", kind: "card", bankCode: null, color: "#0B4F9C", usesSharedAlbum: false, enabled: true },
        { id: "card_kbank", nameEn: "KBank credit card", nameTh: "บัตรเครดิตกสิกรไทย", kind: "card", bankCode: null, color: "#138F2D", usesSharedAlbum: false, enabled: false },
      ]
    : [];
  if (config.cards) accounts.push(...cardAccounts);

  // A card's balance is negative while money is owed (ADR 0020 section 1).
  const cardWallet = config.cards
    ? {
        account: accounts.find((account) => account.id === "card_ktc"),
        balanceSatang: -820000,
        isComplete: true,
        main: { balanceSatang: -820000, checkedAt: "2026-03-15T09:00:00+07:00" },
        mainInUse: true,
        holdings: [],
        pockets: [],
      }
    : null;
  const cardBalanceSatang = cardWallet ? cardWallet.balanceSatang : 0;

  // Two crypto holdings worth ฿45,312.50 and ฿98,770.00, the second at a loss.
  const bitkubHoldings = config.invest
    ? [
        {
          id: "holding-bitkub-btc", accountId: "bitkub", assetClass: "crypto", market: null,
          name: "BTC", symbol: "BTC", units: "0.0125", valueSatang: 4531250,
          valueAsOf: "2026-03-18T09:00:00+07:00", priceSource: "check",
          costSatang: 4000000, gainSatang: 531250, checkedAt: "2026-03-18T09:00:00+07:00",
        },
        {
          id: "holding-bitkub-eth", accountId: "bitkub", assetClass: "crypto", market: null,
          name: "ETH", symbol: "ETH", units: "0.85", valueSatang: 9877000,
          valueAsOf: "2026-03-15T10:30:00+07:00", priceSource: "check",
          costSatang: 10500000, gainSatang: -623000, checkedAt: "2026-03-15T10:30:00+07:00",
        },
      ]
    : [];
  const investMainSatang = 250000;
  const investedSatang = 4531250 + 9877000;
  const bitkubWallet = config.invest
    ? {
        account: accounts.find((account) => account.id === "bitkub"),
        balanceSatang: investMainSatang + investedSatang,
        isComplete: true,
        main: { balanceSatang: investMainSatang, checkedAt: "2026-03-18T09:00:00+07:00" },
        mainInUse: true,
        holdings: bitkubHoldings,
        pockets: [],
      }
    : null;

  // Five more K PLUS pockets, each with ฿1,000, so its sheet is taller than half the
  // 915px viewport and the wallet sheet scenes can show its half rest.
  const tallPockets = config.tallWallet
    ? [
        { id: "pocket-kbank-travel", accountId: "kbank", name: "Travel", sortOrder: 3, archived: false, balanceSatang: 100000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "plane", color: "#0ea5e9" },
        { id: "pocket-kbank-health", accountId: "kbank", name: "Health", sortOrder: 4, archived: false, balanceSatang: 100000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "heart-pulse", color: "#14b8a6" },
        { id: "pocket-kbank-car", accountId: "kbank", name: "Car", sortOrder: 5, archived: false, balanceSatang: 100000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "car", color: "#06b6d4" },
        { id: "pocket-kbank-gifts", accountId: "kbank", name: "Gifts", sortOrder: 6, archived: false, balanceSatang: 100000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "gift", color: "#8b5cf6" },
        { id: "pocket-kbank-shopping", accountId: "kbank", name: "Shopping", sortOrder: 7, archived: false, balanceSatang: 100000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "shopping-bag", color: "#ec4899" },
      ]
    : [];
  const kbankExtraSatang = tallPockets.reduce((sum, pocket) => sum + pocket.balanceSatang, 0);

  // A slip-made pocket keeps its masked account number as its stored name (ADR 0018);
  // it reads as Pocket 1. SCB has no other pocket, so the number is stable.
  const numberedPockets = config.numberPocket
    ? [
        {
          id: "pocket-scb-2218", accountId: "scb", name: "•••2218", sortOrder: 1,
          archived: false, balanceSatang: 0, checkedAt: "2026-03-14T18:30:00+07:00",
          icon: null, color: null, accountLast4s: ["2218"],
        },
      ]
    : [];

  // The wallets screen's fixed data: kbank with two pockets, scb, and an unchecked
  // TrueMoney. Cash and Krungsri are the accounts still available to add.
  const walletsPayload = {
    totalAssetsSatang:
      5095000 + kbankExtraSatang + 321050 + cardBalanceSatang + (bitkubWallet ? bitkubWallet.balanceSatang : 0),
    investedSatang: bitkubWallet ? investedSatang : 0,
    owedSatang: 0 - cardBalanceSatang,
    unsetCount: 1,
    wallets: [
      {
        account: accounts[1],
        balanceSatang: 5095000 + kbankExtraSatang,
        isComplete: true,
        main: { balanceSatang: 1245000, checkedAt: "2026-03-15T09:00:00+07:00" },
        mainInUse: true,
        accountLast4s: ["1111"],
        holdings: [],
        pockets: [
          { id: "pocket-kbank-savings", accountId: "kbank", name: "Savings", sortOrder: 1, archived: false, balanceSatang: 3000000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "trending-up", color: "#22c55e", accountLast4s: ["2222"] },
          { id: "pocket-kbank-rent", accountId: "kbank", name: "Rent", sortOrder: 2, archived: false, balanceSatang: 850000, checkedAt: "2026-03-15T09:00:00+07:00", icon: "home", color: "#3b82f6", accountLast4s: ["3333"] },
          ...tallPockets,
        ],
      },
      {
        account: accounts[2],
        balanceSatang: 321050,
        isComplete: true,
        main: { balanceSatang: 321050, checkedAt: "2026-03-14T18:30:00+07:00" },
        mainInUse: true,
        accountLast4s: ["4444"],
        holdings: [],
        pockets: numberedPockets,
      },
      {
        account: accounts[3],
        balanceSatang: null,
        isComplete: false,
        main: { balanceSatang: null, checkedAt: null },
        mainInUse: true,
        holdings: [],
        pockets: [],
      },
      ...(cardWallet ? [cardWallet] : []),
      ...(bitkubWallet ? [bitkubWallet] : []),
    ],
    availableAccounts: [
      accounts[0],
      accounts[4],
      ...cardAccounts.filter((account) => !account.enabled),
      ...investAccounts.filter((account) => account.id !== "bitkub"),
    ],
  };

  const tags = [
    { id: "tag_trip", name: "trip", color: "#0ea5e9", disabled: false, sortOrder: 1 },
    { id: "tag_bigspending", name: "bigspending", color: "#ef4444", disabled: false, sortOrder: 2 },
  ];

  const settings = {
    language: config.lang, monthStartDay: 1, weekStartDay: 1, defaultView: "monthly",
    allowSharedAlbum: false, ownerNames: [], aksonOcrApiKey: "", aksonOcrModel: "",
    englishOcrEngine: "mlkit_latin", appLockEnabled: Boolean(config.appLock),
    reminderEnabled: Boolean(config.reminder), reminderTime: config.reminder ? "20:30" : "20:00",
    priceFeedEnabled: true,
    editSplitTransactions: false,
  };

  // [day of March 2026, time, kind, amount in baht, category, account, payee, extra fields]
  const baseRows = [
    [18, "08:10", "spending", 65, "cat_food", "cash", "Morning Coffee Cart", {}],
    [18, "09:05", "spending", 47, "cat_transport", "kbank", "Skytrain", { source: "slip_auto" }],
    [18, "12:20", "spending", 189, "cat_food", "kbank", "Noodle House", { source: "slip_auto", isReviewed: false }],
    [17, "13:45", "spending", 1290, "cat_shopping", "scb", "Online Marketplace", { source: "slip_auto", tagIds: ["tag_bigspending"] }],
    [17, "19:30", "spending", 320, "cat_food", "kbank", "Hot Pot Dinner", { source: "slip_auto" }],
    [16, "10:00", "transfer", 5000, null, "kbank", "To savings", { source: "slip_auto" }],
    [16, "18:40", "spending", 419, "cat_entertainment", "scb", "Movie Stream", { source: "recurring", recurringRuleId: "rule_stream" }],
    [15, "09:00", "income", 1250.5, "cat_cashback", "kbank", "Card cashback", {}],
    [15, "11:15", "spending", 846.75, "cat_necessities", "kbank", "Fresh Mart", { source: "slip_auto" }],
    [14, "16:25", "spending", 240, null, "kbank", "PROMPTPAY x1234", { source: "slip_auto", parseStatus: "needs_review", isReviewed: false }],
    [12, "07:50", "spending", 1500, "cat_transport", "scb", "Fuel Station", { source: "slip_auto" }],
    [10, "14:00", "spending", 3200, "cat_travel", "scb", "Seaside Guesthouse", { source: "slip_auto", tagIds: ["tag_trip"] }],
    [5, "20:10", "spending", 2140, "cat_home", "kbank", "Electricity bill", { source: "slip_auto" }],
    [1, "06:00", "income", 45000, "cat_salary", "kbank", "Salary", {}],
    [1, "08:30", "spending", 12000, "cat_home", "kbank", "Rent", { source: "recurring", recurringRuleId: "rule_rent", note: "Monthly rent" }],
  ];
  // The debts data set appends these rows, so the existing records keep their numbers.
  const debtRows = [
    [17, "20:30", "spending", 1350, "cat_food", "kbank", "Team Dinner", {}],
    [13, "18:05", "spending", 50, "cat_transport", "scb", "Taxi to client", {}],
    [9, "12:00", "income", 450, null, "kbank", "Ann", { countsAsIncome: false }],
    // ADR 0015: Ben lends the person ฿1,000 on the 12th, and ฿400 comes back on the 15th.
    [12, "10:00", "income", 1000, null, "cash", "Ben", {}],
    [15, "18:00", "spending", 400, null, "cash", "Ben", { note: "Paid back" }],
  ];
  // The salary data set appends one payslip (ADR 0022): net 44,650.00 is 50,000.00 gross less
  // tax 2,100, social security 750 and provident fund 2,500, in KBank on 1 March.
  const salaryRows = [
    [1, "09:00", "income", 44650, "cat_salary", "kbank", null, {
      legs: [
        { kind: "tax-withheld", categoryId: null, label: null, amountSatang: 210000 },
        { kind: "social-security", categoryId: null, label: null, amountSatang: 75000 },
        { kind: "provident-fund", categoryId: null, label: null, amountSatang: 250000 },
      ],
    }],
  ];
  // The split data set appends one spending split (ADR 0022): ฿1,000.00 at Big C on 10 March from
  // cash, the main category Food keeps the rest (฿600.00) and Necessities has ฿400.00.
  const splitRows = [
    [10, "13:20", "spending", 1000, "cat_food", "cash", "Big C", {
      legs: [{ kind: "category", categoryId: "cat_necessities", label: null, amountSatang: 40000 }],
    }],
  ];
  const rows = config.data === "debts" ? [...baseRows, ...debtRows]
    : config.data === "salary" ? [...baseRows, ...salaryRows]
    : config.data === "split" ? [...baseRows, ...splitRows]
    : baseRows;
  const records = rows.map(([day, time, kind, baht, categoryId, accountId, payeeRaw, extra], index) => {
    const localDate = "2026-03-" + pad(day);
    return {
      id: "rec-" + pad(index + 1), kind, amountSatang: Math.round(baht * 100), currency: "THB",
      localDate, localTime: time, accountId, categoryId, payeeRaw, note: null, source: "manual",
      parseStatus: "ok", isReviewed: true, recurringRuleId: null, tagIds: [], slipRef: null,
      slipQrRaw: null, slipOcrText: null, slipImagePath: null, createdAt: localDate + "T" + time + ":00Z",
      ...extra,
    };
  });
  // The engine sends records newest first; the appended rows slot in without changing an id.
  if (config.data === "debts" || config.data === "salary" || config.data === "split") {
    records.sort((a, b) =>
      (b.localDate + "T" + (b.localTime ?? "")).localeCompare(a.localDate + "T" + (a.localTime ?? ""))
    );
  }
  // The investment data set adds one buy, so Home's row shows the route into a holding
  // (ADR 0017) without changing any default scene.
  if (config.invest) {
    records.push({
      id: "rec-invest-1", kind: "transfer", amountSatang: 300000, currency: "THB",
      localDate: "2026-03-18", localTime: "10:30", accountId: "kbank", categoryId: null,
      payeeRaw: null, note: null, source: "manual", parseStatus: "ok", isReviewed: true,
      recurringRuleId: null, tagIds: [], slipRef: null, slipQrRaw: null, slipOcrText: null,
      slipImagePath: null, createdAt: "2026-03-18T10:30:00Z", countsAsIncome: true,
      pocketId: null, toAccountId: "bitkub", toPocketId: null,
      toHoldingId: "holding-bitkub-btc", units: "0.01",
    });
    records.sort((a, b) =>
      (b.localDate + "T" + (b.localTime ?? "")).localeCompare(a.localDate + "T" + (a.localTime ?? ""))
    );
  }
  const recordsById = new Map(records.map((record) => [record.id, record]));

  // ------------------------------------------------------------- debts data ---
  // ADR 0013: the default fixture stays free of debts; this data set is opt-in.
  const people = [
    { id: "p-ann", name: "Ann", contactKey: null, phone: "081-234-5678", note: "Lunch buddy from work", photoPath: "photos/ann.jpg", archived: false },
    { id: "p-ben", name: "Ben", contactKey: null, phone: null, note: null, photoPath: null, archived: false },
    { id: "p-office", name: "Office", contactKey: null, phone: null, note: null, photoPath: null, archived: false },
  ];
  const debtRef = (record) => ({
    id: record.id,
    localDate: record.localDate,
    amountSatang: record.amountSatang,
    payeeRaw: record.payeeRaw,
    note: record.note,
    categoryId: record.categoryId,
    accountId: record.accountId,
    pocketId: record.pocketId ?? null,
  });
  const debtItem = (row, record, payments = []) => {
    const paidSatang = payments.reduce((total, payment) => total + payment.amountSatang, 0);
    const outstandingSatang = Math.max(0, row.amountSatang - paidSatang);
    return {
      id: row.id,
      kind: row.kind,
      direction: row.kind === "borrowed" ? "youOwe" : "owedToYou",
      amountSatang: row.amountSatang,
      paidSatang,
      outstandingSatang,
      nonBudgetSatang: row.amountSatang,
      status: outstandingSatang === 0 ? "paid" : "open",
      forgivenAt: null,
      photoPath: row.photoPath ?? null,
      createdAt: record.localDate + "T12:00:00Z",
      personId: row.personId,
      personName: row.personName,
      record: debtRef(record),
      payments,
    };
  };
  const recordDebtOf = (debt) => ({
    id: debt.id,
    personId: debt.personId,
    personName: debt.personName,
    kind: debt.kind,
    amountSatang: debt.amountSatang,
    paidSatang: debt.paidSatang,
    outstandingSatang: debt.outstandingSatang,
    nonBudgetSatang: debt.nonBudgetSatang,
    status: debt.status,
    photoPath: debt.photoPath,
  });
  const februaryLunch = {
    id: "rec-feb-lunch", localDate: "2026-02-20", amountSatang: 45000, payeeRaw: "Lunch",
    note: null, categoryId: "cat_food", accountId: "kbank", pocketId: null,
  };
  const debtFixtures = (() => {
    if (config.data !== "debts") {
      return { openDebts: [], allDebts: [], peopleItems: [] };
    }
    const rec16 = recordsById.get("rec-16");
    const rec17 = recordsById.get("rec-17");
    const rec18 = recordsById.get("rec-18");
    const rec19 = recordsById.get("rec-19");
    const rec20 = recordsById.get("rec-20");
    const annDinner = debtItem(
      { id: "d-ann-dinner", kind: "lent", amountSatang: 45000, personId: "p-ann", personName: "Ann" },
      rec16
    );
    const benDinner = debtItem(
      {
        id: "d-ben-dinner",
        kind: "lent",
        amountSatang: 45000,
        personId: "p-ben",
        personName: "Ben",
        photoPath: "photos/dinner-bill.jpg",
      },
      rec16
    );
    const officeTaxi = debtItem(
      { id: "d-office-taxi", kind: "reimbursement", amountSatang: 5000, personId: "p-office", personName: "Office" },
      rec17
    );
    const annLunch = debtItem(
      { id: "d-ann-lunch", kind: "lent", amountSatang: 45000, personId: "p-ann", personName: "Ann" },
      februaryLunch,
      [{ recordId: "rec-18", localDate: "2026-03-09", amountSatang: 45000 }]
    );
    // Ben's borrowed ฿1,000, ฿400 of it already repaid: ฿600 still owed.
    const benBorrowed = debtItem(
      { id: "d-ben-borrowed", kind: "borrowed", amountSatang: 100000, personId: "p-ben", personName: "Ben" },
      rec19,
      [{ recordId: "rec-20", localDate: "2026-03-15", amountSatang: 40000 }]
    );
    rec16.debts = [recordDebtOf(annDinner), recordDebtOf(benDinner)];
    rec16.nonBudgetSatang = 90000;
    rec17.debts = [recordDebtOf(officeTaxi)];
    rec17.nonBudgetSatang = 5000;
    rec18.payback = { personId: "p-ann", personName: "Ann", allocatedSatang: 45000 };
    rec19.debts = [recordDebtOf(benBorrowed)];
    rec19.nonBudgetSatang = 100000;
    rec20.payback = { personId: "p-ben", personName: "Ben", allocatedSatang: 40000 };
    rec20.nonBudgetSatang = 40000;
    return {
      openDebts: [officeTaxi, annDinner, benDinner, benBorrowed],
      allDebts: [officeTaxi, annDinner, benDinner, annLunch, benBorrowed],
      peopleItems: [
        { ...people[0], openSatang: 45000, openCount: 1, youOweSatang: 0, youOweCount: 0, lastKind: "lent" },
        { ...people[1], openSatang: 45000, openCount: 1, youOweSatang: 60000, youOweCount: 1, lastKind: "lent" },
        { ...people[2], openSatang: 5000, openCount: 1, youOweSatang: 0, youOweCount: 0, lastKind: "reimbursement" },
      ],
    };
  })();

  // What a record counts in the budget view, and a kind's total for a view (ADR 0015).
  const budgetAmount = (record) => {
    if (record.kind === "spending") {
      if (record.outOfBudget) return 0;
      return record.amountSatang - (record.nonBudgetSatang ?? 0);
    }
    if (record.kind === "income") {
      if (record.countsAsIncome === false) return 0;
      return record.amountSatang - (record.nonBudgetSatang ?? 0);
    }
    return record.amountSatang;
  };
  const total = (list, kind, includeNonBudget = false) =>
    list.reduce((sum, record) => {
      if (record.kind !== kind) return sum;
      if (kind === "income" && record.countsAsIncome === false && !includeNonBudget) return sum;
      if (kind === "transfer" || includeNonBudget) return sum + record.amountSatang;
      return sum + budgetAmount(record);
    }, 0);

  // Month `offset` away from the fixed today. Only offset 0 has records.
  function period(offset) {
    const start = new RealDate(today.getFullYear(), today.getMonth() + offset, 1);
    const end = new RealDate(start.getFullYear(), start.getMonth() + 1, 0);
    const label = monthNames[start.getMonth()] + " " + String(start.getFullYear()).slice(2);
    return { startDate: iso(start), endDate: iso(end), label };
  }

  function recordsFor(offset, accountIds) {
    if (config.data === "empty" || offset !== 0) return [];
    return accountIds?.length ? records.filter((r) => accountIds.includes(r.accountId)) : records;
  }

  function homeData({ periodOffset = 0, accountIds = null }) {
    const list = recordsFor(periodOffset, accountIds);
    const dayGroups = [];
    for (const rec of list) {
      let group = dayGroups.at(-1);
      if (!group || group.localDate !== rec.localDate) {
        const date = new RealDate(rec.localDate + "T00:00:00");
        group = {
          localDate: rec.localDate,
          dayOfWeek: rec.localDate === iso(today) ? "Today" : dayNames[date.getDay()],
          dayNumber: date.getDate(), spendingSatang: 0, incomeSatang: 0, transferCount: 0, records: [],
        };
        dayGroups.push(group);
      }
      group.records.push(rec);
      if (rec.kind === "spending") group.spendingSatang += budgetAmount(rec);
      if (rec.kind === "income" && rec.countsAsIncome !== false) group.incomeSatang += budgetAmount(rec);
      if (rec.kind === "transfer") group.transferCount += 1;
    }
    const spending = total(list, "spending");
    const income = total(list, "income");
    const futureRecords = list.length
      ? [{ ruleId: "rule_rent", kind: "spending", amountSatang: 1200000, dueDate: "2026-04-01", categoryId: "cat_home", note: "Monthly rent", frequency: "monthly", dayOfMonth: 1 }]
      : [];
    const openDebts = config.data === "debts" ? { count: 3, satang: 95000 } : { count: 0, satang: 0 };
    const oweDebts = config.data === "debts" ? { count: 1, satang: 60000 } : { count: 0, satang: 0 };
    return {
      period: period(periodOffset), totalSpendingSatang: spending, totalIncomeSatang: income,
      totalTransferSatang: total(list, "transfer"), remainingSatang: income - spending, dayGroups,
      futureRecords, futureTotalSatang: futureRecords.reduce((total, f) => total + f.amountSatang, 0),
      needsReviewCount: list.filter((r) => r.parseStatus !== "ok").length, todayJottedCount: 3,
      syncStreakDays: 4, categorizeStreakDays: 2, bestStreakDays: 9,
      openDebtCount: openDebts.count, openDebtSatang: openDebts.satang,
      oweDebtCount: oweDebts.count, oweDebtSatang: oweDebts.satang,
    };
  }

  // The computed Summary entries ADR 0013 adds when the tick is on. The engine names
  // them itself, so the fixture keeps the same words.
  const NON_BUDGET_META = {
    "nonbudget:lent": { nameEn: "Lent", nameTh: "ให้ยืม", icon: "hand-coins", color: "#94a3b8" },
    "nonbudget:reimbursement": { nameEn: "To reimburse", nameTh: "รอเบิกคืน", icon: "briefcase", color: "#a1a1aa" },
    "nonbudget:payback": { nameEn: "Paid back", nameTh: "ได้เงินคืน", icon: "rotate-ccw", color: "#94a3b8" },
    "nonbudget:borrowed": { nameEn: "Borrowed", nameTh: "ยืมมา", icon: "hand-coins", color: "#94a3b8" },
    "nonbudget:repayment": { nameEn: "Paid back", nameTh: "คืนเงินแล้ว", icon: "rotate-ccw", color: "#a1a1aa" },
    "nonbudget:manual": { nameEn: "Not in budget", nameTh: "นอกงบ", icon: "eye-off", color: "#94a3b8" },
  };

  function summaryData({ periodOffset = 0, kind = "spending", accountIds = null, includeNonBudget = false }) {
    const list = recordsFor(periodOffset, accountIds);
    const byCategoryMap = new Map();
    const byTagMap = new Map();
    const addCategory = (categoryId, amount, nonBudgetSatang = 0, nonBudget = false) => {
      if (amount <= 0) return;
      const entry = byCategoryMap.get(categoryId) ?? {
        amountSatang: 0,
        count: 0,
        nonBudget,
        nonBudgetSatang: 0,
      };
      entry.amountSatang += amount;
      entry.nonBudgetSatang += nonBudgetSatang;
      entry.nonBudget = entry.nonBudget || nonBudget;
      entry.count += 1;
      byCategoryMap.set(categoryId, entry);
    };
    const addTag = (tagId, amount) => {
      if (amount <= 0) return;
      const entry = byTagMap.get(tagId) ?? { amountSatang: 0, count: 0 };
      entry.amountSatang += amount;
      entry.count += 1;
      byTagMap.set(tagId, entry);
    };

    for (const rec of list) {
      if (rec.kind !== kind) continue;
      if (kind === "income") {
        if (rec.countsAsIncome !== false) {
          const budget = budgetAmount(rec);
          if (includeNonBudget) {
            addCategory(rec.categoryId, rec.amountSatang, rec.amountSatang - budget);
            for (const tagId of rec.tagIds) addTag(tagId, rec.amountSatang);
          } else if (budget > 0) {
            addCategory(rec.categoryId, budget);
            for (const tagId of rec.tagIds) addTag(tagId, budget);
          }
        } else if (includeNonBudget) {
          // A payback keeps its own category when it has one, else the computed entry.
          addCategory(
            rec.categoryId ?? "nonbudget:payback",
            rec.amountSatang,
            rec.amountSatang,
            rec.categoryId === null,
          );
          for (const tagId of rec.tagIds) addTag(tagId, rec.amountSatang);
        }
        continue;
      }
      if (kind === "spending") {
        const budget = budgetAmount(rec);
        if (!includeNonBudget) {
          if (budget <= 0) continue;
          addCategory(rec.categoryId, budget);
          for (const tagId of rec.tagIds) addTag(tagId, budget);
          continue;
        }
        // Every spending record keeps its real category, with its outside-budget part.
        addCategory(rec.categoryId, rec.amountSatang, rec.amountSatang - budget);
        for (const tagId of rec.tagIds) addTag(tagId, rec.amountSatang);
        continue;
      }
      addCategory(rec.categoryId, rec.amountSatang);
      for (const tagId of rec.tagIds) addTag(tagId, rec.amountSatang);
    }

    const totalAmount = total(list, kind, includeNonBudget);
    const share = (amount) => (totalAmount ? Math.round((amount / totalAmount) * 1000) / 10 : 0);
    const byAmount = (a, b) => b.amountSatang - a.amountSatang;
    const byCategory = [...byCategoryMap].map(([categoryId, agg]) => {
      const meta = agg.nonBudget ? NON_BUDGET_META[categoryId] : undefined;
      const cat = categoryById.get(categoryId);
      return {
        categoryId,
        nameEn: meta?.nameEn ?? cat?.nameEn ?? "Uncategorized",
        nameTh: meta?.nameTh ?? cat?.nameTh ?? "ยังไม่จัดหมวด",
        icon: meta?.icon ?? cat?.icon ?? "ellipsis",
        color: meta?.color ?? cat?.color ?? "#94a3b8",
        ...agg,
        percentage: share(agg.amountSatang),
        nonBudget: agg.nonBudget,
      };
    }).sort(byAmount);
    const byTag = [...byTagMap].map(([tagId, agg]) => {
      const tag = tags.find((t) => t.id === tagId);
      return { tagId, name: tag.name, color: tag.color, ...agg, percentage: share(agg.amountSatang) };
    }).sort(byAmount);

    const spending = total(list, "spending", includeNonBudget);
    const income = total(list, "income", includeNonBudget);
    return {
      period: period(periodOffset), incomeSatang: income, spendingSatang: spending,
      transferSatang: total(list, "transfer"), remainingSatang: income - spending, byCategory, byTag,
    };
  }

  function compareData({ periodOffset = 0, kind = "spending", months = 6, accountIds = null, includeNonBudget = false }) {
    // Earlier months, oldest first; the current month comes from the records.
    const history = [1986000, 2241500, 1763000, 2530000, 2098000];
    const current = total(recordsFor(periodOffset, accountIds), kind, includeNonBudget);
    const bars = [];
    for (let i = months - 1; i >= 0; i -= 1) {
      const p = period(periodOffset - i);
      const amountSatang = i === 0 ? current : config.data === "empty" ? 0 : history[(history.length - i + 50) % history.length];
      bars.push({ label: p.label, startDate: p.startDate, endDate: p.endDate, amountSatang, isCurrent: i === 0 });
    }
    const averageSatang = Math.round(bars.reduce((t, b) => t + b.amountSatang, 0) / bars.length);
    return { bars, averageSatang, currentSatang: current, deltaVsAverageSatang: current - averageSatang };
  }

  // Budgets the drive script adds or deletes while the app is open. The screenshot
  // scenes never touch them, so their baselines keep the two fixed cards.
  const deletedBudgetIds = new Set();
  const extraBudgets = [];

  function budgets({ periodOffset = 0, accountIds = null }) {
    const list = recordsFor(periodOffset, accountIds);
    const daysRemaining = 14;
    const budget = (id, scopeType, scopeId, scopeLabel, scopeIcon, scopeColor, limitSatang, spentSatang) => ({
      id, scopeType, scopeId, scopeLabel, scopeIcon, scopeColor, periodType: "monthly", limitSatang, spentSatang,
      remainingSatang: limitSatang - spentSatang, spentPct: limitSatang ? Math.round((spentSatang / limitSatang) * 100) : 0,
      todayPacePct: 58, avgDailySpentSatang: Math.round(spentSatang / 18),
      avgDailyRemainingSatang: Math.round((limitSatang - spentSatang) / daysRemaining), daysRemaining,
      alertThresholdPct: 80,
    });
    const food = list.filter((r) => r.kind === "spending" && r.categoryId === "cat_food").reduce((t, r) => t + budgetAmount(r), 0);
    const fixed = list.length
      ? [
          budget("budget_total", "total", null, "Total Spending", null, "#FF4D94", 3000000, total(list, "spending")),
          budget("budget_food", "category", "cat_food", "Food", "utensils", "#f97316", 60000, food),
        ]
      : [];
    return [...fixed, ...extraBudgets].filter((b) => !deletedBudgetIds.has(b.id));
  }

  const payeeRules = [
    { id: "rule-1", pattern: "noodle house", categoryId: "cat_food", hitCount: 12, isBuiltin: false },
    { id: "rule-2", pattern: "skytrain", categoryId: "cat_transport", hitCount: 31, isBuiltin: false },
    { id: "rule-3", pattern: "fresh mart", categoryId: "cat_necessities", hitCount: 7, isBuiltin: false },
  ];

  function searchRecords({ query = "" }) {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    // The amount rule from src/lib/searchAmount.ts, repeated because this function is
    // serialised into the page and cannot import it.
    const cleaned = needle
      .replace(/[,\s฿]/g, "")
      .replace(/(baht|thb|บาท)$/, "")
      .replace(/\.+$/, "");
    const amount = /^(?:\d{2,}(?:\.\d{0,2})?|\d+\.\d{1,2})$/.test(cleaned) ? cleaned : null;
    return records.filter(
      (r) =>
        (r.payeeRaw ?? "").toLowerCase().includes(needle) ||
        (r.note ?? "").toLowerCase().includes(needle) ||
        (amount !== null && (r.amountSatang / 100).toFixed(2).includes(amount)),
    );
  }

  // ---------------------------------------------------------------- invoke ---
  // Every command a scene may call is listed here. A command that is missing
  // is recorded in __moojotUnmocked and fails the scene, so a new backend call
  // can't slip in and quietly render nothing.
  // Sync (docs/sync-screens.md, section 11). `syncState` is the state every Sync command answers with;
  // `syncKeys` is what the bridge's Keystore holds. Both start from the `sync` option.
  const SYNC_RECOVERY_KEY = "7K3M-9QXD-T4HB-2NWV-H8RC-M5PA-0ZGE-Y6SF-B1KT-C3VN-R7JQ-4DXM-W9EH-G2AP";
  let syncState = config.sync ?? "off";
  let syncKeys =
    config.sync === undefined || config.sync === "off"
      ? null
      : { blob: "fixture", ...(config.sync === "recovery" ? { recoveryKey: SYNC_RECOVERY_KEY } : {}) };
  const syncStatus = () => {
    const common = {
      ledgerSpace: null,
      problem: null,
      reason: null,
      held: [],
      waiting: 0,
      quarantined: 0,
      reviewFlags: 0,
      notice: null,
      warnings: [],
      applied: 0,
    };
    // Two minutes before the fixed clock, so the status line reads "11:58" on the fixed day.
    const kept = { lastRunAt: config.now - 120000, relayHost: "sync.example.com" };
    switch (syncState) {
      case "idle":
      case "recovery":
        return { ...common, ...kept, state: "idle" };
      case "held":
        return { ...common, ...kept, state: "held", held: [{ author: "local", count: 52, deleted: 40 }] };
      case "problem":
        return { ...common, ...kept, state: "problem", problem: "relay-unreachable", waiting: 3 };
      case "deleted":
        return { ...common, ...kept, state: "deleted", ledgerSpace: "0123456789abcdef0123456789abcdef" };
      case "restored":
        return { ...common, lastRunAt: null, relayHost: null, state: "needs-setup", reason: "restored-copy" };
      default:
        return { ...common, lastRunAt: null, relayHost: null, state: "off" };
    }
  };

  const handlers = {
    post_due_recurring_records: () => 0,
    get_settings: () => settings,
    update_settings: (args) => void Object.assign(settings, args.settings),
    get_accounts: () => accounts,
    get_wallets: () => walletsPayload,
    refresh_prices: () => ({ checked: [], stored: 0 }),
    price_feed_instruments: () => [],
    create_pocket: (args) => ({
      id: "pocket-fixture-new",
      accountId: args.accountId,
      name: args.name,
      sortOrder: 3,
      archived: false,
      icon: args.icon ?? null,
      color: args.color ?? null,
      balanceSatang: 0,
      checkedAt: "2026-03-18T12:00:00+07:00",
    }),
    rename_pocket: (args) => ({
      id: args.id,
      accountId: "kbank",
      name: args.name,
      sortOrder: 1,
      archived: false,
      icon: null,
      color: null,
      balanceSatang: 0,
      checkedAt: "2026-03-18T12:00:00+07:00",
    }),
    update_pocket: (args) => ({
      id: args.id,
      accountId: "kbank",
      name: args.name,
      sortOrder: 1,
      archived: false,
      icon: args.icon ?? null,
      color: args.color ?? null,
      balanceSatang: 0,
      checkedAt: "2026-03-18T12:00:00+07:00",
    }),
    archive_pocket: () => null,
    remove_pocket: () => null,
    remove_wallet: () => null,
    toggle_account_enabled: () => null,
    // The usual category on the account, so the reconcile scenes show the smart default.
    reconcile_guess: () => ({
      spendingCategoryId: "cat_food",
      incomeCategoryId: "cat_salary",
      counterpartAccountId: "cash",
      counterpartPocketId: null,
    }),
    reconcile_balance: () => walletsPayload,
    add_holding: () => walletsPayload,
    buy_holding: () => walletsPayload,
    update_holding: () => walletsPayload,
    remove_holding: () => walletsPayload,
    // Debts are empty outside the debts data set; the state-changing commands still
    // answer with a plausible object built from their input.
    list_people: () => debtFixtures.peopleItems,
    // The suggestion follows the payee's last debt, else the latest debt (ADR 0019).
    suggest_debt_person: (args) => {
      const payee = String(args.payee ?? "").trim().toLowerCase();
      const rows = [...debtFixtures.allDebts].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      );
      if (payee !== "") {
        const match = rows.find(
          (debt) => String(debt.record.payeeRaw ?? "").trim().toLowerCase() === payee,
        );
        if (match) return match.personId;
      }
      return rows[0]?.personId ?? null;
    },
    list_debts: (args) => (args.status === "all" ? debtFixtures.allDebts : debtFixtures.openDebts),
    save_person: (args) => {
      const input = args.input ?? {};
      const name = String(input.name ?? "").trim();
      const existing =
        people.find((person) => person.id === input.id) ??
        people.find((person) => person.name.toLowerCase() === name.toLowerCase());
      return {
        id: input.id ?? existing?.id ?? "p-new",
        name: name || existing?.name || "New person",
        contactKey: input.contactKey ?? existing?.contactKey ?? null,
        phone: input.phone ?? existing?.phone ?? null,
        note: input.note ?? existing?.note ?? null,
        photoPath: input.photoPath ?? existing?.photoPath ?? null,
        archived: false,
        openSatang: 0,
        openCount: 0,
        youOweSatang: 0,
        youOweCount: 0,
        lastKind: null,
      };
    },
    pay_back: (args) => {
      const input = args.input ?? {};
      const person = people.find((candidate) => candidate.id === input.personId);
      const localDate = input.localDate ?? iso(today);
      const amountSatang = Number(input.amountSatang) || 0;
      // Paying a debt back brings money in; repaying what the person owes sends it out.
      const repay = input.direction === "youOwe";
      return {
        id: repay ? "rec-repayment" : "rec-payback",
        kind: repay ? "spending" : "income",
        amountSatang,
        currency: "THB",
        localDate,
        localTime: "12:00",
        accountId: input.accountId ?? null,
        categoryId: null,
        payeeRaw: person?.name ?? null,
        note: "Paid back",
        source: "manual",
        parseStatus: "ok",
        isReviewed: true,
        recurringRuleId: null,
        tagIds: [],
        slipRef: null,
        slipQrRaw: null,
        slipOcrText: null,
        slipImagePath: null,
        createdAt: localDate + "T12:00:00Z",
        pocketId: input.pocketId ?? null,
        toAccountId: null,
        toPocketId: null,
        countsAsIncome: !repay,
        payback: {
          personId: input.personId ?? null,
          personName: person?.name ?? "",
          allocatedSatang: amountSatang,
        },
      };
    },
    archive_person: () => null,
    photo_paths_in_use: () => config.data === "debts"
      ? [
          ...people.map((person) => person.photoPath),
          ...debtFixtures.allDebts.map((debt) => debt.photoPath),
        ].filter(Boolean)
      : [],
    set_debt_forgiven: (args) => {
      const debt = debtFixtures.allDebts.find((candidate) => candidate.id === args.debtId);
      if (!debt) {
        return {
          id: args.debtId ?? "d-new",
          kind: "lent",
          direction: "owedToYou",
          amountSatang: 0,
          paidSatang: 0,
          outstandingSatang: 0,
          nonBudgetSatang: 0,
          status: args.forgiven ? "forgiven" : "open",
          forgivenAt: args.forgiven ? "2026-03-18T12:00:00Z" : null,
          photoPath: null,
          createdAt: "2026-03-18T12:00:00Z",
          personId: "p-ann",
          personName: "Ann",
          record: {
            id: "rec-1", localDate: iso(today), amountSatang: 0, payeeRaw: null,
            note: null, categoryId: null, accountId: null, pocketId: null,
          },
          payments: [],
        };
      }
      return {
        ...debt,
        forgivenAt: args.forgiven ? "2026-03-18T12:00:00Z" : null,
        status: args.forgiven ? "forgiven" : debt.status,
      };
    },
    // No old slips to re-read: the Home scenes stay free of the re-read notice.
    slip_reread_preview: () => [],
    slip_reread_apply: () => 0,
    // Never ask about sharing misfiled slips in a scene unless it asks for the prompt.
    slip_feedback_prompt: () => (config.slipFeedback ? { show: true, count: 3 } : { show: false, count: 0 }),
    slip_feedback_answer: () => null,
    get_categories: () => categories,
    get_tags: () => tags,
    list_scanned_months: () => (config.data === "empty" ? [] : ["2026-03", "2026-02"]),
    // The reminder-prompt scene saves one new jot. The picture is taken on the sheet, not the new row.
    save_record: () => ({ id: "saved-guide" }),
    get_home_data: homeData,
    get_summary_data: summaryData,
    get_compare_data: compareData,
    get_budgets: budgets,
    upsert_budget: (args) => {
      const input = args.input ?? {};
      const scope = input.scopeType === "category" ? categoryById.get(input.scopeId) : null;
      const limitSatang = Number(input.limitSatang) || 0;
      extraBudgets.push({
        id: "budget-extra-" + (extraBudgets.length + 1),
        scopeType: input.scopeType,
        scopeId: input.scopeId ?? null,
        scopeLabel: scope ? scope.nameEn : "Total Spending",
        scopeIcon: scope ? scope.icon : null,
        scopeColor: scope ? scope.color : "#FF4D94",
        periodType: "monthly",
        limitSatang,
        spentSatang: 0,
        remainingSatang: limitSatang,
        spentPct: 0,
        todayPacePct: 0,
        avgDailySpentSatang: 0,
        avgDailyRemainingSatang: Math.round(limitSatang / 30),
        daysRemaining: 30,
        alertThresholdPct: 80,
      });
    },
    delete_budget: (args) => void deletedBudgetIds.add(args.id),
    // The record sheet's trash queues its delete behind the undo toast; the scene is the
    // toast, so the call itself has nothing to remove here.
    delete_record: () => null,
    get_album_scan_keywords: () => [],
    list_known_slip_media_ids: () => [],
    list_payee_rules: () => payeeRules,
    suggest_categories: () => [],
    set_record_category: () => null,
    search_records: searchRecords,
    get_record: ({ id }) => records.find((r) => r.id === id) ?? null,
    get_last_salary: () => records.find((r) => r.kind === "income" && (r.legs?.length ?? 0) > 0) ?? null,
    "plugin:app|version": () => config.appVersion,
    // Feedback to the intake Worker (#1195): a synthetic receipt; the scene never posts.
    send_feedback: () => ({ id: "feedback-fixture-receipt", expiresOn: "2026-09-14" }),
    // Sync (docs/sync-screens.md, section 11). The answers follow `syncState`, so a turn-on, an add or a
    // turn-off in a walk moves the screens on, as the adapter would.
    sync_status: () => syncStatus(),
    sync_now: () => syncStatus(),
    sync_unlock: () => syncStatus(),
    sync_decide_hold: () => {
      syncState = "idle";
      return syncStatus();
    },
    sync_turn_on: () => {
      if (config.syncTurnOnError !== undefined) throw config.syncTurnOnError;
      syncState = "idle";
      syncKeys = { blob: "fixture" };
      return { recoveryKey: SYNC_RECOVERY_KEY, keystoreBlob: "fixture" };
    },
    sync_add_phone: () => {
      syncState = "idle";
      return { keystoreBlob: "fixture" };
    },
    sync_turn_off: () => {
      syncState = "off";
      syncKeys = null;
      return syncStatus();
    },
    // The Demo's rule: 12 characters or more are strong, and the score is 4 then.
    sync_check_password: ({ password }) => {
      const length = [...password].length;
      return { length, score: length >= 12 ? 4 : 1, ok: length >= 12 };
    },
    sync_generate_passphrase: () => "lantern copper unveil drizzle mosaic tadpole",
    // Sharing (docs/sync-screens.md, section 13): nothing is shared in the fixture, so the sharing section stays hidden
    // and the Sync screens keep their pixels. A change to a space answers the fixed code the Demo gives.
    sync_spaces: () => [],
    sync_requests: () => [],
    sync_shared: () => [],
    sync_members: () => [],
    sync_space_create: () => {
      throw "demo";
    },
    sync_invite: () => {
      throw "demo";
    },
    sync_join_space: () => {
      throw "demo";
    },
    sync_admit: () => {
      throw "demo";
    },
    sync_decline: () => {
      throw "demo";
    },
    sync_accept: () => {
      throw "demo";
    },
    sync_remove: () => {
      throw "demo";
    },
    sync_leave: () => {
      throw "demo";
    },
    sync_set_role: () => {
      throw "demo";
    },
    sync_summaries: () => {
      throw "demo";
    },
    // Sharing misfiled slips (#1195): the fixture has nothing to share and no picture.
    donation_candidates: () => ({ items: [], skipped: 0 }),
    donation_image: () => {
      throw "donation_no_image";
    },
    send_donation: () => ({
      id: "donation-fixture-receipt",
      expiresOn: "2026-09-14",
      withImage: false,
    }),
    intake_receipts: () => [],
    intake_receipts_status: () => ({ states: {}, offline: false }),
    delete_intake_receipt: () => "deleted",
    // The person closes Android's unlock prompt: the lock card stays up.
    "plugin:biometric|authenticate": () => {
      throw { message: "Cancel button was pressed", code: "userCancel" };
    },
  };

  window.__moojotUnmocked = [];
  let callbackId = 0;

  // ------------------------------------------------------- android bridge ---
  if (config.android) {
    window.__moojotScans = [];
    // The optional Trajectonomics account's fake, starting where the scene asks.
    let platformName =
      config.platform === "signed-in" || config.platform === "signed-in-phones" ? "Nok" : null;
    let photoPickSeq = 0;
    // "signing-in" is the browser hand-off that has not come back to the app yet;
    // "signing-in-exchanging" is the code back and the token exchange running.
    const platformState = () => {
      if (config.platform === "signing-in") return JSON.stringify({ status: "signing-in" });
      if (config.platform === "signing-in-exchanging") {
        return JSON.stringify({ status: "signing-in", phase: "exchanging" });
      }
      if (config.platform === "signed-out-cancelled") {
        return JSON.stringify({ status: "signed-out", error: "cancelled" });
      }
      return JSON.stringify(
        platformName
          ? {
              status: "signed-in",
              name: platformName,
              ...(config.platform === "signed-in-phones" ? { signIns: 2 } : {}),
            }
          : { status: "signed-out" },
      );
    };
    window.MooJotAndroid = {
      isAndroidNative: () => true,
      setStatusBarLight: () => {},
      hasGalleryPermission: () => config.android === "granted",
      requestGalleryPermission: () => {},
      // Records the scan and never answers, so the app stays in its "scanning" state.
      scanBankSlips: (keywordsJson, includeShared, sinceSec) => void window.__moojotScans.push({ sinceSec, includeShared }),
      pickSlipPhoto: () => {},
      // A person's avatar or a debt's bill (ADR 0015): the same synthetic pictures.
      pickPhoto: (purpose) => {
        photoPickSeq += 1;
        const path = "photos/shot" + photoPickSeq + ".jpg";
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("moojot:photo-picked", { detail: { purpose, path } }),
          );
        }, 300);
      },
      readPhotoDataUrl: (path) => (PHOTO_PATH.test(path) ? photoSvg(path) : ""),
      prunePhotos: () => {},
      backfillExistingSlips: () => {},
      readSlipImageDataUrl: () => null,
      shareTextFile: () => false,
      pickStatementPdf: () => {},
      setRecentsHidden: () => {},
      hasNotificationPermission: () => true,
      requestNotificationPermission: () => {},
      configureReminder: () => {},
      markJotted: () => {},
      updateWidget: () => {},
      takeWidgetAction: () => "",
      requestPinWidget: () => false,
      widgetCount: () => 0,
      platformSignIn: () => {
        platformName = "Nok";
        window.dispatchEvent(new CustomEvent("openjot:platform-auth", { detail: {} }));
      },
      platformSignOut: () => {
        platformName = null;
        window.dispatchEvent(new CustomEvent("openjot:platform-auth", { detail: {} }));
      },
      platformState,
      platformOpen: () => {},
      // Sync's Keystore stand-in (section 11), kept in this page: a reload starts with the fixture's keys.
      ...(config.sync === undefined
        ? {}
        : {
            syncSaveKeys: (blob, recoveryKey) => {
              syncKeys = recoveryKey === "" ? { blob } : { blob, recoveryKey };
              return true;
            },
            syncLoadKeys: () =>
              JSON.stringify(syncKeys === null ? { state: "none" } : { state: "ok", ...syncKeys }),
            syncForgetRecoveryKey: () => {
              if (syncKeys !== null) syncKeys = { blob: syncKeys.blob };
              return true;
            },
            syncClearKeys: () => {
              syncKeys = null;
              return true;
            },
          }),
    };
  }
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args = {}) => {
      const handler = handlers[cmd];
      if (!handler) {
        window.__moojotUnmocked.push(cmd);
        return null;
      }
      // Hand out copies so the app can't change the fixture between calls.
      const result = handler(args);
      return result === undefined ? null : JSON.parse(JSON.stringify(result));
    },
    transformCallback: (callback, once) => {
      const id = ++callbackId;
      window["_" + id] = (payload) => {
        if (once) delete window["_" + id];
        callback?.(payload);
      };
      return id;
    },
    unregisterCallback: (id) => {
      delete window["_" + id];
    },
    convertFileSrc: (path) => path,
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  };
}
