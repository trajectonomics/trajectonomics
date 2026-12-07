// The Demo build's synthetic starting data (ADR 0007). It is generated around the real current
// date, so the Demo always opens on a month with records, and every date it writes is today or
// earlier. Nothing here is real financial data, and the Demo writes nothing to a server or to the
// browser's storage: the installer keeps the whole state in memory and reloading starts it again.

import type {
  Account,
  AppSettings,
  AssetClass,
  Category,
  DebtKind,
  RecordItem,
  RecordKind,
  Tag,
} from "../types";
import { INVEST_APPS } from "../investApps.ts";

/** A budget as the app stores it, before a period's spending is worked out. */
export interface DemoBudget {
  id: string;
  scopeType: "total" | "category" | "tag";
  scopeId: string | null;
  periodType: "monthly" | "weekly";
  limitSatang: number;
  alertThresholdPct: number;
}

/** One recurring rule the Demo posts from when it comes due. */
export interface DemoRecurringRule {
  id: string;
  kind: RecordKind;
  amountSatang: number;
  categoryId: string | null;
  accountId: string | null;
  note: string | null;
  frequency: "monthly";
  dayOfMonth: number;
  /** The next date this rule posts, "YYYY-MM-DD". */
  nextDue: string;
  pocketId: string | null;
  toAccountId: string | null;
  toPocketId: string | null;
  countsAsIncome: boolean;
}

/** One pocket as the app stores it; its balance is worked out from the anchors. */
export interface DemoPocket {
  id: string;
  accountId: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  icon: string | null;
  color: string | null;
}

/** "On localDate, at setAt, this slot held balanceSatang." */
export interface DemoAnchor {
  id: string;
  accountId: string;
  pocketId: string | null;
  balanceSatang: number;
  localDate: string;
  setAt: string;
  /** True for an anchor the engine wrote to keep a balance it already showed (ADR 0020 section 5). */
  kept: boolean;
}

/** One asset in one investment Wallet; its value is worked out from the checks. */
export interface DemoHolding {
  id: string;
  accountId: string;
  assetClass: AssetClass;
  market: string | null;
  name: string;
  symbol: string;
  createdAt: string;
}

/** "At setAt, this holding was units, the app said it was worth valueSatang." */
export interface DemoHoldingCheck {
  id: string;
  holdingId: string;
  units: string;
  valueSatang: number | null;
  costSatang: number | null;
  localDate: string;
  setAt: string;
}

/** One pending improvement an old slip's re-read would make, the way the Rust planner finds it. */
export interface DemoSlipReread {
  recordId: string;
  /** The name the current parser reads from the stored OCR text; `null` keeps the stored name. */
  payeeRaw: string | null;
  /** The slip's note, applied only when the record has none. */
  note: string | null;
}

/** Someone who owes money back, or is owed money (ADR 0013, ADR 0015). */
export interface DemoPerson {
  id: string;
  name: string;
  contactKey: string | null;
  phone: string | null;
  note: string | null;
  photoPath: string | null;
  archived: boolean;
  createdAt: string;
}

/** One part of a record that a Person owes back, or that the person owes back. */
export interface DemoDebt {
  id: string;
  recordId: string;
  personId: string;
  kind: DebtKind;
  amountSatang: number;
  forgivenAt: string | null;
  photoPath: string | null;
  createdAt: string;
}

/** One income record's payment of one debt. */
export interface DemoDebtPayment {
  id: string;
  debtId: string;
  recordId: string;
  amountSatang: number;
  createdAt: string;
}

/** One of the person's own account numbers, learned from a slip (ADR 0018). */
export interface DemoOwnBankAccount {
  accountId: string;
  last4: string;
  pocketId: string | null;
}

