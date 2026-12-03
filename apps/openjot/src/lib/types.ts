// Shared domain types for the OpenJot frontend.
// These mirror the Rust Tauri IPC JSON models, which are serialized in
// camelCase via `#[serde(rename_all = "camelCase")]`.

export type RecordKind = "spending" | "income" | "transfer";

export type RecordSource =
  | "manual"
  | "slip_auto"
  | "slip_share"
  | "pdf_statement"
  | "recurring";

export type ParseStatus = "ok" | "needs_review" | "failed";

export type PeriodView = "monthly" | "biweekly" | "weekly";

export type AssetClass = "fund" | "stock" | "crypto" | "gold";

export interface Account {
  id: string;
  nameEn: string;
  nameTh: string;
  kind: "bank" | "wallet" | "card" | "cash" | "invest";
  bankCode: string | null;
  color: string;
  usesSharedAlbum: boolean;
  enabled: boolean;
}

/** One slot's balance: known (`balanceSatang` set) or never checked (`null`). */
export interface SlotBalance {
  balanceSatang: number | null;
  /** The `setAt` of the slot's latest balance check. */
  checkedAt: string | null;
}

export interface PocketItem {
  id: string;
  accountId: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  /** A category icon key, or `null` to follow the wallet's default. */
  icon: string | null;
  /** `#RRGGBB`, or `null` to follow the wallet account's colour. */
  color: string | null;
  balanceSatang: number | null;
  checkedAt: string | null;
}

/** One asset in one Wallet, valued from its newest price (ADR 0013). */
export interface HoldingItem {
  id: string;
  accountId: string;
  assetClass: AssetClass;
  market: string | null;
  name: string;
  /** The name upper-cased, inner whitespace collapsed to one space. */
  symbol: string;
  /** Canonical decimal text, e.g. `"0.0425"`. */
  units: string;
  valueSatang: number | null;
  /** The instant of the check or platform price that produced the value. */
  valueAsOf: string | null;
  priceSource: "check" | "feed" | null;
  costSatang: number | null;
  gainSatang: number | null;
  /** The holding's latest check, or its creation stamp when it has none. */
  checkedAt: string;
}

export interface WalletItem {
  account: Account;
  /** The sum of the wallet's known slots and known holding values, or `null` when none is known. */
  balanceSatang: number | null;
  /** True when every counted slot and every holding is known. */
  isComplete: boolean;
  main: SlotBalance;
  /** True when the main slot counts: an investment app's cash counts only once it is in use. */
  mainInUse: boolean;
  pockets: PocketItem[];
  holdings: HoldingItem[];
}

export interface WalletsPayload {
  totalAssetsSatang: number;
  /** The known holding values of the listed wallets. */
  investedSatang: number;
  unsetCount: number;
  wallets: WalletItem[];
  availableAccounts: Account[];
}

export interface AddHoldingInput {
  accountId: string;
  assetClass: AssetClass;
  market: string | null;
  name: string;
  units: string;
  valueSatang: number | null;
  costSatang: number | null;
}

export interface UpdateHoldingInput {
  holdingId: string;
  name: string;
  units: string;
  valueSatang: number | null;
  costSatang: number | null;
}

export interface BalanceResolution {
  kind: "spending" | "income" | "transfer";
  categoryId: string | null;
  countsAsIncome: boolean;
  counterpartAccountId: string | null;
  counterpartPocketId: string | null;
  note: string | null;
}

export interface ReconcileBalanceInput {
  accountId: string;
  pocketId: string | null;
  actualSatang: number;
  localDate: string;
  resolution: BalanceResolution | null;
}

/** The selections ReconcileSheet starts from, learned from the last 90 days of records. */
export interface ReconcileGuess {
  spendingCategoryId: string | null;
  incomeCategoryId: string | null;
  counterpartAccountId: string | null;
  counterpartPocketId: string | null;
}

export interface Category {
  id: string;
  nameEn: string;
  nameTh: string;
  kind: "spending" | "income";
  icon: string;
  color: string;
  isSystem: boolean;
  sortOrder: number;
  archived: boolean;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  disabled: boolean;
  sortOrder: number;
}

export interface RecordItem {
  id: string;
  kind: RecordKind;
  amountSatang: number;
  currency: string;
  localDate: string;
  localTime: string | null;
  accountId: string | null;
  categoryId: string | null;
  payeeRaw: string | null;
  note: string | null;
  source: RecordSource;
  parseStatus: ParseStatus;
  isReviewed: boolean;
  /** True when a person chose this category; a rule or statement match leaves it false. */
  categoryConfirmed?: boolean;
  recurringRuleId: string | null;
  tagIds: string[];
  slipRef: string | null;
  slipQrRaw: string | null;
  slipOcrText: string | null;
  slipImagePath?: string | null;
  createdAt: string;
  pocketId: string | null;
  toAccountId: string | null;
  toPocketId: string | null;
  /** False for income that only moves money into a wallet (a friend paying back). */
  countsAsIncome: boolean;
}

export interface PayeeRule {
  id: string;
  pattern: string;
  categoryId: string;
  hitCount: number;
  isBuiltin: boolean;
}

/** A category guessed from the person's own confirmed history. */
export interface CategorySuggestion {
  recordId: string;
  categoryId: string;
  confidence: number;
  /** Filled dots on Home: 3 is a near-certain guess, 1 a weak one. */
  dots: 1 | 2 | 3;
  /** Which tier produced it: a certain rule, a known brand, or a weak pattern hint. */
  basis: "rule" | "brand" | "pattern";
}

export interface DayGroup {
  localDate: string;
  dayOfWeek: string;
  dayNumber: number;
  spendingSatang: number;
  incomeSatang: number;
  transferCount: number;
  records: RecordItem[];
}

export interface FutureRecordItem {
  ruleId: string;
  kind: RecordKind;
  amountSatang: number;
  dueDate: string;
  categoryId: string | null;
  note: string | null;
  frequency: string;
  dayOfMonth: number | null;
}

export interface PeriodRange {
  startDate: string;
  endDate: string;
  label: string;
}

export interface HomePayload {
  period: PeriodRange;
  totalSpendingSatang: number;
  totalIncomeSatang: number;
  totalTransferSatang: number;
  remainingSatang: number;
  dayGroups: DayGroup[];
  futureRecords: FutureRecordItem[];
  futureTotalSatang: number;
  needsReviewCount: number;
  todayJottedCount: number;
  syncStreakDays: number;
  categorizeStreakDays: number;
  bestStreakDays: number;
}

export interface CategoryBreakdown {
  categoryId: string | null;
  nameEn: string;
  nameTh: string;
  icon: string;
  color: string;
  amountSatang: number;
  count: number;
  percentage: number;
}

export interface TagBreakdown {
  tagId: string;
  name: string;
  color: string;
  amountSatang: number;
  count: number;
  percentage: number;
}

export interface SummaryPayload {
  period: PeriodRange;
  incomeSatang: number;
  spendingSatang: number;
  transferSatang: number;
  remainingSatang: number;
  byCategory: CategoryBreakdown[];
  byTag: TagBreakdown[];
}

export interface TrendBar {
  label: string;
  startDate: string;
  endDate: string;
  amountSatang: number;
  isCurrent: boolean;
}

export interface ComparePayload {
  bars: TrendBar[];
  averageSatang: number;
  currentSatang: number;
  deltaVsAverageSatang: number;
}

export interface BudgetItem {
  id: string;
  scopeType: "total" | "category" | "tag";
  scopeId: string | null;
  scopeLabel: string;
  scopeIcon: string | null;
  scopeColor: string;
  periodType: "monthly" | "weekly";
  limitSatang: number;
  spentSatang: number;
  remainingSatang: number;
  spentPct: number;
  todayPacePct: number;
  avgDailySpentSatang: number;
  avgDailyRemainingSatang: number;
  daysRemaining: number;
  alertThresholdPct: number;
}

export interface AppSettings {
  language: "en" | "th";
  monthStartDay: number;
  weekStartDay: number;
  defaultView: PeriodView;
  allowSharedAlbum: boolean;
  ownerNames: string[];
  aksonOcrApiKey: string;
  aksonOcrModel: string;
  englishOcrEngine: "mlkit_latin" | "akson_only";
  /** Opt-in fingerprint / phone-PIN lock (#79). Saved on its own, see changeAppLock. */
  appLockEnabled: boolean;
  /** Opt-in daily reminder (#80). */
  reminderEnabled: boolean;
  /** Local time of day, "HH:MM". */
  reminderTime: string;
}

export interface RecordInput {
  id?: string;
  kind: RecordKind;
  amountSatang: number;
  localDate: string;
  localTime?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  payeeRaw?: string | null;
  note?: string | null;
  tagIds: string[];
  recurringFrequency?: string | null;
  pocketId?: string | null;
  toAccountId?: string | null;
  toPocketId?: string | null;
  countsAsIncome?: boolean;
}

export interface SlipScanCandidate {
  mediaStoreId: string;
  contentSha256: string;
  albumName: string;
  qrRaw: string | null;
  ocrText: string;
  imagePath?: string | null;
  imageBase64?: string | null;
  mimeType?: string | null;
  dateAddedSec: number;
}

export interface SlipScanReport {
  scanned: number;
  imported: number;
  duplicates: number;
  skippedNonSlip: number;
  needsReview: number;
  aksonCalls: number;
}

/** One change the slip re-read would make, as Home's review sheet lists it. */
export interface SlipRereadItem {
  recordId: string;
  localDate: string;
  amountSatang: number;
  oldPayee: string | null;
  newPayee: string | null;
  newNote: string | null;
}