/** Everything the Demo's in-memory backend changes, and the commands read. */
export interface DemoState {
  version: string;
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  records: RecordItem[];
  /** The day each balance-check adjustment adjusts since, by record id (`records.adjusts_since`, ADR 0020 section 5). */
  adjustsSince: Record<string, string>;
  people: DemoPerson[];
  debts: DemoDebt[];
  debtPayments: DemoDebtPayment[];
  budgets: DemoBudget[];
  pockets: DemoPocket[];
  balanceAnchors: DemoAnchor[];
  ownBankAccounts: DemoOwnBankAccount[];
  holdings: DemoHolding[];
  holdingChecks: DemoHoldingCheck[];
  payeeRules: { id: string; pattern: string; categoryId: string; hitCount: number; isBuiltin: boolean }[];
  recurringRules: DemoRecurringRule[];
  knownMediaIds: string[];
  scannedMonths: string[];
  /** The content hash of every slip already imported, so a second scan is all duplicates. */
  importedSlips: string[];
  /** The slips the fake scanner sends, fixed when the Demo starts. */
  scanSlips: DemoSlip[];
  /** Old slips whose stored name or note a re-read would improve. */
  slipRereads: DemoSlipReread[];
  /** Receipts a Demo send keeps, so the Shared list and backup have something to show. */
  intakeReceipts: DemoIntakeReceipt[];
  nextId: number;
}

/** One Demo receipt; the Demo never posts anywhere, so the secret is synthetic. */
export interface DemoIntakeReceipt {
  id: string;
  secret: string;
  kind: "feedback" | "donation";
  recordId: string | null;
  withImage: boolean;
  sentOn: string;
  expiresOn: string;
}

/** One synthetic slip the fake Android scanner sends to the app. */
export interface DemoSlip {
  mediaStoreId: string;
  contentSha256: string;
  albumName: string;
  qrRaw: string | null;
  ocrText: string;
  dateAddedSec: number;
}

const MONTH_SHORT_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A local date as the backend writes it, "YYYY-MM-DD". */
export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A local date and time as a record's creation stamp, "YYYY-MM-DDTHH:MM:00". */
export function createdAt(date: Date, time: string): string {
  return `${localDate(date)}T${time}:00`;
}

let lastStampMs = 0;

/**
 * A real ISO timestamp from the Demo's clock, strictly increasing across calls, so a
 * record made after a balance check is always stamped after it.
 */
export function demoStamp(now: Date): string {
  const ms = Math.max(now.getTime(), lastStampMs + 1);
  lastStampMs = ms;
  return new Date(ms).toISOString();
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The period label the real backend prints: "Mar 26", or a range when the month start is not 1. */
export function periodLabel(start: Date, end: Date, monthStartDay: number): string {
  if (monthStartDay === 1) {
    return `${MONTH_SHORT_EN[start.getMonth()]} ${String(start.getFullYear() % 100).padStart(2, "0")}`;
  }
  return `${start.getDate()} ${MONTH_SHORT_EN[start.getMonth()]} - ${end.getDate()} ${MONTH_SHORT_EN[end.getMonth()]}`;
}

/** The default categories the app seeds (src-tauri/src/db.rs), so the Demo looks like the app. */
function defaultCategories(): Category[] {
  const category = (
    id: string,
    nameEn: string,
    nameTh: string,
    kind: "spending" | "income",
    icon: string,
    color: string,
    sortOrder: number,
  ): Category => ({ id, nameEn, nameTh, kind, icon, color, isSystem: true, sortOrder, archived: false });
  return [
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
}

/**
 * The card wallets the engine seeds (ADR 0020 section 2, `ALL_CARD_ISSUERS`): one per statement
 * issuer, disabled until the person adds one. The Demo enables KTC, which owes money.
 */
const DEMO_CARDS: readonly { id: string; nameEn: string; nameTh: string; color: string }[] = [
  { id: "card_kbank", nameEn: "KBank credit card", nameTh: "บัตรเครดิตกสิกรไทย", color: "#138F2D" },
  { id: "card_scb", nameEn: "CardX (SCB)", nameTh: "บัตรเครดิตคาร์ดเอ็กซ์", color: "#4E2A84" },
  { id: "card_ktc", nameEn: "KTC", nameTh: "เคทีซี", color: "#0B4F9C" },
  { id: "card_krungsri", nameEn: "Krungsri credit card", nameTh: "บัตรเครดิตกรุงศรี", color: "#FEC43B" },
  { id: "card_bbl", nameEn: "Bangkok Bank credit card", nameTh: "บัตรเครดิตกรุงเทพ", color: "#1E4598" },
  { id: "card_ttb", nameEn: "ttb credit card", nameTh: "บัตรเครดิตทีทีบี", color: "#F26B21" },
  { id: "card_uob", nameEn: "UOB credit card", nameTh: "บัตรเครดิตยูโอบี", color: "#0A2A6B" },
  { id: "card_aeon", nameEn: "AEON", nameTh: "อิออน", color: "#E60012" },
];

/** The accounts the Demo shows: cash, two banks, an e-wallet, the eight cards, and the 58 apps. */
function defaultAccounts(): Account[] {
  const accounts: Account[] = [
    { id: "cash", nameEn: "Cash", nameTh: "เงินสด", kind: "cash", bankCode: null, color: "#10b981", usesSharedAlbum: false, enabled: true },
    { id: "kbank", nameEn: "Kasikornbank", nameTh: "กสิกรไทย", kind: "bank", bankCode: "004", color: "#138f2d", usesSharedAlbum: true, enabled: true },
    { id: "scb", nameEn: "Siam Commercial Bank", nameTh: "ไทยพาณิชย์", kind: "bank", bankCode: "014", color: "#4e2e7f", usesSharedAlbum: true, enabled: true },
    { id: "truemoney", nameEn: "TrueMoney Wallet", nameTh: "ทรูมันนี่", kind: "wallet", bankCode: null, color: "#f36f21", usesSharedAlbum: false, enabled: true },
  ];
  for (const card of DEMO_CARDS) {
    accounts.push({
      id: card.id,
      nameEn: card.nameEn,
      nameTh: card.nameTh,
      kind: "card",
      bankCode: null,
      color: card.color,
      usesSharedAlbum: false,
      enabled: card.id === "card_ktc",
    });
  }
  // Every investment app is seeded too, as the backend does (ADR 0014). Bitkub and Finnomena
  // hold something in the Demo, so the Wallet tab opens with two investments; the rest stay
  // disabled until the person adds one.
  for (const app of INVEST_APPS) {
    accounts.push({
      id: app.id,
      nameEn: app.nameEn,
      nameTh: app.nameTh,
      kind: "invest",
      bankCode: null,
      color: app.color,
      usesSharedAlbum: false,
      enabled: app.id === "bitkub" || app.id === "finnomena",
    });
  }
  return accounts;
}

function defaultTags(): Tag[] {
  return [
    { id: "tag_trip", name: "trip", color: "#0ea5e9", disabled: false, sortOrder: 1 },
    { id: "tag_bigspending", name: "bigspending", color: "#ef4444", disabled: false, sortOrder: 2 },
    { id: "tag_work", name: "work", color: "#d97706", disabled: false, sortOrder: 3 },
  ];
}

/** [day, time, kind, amount in baht, category, account, payee, extra] for one month. */
const MONTH_ROWS: readonly (readonly [number, string, RecordKind, number, string | null, string | null, string, { source?: RecordItem["source"]; tags?: string[]; note?: string; pocketId?: string | null; toAccountId?: string | null; toPocketId?: string | null }?])[] = [
  [1, "06:00", "income", 45000, "cat_salary", "kbank", "Salary", {}],
  [1, "08:30", "spending", 12000, "cat_home", "kbank", "Rent", { source: "recurring", note: "Monthly rent" }],
  [2, "08:10", "spending", 65, "cat_food", "cash", "Morning Coffee Cart", {}],
  [3, "09:05", "spending", 47, "cat_transport", "kbank", "Skytrain", { source: "slip_auto" }],
  [4, "12:20", "spending", 189, "cat_food", "kbank", "Noodle House", { source: "slip_auto" }],
  [5, "08:15", "spending", 55, null, "cash", "Morning Coffee Cart", {}],
  [6, "13:45", "spending", 1290, "cat_shopping", "scb", "Online Marketplace", { source: "slip_auto", tags: ["tag_bigspending"] }],
  [8, "19:30", "spending", 320, "cat_food", "kbank", "Hot Pot Dinner", { source: "slip_auto" }],
  [9, "10:00", "transfer", 5000, null, "kbank", "Somchai's account", { source: "slip_auto" }],
  [10, "18:40", "spending", 419, "cat_entertainment", "scb", "Movie Stream", { source: "recurring" }],
  [11, "09:00", "income", 1250.5, "cat_cashback", "kbank", "Card cashback", {}],
  [12, "09:20", "transfer", 2000, null, "kbank", "To savings", { source: "slip_auto", toAccountId: "kbank", toPocketId: "pocket-kbank-savings" }],
  [12, "11:15", "spending", 846.75, "cat_necessities", "kbank", "Fresh Mart", { source: "slip_auto" }],
  [13, "09:15", "spending", 85, "cat_food", "truemoney", "Street food", { source: "slip_auto" }],
  [13, "12:30", "spending", 210, null, "kbank", "Noodle House", { source: "slip_auto" }],
  [14, "16:25", "spending", 240, null, "kbank", "PROMPTPAY x1234", { source: "slip_auto" }],
  [15, "07:50", "spending", 1500, "cat_transport", "scb", "Fuel Station", { source: "slip_auto" }],
  [17, "14:00", "spending", 3200, "cat_travel", "scb", "Seaside Guesthouse", { source: "slip_auto", tags: ["tag_trip"] }],
  [18, "20:10", "spending", 2140, "cat_home", "kbank", "Electricity bill", { source: "slip_auto" }],
  [19, "10:40", "transfer", 1500, null, "kbank", "Savings to SCB", { pocketId: "pocket-kbank-savings", toAccountId: "scb" }],
  [20, "12:40", "spending", 158, "cat_food", "cash", "Market Lunch", {}],
  [21, "17:05", "spending", 520, "cat_health", "card_ktc", "Pharmacy", { source: "slip_auto" }],
  [22, "10:30", "income", 3200, "cat_wages", "kbank", "Freelance invoice", { tags: ["tag_work"] }],
  [22, "18:45", "spending", 380, null, "card_ktc", "Pharmacy", { source: "slip_auto" }],
  [23, "19:15", "spending", 89, "cat_food", "cash", "Night Market", {}],
  [24, "08:00", "spending", 250, "cat_family", "kbank", "Pet food", { source: "slip_auto" }],
  [24, "09:00", "transfer", 800, null, null, "Nok's account", { toAccountId: "kbank" }],
  [25, "15:45", "spending", 750, "cat_shopping", "card_ktc", "Bookstore", { source: "slip_auto" }],
  [26, "11:20", "spending", 120, "cat_giving", "cash", "Temple offering", {}],
  [27, "13:10", "spending", 640, "cat_entertainment", "scb", "Cinema", { source: "slip_auto" }],
  [28, "09:30", "spending", 60, "cat_food", "cash", "Coffee", {}],
] as const;

/** The template's last day. The current month is squeezed into the days that have happened so far, so the Demo always opens on a "Today" group. */
const LAST_TEMPLATE_DAY = 28;

/** One record generated for one month, with no date after `now`. */
function rowsForMonth(now: Date, monthsBack: number): RecordItem[] {
  const year = now.getFullYear();
  const month = now.getMonth() - monthsBack;
  const start = new Date(year, month, 1);
  const lastDay = monthsBack === 0 ? now.getDate() : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const records: RecordItem[] = [];
  for (const [index, row] of MONTH_ROWS.entries()) {
    const [templateDay, time, kind, baht, categoryId, accountId, payeeRaw, extra] = row;
    const day = monthsBack === 0
      ? Math.max(1, Math.round((templateDay / LAST_TEMPLATE_DAY) * lastDay))
      : templateDay;
    if (day > lastDay) continue;
    const local = new Date(start.getFullYear(), start.getMonth(), day);
    const source = extra?.source ?? "manual";
    records.push({
      id: `rec-${monthsBack}-${index}`,
      kind,
      amountSatang: Math.round(baht * 100),
      currency: "THB",
      localDate: localDate(local),
      localTime: time,
      accountId,
      categoryId,
      payeeRaw,
      note: extra?.note ?? null,
      source,
      parseStatus: "ok",
      isReviewed: true,
      recurringRuleId: source === "recurring" ? (kind === "spending" && categoryId === "cat_home" ? "rule_rent" : "rule_stream") : null,
      tagIds: extra?.tags ?? [],
      slipRef: null,
      slipQrRaw: null,
      slipOcrText: null,
      slipImagePath: null,
      // A seed row made "later today" would be counted again after a balance check made now.
      createdAt: new Date(Math.min(new Date(`${localDate(local)}T${time}:00`).getTime(), now.getTime() - 1)).toISOString(),
      pocketId: extra?.pocketId ?? null,
      toAccountId: extra?.toAccountId ?? null,
      toPocketId: extra?.toPocketId ?? null,
      countsAsIncome: true,
    });
  }
  return records;
}

/** The first day of the next calendar month, relative to `now`. */
export function nextMonthFirst(now: Date): string {
  return localDate(new Date(now.getFullYear(), now.getMonth() + 1, 1));
}

/** The Demo's pockets and balance checks, dated the first day of this month. */
function seedWallets(now: Date): { pockets: DemoPocket[]; balanceAnchors: DemoAnchor[] } {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const local = localDate(first);
  const setAt = createdAt(first, "00:00");
  const pockets: DemoPocket[] = [
    {
      id: "pocket-kbank-savings",
      accountId: "kbank",
      name: "Savings",
      sortOrder: 1,
      archived: false,
      createdAt: setAt,
      icon: "trending-up",
      color: "#22c55e",
    },
    {
      id: "pocket-kbank-rent",
      accountId: "kbank",
      name: "Rent",
      sortOrder: 2,
      archived: false,
      createdAt: setAt,
      icon: "home",
      color: "#3b82f6",
    },
  ];
  const anchor = (
    accountId: string,
    pocketId: string | null,
    balanceSatang: number,
  ): DemoAnchor => ({
    id: `anchor-${accountId}-${pocketId ?? "main"}`,
    accountId,
    pocketId,
    balanceSatang,
    localDate: local,
    setAt,
    kept: false,
  });
  return {
    pockets,
    balanceAnchors: [
      anchor("kbank", null, 4_500_000),
      anchor("kbank", "pocket-kbank-savings", 1_200_000),
      anchor("kbank", "pocket-kbank-rent", 0),
      anchor("scb", null, 1_250_000),
      anchor("cash", null, 50_000),
      // KTC owes 8,200 ฿ at the start of the month, before its purchases (ADR 0020 section 5).
      anchor("card_ktc", null, -820_000),
    ],
  };
}

/** The Demo's two investments: synthetic units, values and costs, no real prices. */
function seedHoldings(now: Date): { holdings: DemoHolding[]; holdingChecks: DemoHoldingCheck[] } {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const local = localDate(first);
  const setAt = createdAt(first, "00:00");
  const holding = (
    id: string,
    accountId: string,
    assetClass: AssetClass,
    market: string | null,
    name: string,
  ): DemoHolding => ({
    id,
    accountId,
    assetClass,
    market,
    name,
    symbol: name.replace(/\s+/g, " ").trim().toUpperCase(),
    createdAt: setAt,
  });
  const check = (
    id: string,
    holdingId: string,
    units: string,
    valueSatang: number | null,
    costSatang: number | null,
  ): DemoHoldingCheck => ({ id, holdingId, units, valueSatang, costSatang, localDate: local, setAt });
  return {
    holdings: [
      holding("holding-demo-btc", "bitkub", "crypto", null, "Bitcoin"),
      holding("holding-demo-fund", "finnomena", "fund", null, "K-USA-A(A)"),
    ],
    holdingChecks: [
      check("check-demo-btc", "holding-demo-btc", "0.052", 15_000_000, 12_000_000),
      check("check-demo-fund", "holding-demo-fund", "1250.5", 3_500_000, 3_000_000),
    ],
  };
}

/** The slips the fake gallery scanner answers with: three recent slips, dated before today. */
function scanSlips(now: Date): DemoSlip[] {
  const slips = [
    { album: "K PLUS", payee: "Noodle House", amount: "185.00", minutesAgo: 60 },
    { album: "SCB EASY", payee: "Skytrain", amount: "47.00", minutesAgo: 180 },
    { album: "K PLUS", payee: "Fresh Mart", amount: "312.50", minutesAgo: 1440 },
  ] as const;
  return slips.map((slip, index) => {
    const at = new Date(now.getTime() - slip.minutesAgo * 60_000);
    const mediaStoreId = `media-demo-${index + 1}`;
    return {
      mediaStoreId,
      contentSha256: `sha-demo-${index + 1}`,
      albumName: slip.album,
      qrRaw: null,
      ocrText: `OpenJot synthetic slip\nMerchant: ${slip.payee}\nAmount: ${slip.amount} THB\nDate: ${localDate(at)}`,
      dateAddedSec: Math.floor(at.getTime() / 1000),
    };
  });
}

function defaultSettings(language: "en" | "th"): AppSettings {
  return {
    language,
    monthStartDay: 1,
    weekStartDay: 1,
    defaultView: "monthly",
    allowSharedAlbum: false,
    ownerNames: [],
    aksonOcrApiKey: "",
    aksonOcrModel: "",
    englishOcrEngine: "mlkit_latin",
    appLockEnabled: false,
    reminderEnabled: false,
    reminderTime: "20:00",
    priceFeedEnabled: true,
    editSplitTransactions: false,
  };
}

/** The money owed back the Demo starts with: two made-up people and no real names. */
interface SeedDebts {
  people: DemoPerson[];
  debts: DemoDebt[];
  debtPayments: DemoDebtPayment[];
  extraRecords: RecordItem[];
}

/**
 * A split dinner with Ann, a work taxi that Office reimburses in full, and an earlier
 * lunch Ann has already paid back, so every Debts state is on screen from the start.
 */
function seedDebts(records: readonly RecordItem[], now: Date): SeedDebts {
  const stamp = (day: number, time: string) =>
    new Date(Math.min(new Date(`${localDate(new Date(now.getFullYear(), now.getMonth(), day))}T${time}:00`).getTime(), now.getTime() - 1)).toISOString();
  const todayDay = now.getDate();
  const people: DemoPerson[] = [
    {
      id: "person-ann", name: "Ann", contactKey: null, phone: null, note: null, photoPath: null,
      archived: false, createdAt: stamp(1, "00:00"),
    },
    {
      id: "person-office", name: "Office", contactKey: null, phone: null, note: null, photoPath: null,
      archived: false, createdAt: stamp(1, "00:01"),
    },
  ];
  const debts: DemoDebt[] = [];
  const dinner = records.find((record) => record.id === "rec-0-7");
  if (dinner !== undefined) {
    debts.push({
      id: "debt-dinner-ann",
      recordId: dinner.id,
      personId: "person-ann",
      kind: "lent",
      amountSatang: 20000,
      forgivenAt: null,
      photoPath: null,
      createdAt: dinner.createdAt,
    });
  }
  const taxi = records.find((record) => record.id === "rec-0-14");
  if (taxi !== undefined) {
    debts.push({
      id: "debt-taxi-office",
      recordId: taxi.id,
      personId: "person-office",
      kind: "reimbursement",
      amountSatang: 150000,
      forgivenAt: null,
      photoPath: null,
      createdAt: taxi.createdAt,
    });
  }

  const extraRecords: RecordItem[] = [];
  const debtPayments: DemoDebtPayment[] = [];
  const lunch = records.find((record) => record.id === "rec-0-3");
  if (lunch !== undefined) {
    debts.push({
      id: "debt-lunch-ann",
      recordId: lunch.id,
      personId: "person-ann",
      kind: "lent",
      amountSatang: lunch.amountSatang,
      forgivenAt: null,
      photoPath: null,
      createdAt: lunch.createdAt,
    });
    const paidOn = Math.min(todayDay, Math.max(1, Number(lunch.localDate.slice(8, 10)) + 1));
    const payback: RecordItem = {
      id: "rec-demo-payback-lunch",
      kind: "income",
      amountSatang: lunch.amountSatang,
      currency: "THB",
      localDate: localDate(new Date(now.getFullYear(), now.getMonth(), paidOn)),
      localTime: "18:30",
      accountId: "kbank",
      categoryId: null,
      payeeRaw: "Ann",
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
      createdAt: stamp(paidOn, "18:30"),
      pocketId: null,
      toAccountId: null,
      toPocketId: null,
      countsAsIncome: false,
    };
    extraRecords.push(payback);
    debtPayments.push({
      id: "payment-lunch-ann",
      debtId: "debt-lunch-ann",
      recordId: payback.id,
      amountSatang: lunch.amountSatang,
      createdAt: payback.createdAt,
    });
  }
  return { people, debts, debtPayments, extraRecords };
}

/** The Demo's starting state: six periods of records, all dated today or earlier. */
export function buildInitialState(now: Date, language: "en" | "th", version: string): DemoState {
  const records: RecordItem[] = [];
  for (let monthsBack = 5; monthsBack >= 0; monthsBack -= 1) {
    records.push(...rowsForMonth(now, monthsBack));
  }
  const seeded = seedDebts(records, now);
  records.push(...seeded.extraRecords);
  // An old slip whose stored payee is the cut-off name an earlier parser saved, so the Demo
  // always has a re-read to offer. The OCR text is synthetic and the re-read result is fixed.
  const rereadDate = localDate(new Date(now.getFullYear(), now.getMonth(), Math.min(16, now.getDate())));
  records.push({
    id: "rec-demo-slip-reread",
    kind: "spending",
    amountSatang: 34900,
    currency: "THB",
    localDate: rereadDate,
    localTime: "12:47",
    accountId: "kbank",
    categoryId: "cat_shopping",
    payeeRaw: "COMPANY LIMITED HEAD",
    note: null,
    source: "slip_auto",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: "slip-demo-reread",
    slipQrRaw: null,
    slipOcrText:
      "PAYMENT COMPLETED\nmake\n16 Nov 2026 12:47\nSOMCHAI K\nxxx-x-x1234-x\nCP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD\nxxx-x-xxxxxx5678-x\nAmount\n349.00 Baht\nFee\n0.00 Baht\nTransaction ID: 0123456abcdeFGHij\nScan to verify",
    slipImagePath: null,
    createdAt: new Date(
      Math.min(new Date(`${rereadDate}T12:47:00`).getTime(), now.getTime() - 1),
    ).toISOString(),
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
  });
  // One buy a few days back, so the Demo shows the buy rule: K PLUS cash became Bitkub BTC.
  const buyDate = localDate(
    new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 3)),
  );
  records.push({
    id: "rec-demo-buy-btc",
    kind: "transfer",
    amountSatang: 3_000_000,
    currency: "THB",
    localDate: buyDate,
    localTime: "10:30",
    accountId: "kbank",
    categoryId: null,
    payeeRaw: null,
    note: "Bought BTC",
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: new Date(
      Math.min(new Date(`${buyDate}T10:30:00`).getTime(), now.getTime() - 1),
    ).toISOString(),
    pocketId: null,
    toAccountId: "bitkub",
    toPocketId: null,
    toHoldingId: "holding-demo-btc",
    units: "0.01",
    countsAsIncome: true,
  });
  // Newest first, as the backend returns them.
  records.sort((a, b) =>
    a.localDate === b.localDate
      ? (b.localTime ?? "").localeCompare(a.localTime ?? "")
      : b.localDate.localeCompare(a.localDate),
  );
  const wallets = seedWallets(now);
  const investments = seedHoldings(now);

  return {
    version,
    settings: defaultSettings(language),
    accounts: defaultAccounts(),
    categories: defaultCategories(),
    tags: defaultTags(),
    records,
    people: seeded.people,
    debts: seeded.debts,
    debtPayments: seeded.debtPayments,
    pockets: wallets.pockets,
    balanceAnchors: wallets.balanceAnchors,
    // Three synthetic account numbers so the Demo's Wallet sheet shows its digits (ADR 0018).
    ownBankAccounts: [
      { accountId: "kbank", last4: "1111", pocketId: null },
      { accountId: "kbank", last4: "2222", pocketId: "pocket-kbank-savings" },
      { accountId: "kbank", last4: "3333", pocketId: "pocket-kbank-rent" },
    ],
    holdings: investments.holdings,
    holdingChecks: investments.holdingChecks,
    budgets: [
      { id: "budget_total", scopeType: "total", scopeId: null, periodType: "monthly", limitSatang: 3000000, alertThresholdPct: 80 },
      { id: "budget_food", scopeType: "category", scopeId: "cat_food", periodType: "monthly", limitSatang: 800000, alertThresholdPct: 80 },
      { id: "budget_trip", scopeType: "tag", scopeId: "tag_trip", periodType: "monthly", limitSatang: 500000, alertThresholdPct: 70 },
    ],
    payeeRules: [
      { id: "rule-1", pattern: "noodle house", categoryId: "cat_food", hitCount: 12, isBuiltin: false },
      { id: "rule-2", pattern: "skytrain", categoryId: "cat_transport", hitCount: 31, isBuiltin: false },
      { id: "rule-3", pattern: "fresh mart", categoryId: "cat_necessities", hitCount: 7, isBuiltin: false },
    ],
    recurringRules: [
      {
        id: "rule_rent",
        kind: "spending",
        amountSatang: 1200000,
        categoryId: "cat_home",
        accountId: "kbank",
        note: "Monthly rent",
        frequency: "monthly",
        dayOfMonth: 1,
        nextDue: nextMonthFirst(now),
        pocketId: null,
        toAccountId: null,
        toPocketId: null,
        countsAsIncome: true,
      },
      {
        id: "rule_stream",
        kind: "spending",
        amountSatang: 41900,
        categoryId: "cat_entertainment",
        accountId: "scb",
        note: "Movie Stream",
        frequency: "monthly",
        dayOfMonth: Math.min(28, Math.max(1, now.getDate())),
        nextDue: nextMonthFirst(now),
        pocketId: null,
        toAccountId: null,
        toPocketId: null,
        countsAsIncome: true,
      },
    ],
    knownMediaIds: [],
    scannedMonths: [],
    importedSlips: [],
    scanSlips: scanSlips(now),
    slipRereads: [
      {
        recordId: "rec-demo-slip-reread",
        payeeRaw: "CP AXTRA PUBLIC COMPANY LIMITED HEAD",
        note: null,
      },
    ],
    intakeReceipts: [],
    adjustsSince: {},
    nextId: 1,
  };
}
