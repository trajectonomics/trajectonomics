// Shared domain types for the OpenJot frontend.
// These mirror the Rust Tauri IPC JSON models, which are serialized in
// camelCase via `#[serde(rename_all = "camelCase")]`.

export type RecordKind = "spending" | "income" | "transfer";

/**
 * The Add record sheet's tabs: the three record kinds plus Invest, which is a UI mode and
 * saves a `transfer` record into a holding (ADR 0017).
 */
export type RecordSheetKind = RecordKind | "invest";

/** A wallet and, when it has one, a pocket: where money comes from or goes to. `null` is Outside. */
export interface WalletSlot {
  accountId: string | null;
  pocketId: string | null;
}

/** A preset that opens the Add record sheet on one tab, from a Wallet or a holding. */
export interface RecordSheetPreset {
  kind: RecordSheetKind;
  /** Omitted: the default slot (the last wallet used, else Cash). `null` is Other or Outside. */
  accountId?: string | null;
  pocketId: string | null;
  /** The holding the Invest tab opens with (the holding's Record a buy button). */
  holdingId?: string | null;
  /** A duplicate: the sheet starts from this record's amount, category, payee, note and slots (#1340). */
  copyOf?: RecordItem;
  /** Pay the bill (ADR 0020 section 7): a transfer into the card, starting on the amount owed, selected. */
  payBill?: { cardId: string; amountSatang: number | null };
}

/** What the Salary form opens with, from the Income tab's Payslip button (ADR 0022). */
export interface SalaryPreset {
  /** The amount typed on the Income tab, as the gross pay. */
  grossSatang?: number;
  localDate?: string;
  /** Omitted: the default wallet (Cash). `null` is Other or Outside. */
  accountId?: string | null;
  pocketId?: string | null;
}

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
  /** The last four digits of the account numbers learned for this pocket (ADR 0018). */
  accountLast4s?: string[];
  balanceSatang: number | null;
  checkedAt: string | null;
}

/** One asset in one Wallet, valued from its newest price (ADR 0014). */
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
  /** The instant of the check, buy or platform price that produced the value. */
  valueAsOf: string | null;
  priceSource: "check" | "buy" | "feed" | null;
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
  /** The last four digits of the account numbers learned for the main slot (ADR 0018). */
  accountLast4s?: string[];
  pockets: PocketItem[];
  holdings: HoldingItem[];
}

export interface WalletsPayload {
  totalAssetsSatang: number;
  /** The known holding values of the listed wallets. */
  investedSatang: number;
  /** What the listed cards owe: their known balances with the sign flipped (ADR 0020 section 4). */
  owedSatang: number;
  unsetCount: number;
  wallets: WalletItem[];
  availableAccounts: Account[];
}

/** What one `refreshPrices` did, from the platform's price files (ADR 0014). */
export interface PriceRefreshReport {
  /** The asset classes it checked, so a `stored` rise reloads the Wallet. */
  checked: string[];
  /** How many newer price rows it stored. */
  stored: number;
}

/** One instrument from the stored price files, for the add-holding form's suggestions. */
export interface FeedInstrument {
  symbol: string;
  assetClass: string;
  market: string | null;
  nameEn: string | null;
  nameTh: string | null;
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

/** A holding described the way `add_holding` takes it, for a buy into something new. */
export interface NewHoldingInput {
  accountId: string;
  assetClass: AssetClass;
  market: string | null;
  name: string;
}

/** A holding chosen in the Invest tab's picker: an existing one, or a new one to write. */
export type HoldingPick = { holdingId: string } | { newHolding: NewHoldingInput };

/** A buy into an existing holding, or into a new one, in one command (ADR 0017). */
export interface BuyHoldingInput {
  holdingId?: string | null;
  newHolding?: NewHoldingInput | null;
  record: RecordInput;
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
  /** Debts the difference settles: owed to you when it is positive, borrowed when negative. */
  paybacks?: ReconcilePayback[];
  /** The computed balance the person was shown (ADR 0021). Omitted or null skips the check. */
  expectedSatang?: number | null;
  /** The transfer's counterpart was already confirmed in this session (ADR 0021). */
  counterpartAlreadyChecked?: boolean;
  /** The id the adjustment record takes; a record that already has it refuses the check. */
  adjustmentId?: string | null;
  /** Adjustments this session's steps wrote on the transfer's counterpart, shrunk by the transfer. */
  counterpartAdjustmentIds?: string[];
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

/**
 * A debt's kind: money a person owes back (`lent`), money a payer reimburses
 * (`reimbursement`), or money the person borrowed and owes back (`borrowed`, ADR 0015).
 */
export type DebtKind = "lent" | "reimbursement" | "borrowed";

/** Which way a debt is owed: to the person (`lent`, `reimbursement`) or by them (`borrowed`). */
export type DebtDirection = "owedToYou" | "youOwe";

/** A debt's derived state: `forgiven` first, then `paid`, else `open`. */
export type DebtStatus = "open" | "paid" | "forgiven";

/** One part of a record that someone owes back, or that the person owes back. */
export interface RecordDebt {
  id: string;
  personId: string;
  personName: string;
  kind: DebtKind;
  amountSatang: number;
  paidSatang: number;
  /** The unpaid remainder (amount − paid). A forgiven debt keeps it but is not owed: check `status`. */
  outstandingSatang: number;
  /** Its amount, or what was paid on it once forgiven (ADR 0013 rule 5). */
  nonBudgetSatang: number;
  status: DebtStatus;
  /** `photos/<id>.jpg`, or null. The Android side owns the file (ADR 0015). */
  photoPath: string | null;
}

/** An income record's link to the Person whose debts it paid. */
export interface RecordPayback {
  personId: string;
  personName: string;
  allocatedSatang: number;
}

/** One debt to write on a record. A listed `id` updates that debt; no id inserts one. */
export interface DebtInput {
  id?: string;
  personId: string;
  kind: DebtKind;
  amountSatang: number;
  /** A listed id takes this value; absent counts as null. */
  photoPath?: string | null;
}

/** Someone who owes money back, as the pickers list them. */
export interface PersonItem {
  id: string;
  name: string;
  contactKey: string | null;
  phone: string | null;
  note: string | null;
  photoPath: string | null;
  archived: boolean;
  /** What they still owe the person, over lent and reimbursement debts. */
  openSatang: number;
  openCount: number;
  /** What the person still owes them, over borrowed debts (ADR 0015). */
  youOweSatang: number;
  youOweCount: number;
  lastKind: DebtKind | null;
}

export interface PersonInput {
  id?: string;
  name: string;
  contactKey?: string | null;
  phone?: string | null;
  note?: string | null;
  photoPath?: string | null;
}

/** The record a debt belongs to, as the Debts screen lists it. */
export interface DebtRecordRef {
  id: string;
  localDate: string;
  amountSatang: number;
  payeeRaw: string | null;
  note: string | null;
  categoryId: string | null;
  accountId: string | null;
  pocketId: string | null;
}

/** One payment that paid a debt. */
export interface DebtPaymentRef {
  recordId: string;
  localDate: string;
  amountSatang: number;
}

/** One debt with its record and payments, as the Debts screen reads it. */
export interface DebtItem {
  id: string;
  kind: DebtKind;
  /** Derived from the kind, never stored (ADR 0015). */
  direction: DebtDirection;
  amountSatang: number;
  paidSatang: number;
  /** The unpaid remainder (amount − paid). A forgiven debt keeps it but is not owed: check `status`. */
  outstandingSatang: number;
  nonBudgetSatang: number;
  status: DebtStatus;
  forgivenAt: string | null;
  photoPath: string | null;
  createdAt: string;
  personId: string;
  personName: string;
  record: DebtRecordRef;
  payments: DebtPaymentRef[];
}

/** Writing a payback: pay these debts, or the Person's open ones oldest first. */
export interface PayBackInput {
  personId: string;
  debtIds?: string[] | null;
  amountSatang: number;
  accountId?: string | null;
  pocketId?: string | null;
  localDate: string;
  /** Which direction to pay when no `debtIds` are given (ADR 0015). */
  direction?: DebtDirection;
}

/** One debt a balance check settles, at most its outstanding amount. */
export interface ReconcilePayback {
  debtId: string;
  amountSatang: number;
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
  /** The last four visible digits of the sender's own account on the slip (ADR 0018). */
  senderAcctLast4?: string | null;
  /** The last four visible digits of the receiver's account on the slip (ADR 0018). */
  receiverAcctLast4?: string | null;
  /** The holding this buy is a transfer into (ADR 0017); `null` on every other record. */
  toHoldingId?: string | null;
  /** How many units a buy bought, canonical decimal text; `null` on every other record. */
  units?: string | null;
  /** False for income that only moves money into a wallet (a friend paying back). */
  countsAsIncome: boolean;
  /** Set by hand: a spending record wholly outside the budget (ADR 0019). */
  outOfBudget?: boolean;
  /** The parts of this spending record that people owe back (ADR 0013). */
  debts?: RecordDebt[];
  /** The sum of this record's debts' non-budget parts. */
  nonBudgetSatang?: number;
  /** Set on an income record that pays debts back. */
  payback?: RecordPayback | null;
  /** The deductions of a salary (ADR 0022), in order; absent or empty on every other record. */
  legs?: RecordLeg[];
}

/** A deduction from pay, as a payslip names it (ADR 0022). */
export type DeductionKind = "tax-withheld" | "social-security" | "provident-fund" | "other-deduction";

export interface RecordLeg {
  /** A deduction, or "category" for one part of a split (ADR 0022). */
  kind: DeductionKind | "category";
  categoryId?: string | null;
  label?: string | null;
  amountSatang: number;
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
  /** Open debts across every period and account: what Home's Debts card shows. */
  openDebtCount: number;
  openDebtSatang: number;
  /** What the person still owes, over borrowed debts (ADR 0015). */
  oweDebtCount: number;
  oweDebtSatang: number;
}

export interface CategoryBreakdown {
  categoryId: string | null;
  nameEn: string;
  nameTh: string;
  icon: string;
  color: string;
  amountSatang: number;
  /** The part of `amountSatang` that is outside the budget (ADR 0019). */
  nonBudgetSatang?: number;
  count: number;
  percentage: number;
  /** True only for the computed `nonbudget:*` entries. */
  nonBudget?: boolean;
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
  /** Downloads the platform's public price files (ADR 0014). On unless turned off. */
  priceFeedEnabled: boolean;
  /** Lets a person change a split record's parts (ADR 0022). Off by default. */
  editSplitTransactions: boolean;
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
  /** The holding a buy is a transfer into (ADR 0017); the backend owns its target Wallet. */
  toHoldingId?: string | null;
  /** How many units the buy bought, canonical decimal text above 0. */
  units?: string | null;
  countsAsIncome?: boolean;
  /** Mark a spending record wholly outside the budget (ADR 0019). Ignored on other kinds. */
  outOfBudget?: boolean;
  /** Replace this record's debts; absent keeps them. */
  debts?: DebtInput[];
  /** Link this income record to a Person's debts, or clear the link with `personId: null`. */
  payback?: { personId: string | null };
  /** Replace this record's deductions; absent keeps them, an empty list removes them (ADR 0022). */
  legs?: RecordLeg[];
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

/** Home's ask to share the slips a person moved to another wallet. */
export interface SlipFeedbackPrompt {
  show: boolean;
  count: number;
}

/** The exact masked payload the intake Worker accepts for one slip. */
export interface DonationMeta {
  app: "openjot";
  appVersion: string;
  platform: string | null;
  lang: "en" | "th";
  maskVersion: number;
  qrBankCode: string | null;
  albumName: string | null;
  guessedBank: string;
  chosenBank: string;
  maskedText: string;
}

/** One slip the donation sheet can preview and send. */
export interface DonationCandidate {
  recordId: string;
  meta: DonationMeta;
  hasImage: boolean;
}

export interface DonationCandidates {
  items: DonationCandidate[];
  skipped: number;
}

/** What a send answers with: the receipt without its secret. */
export interface SentDonation {
  id: string;
  expiresOn: string;
  withImage: boolean;
}

/** A saved receipt as the Shared list shows it, without the secret. */
export interface LocalReceipt {
  id: string;
  kind: "feedback" | "donation";
  recordId: string | null;
  withImage: boolean;
  sentOn: string;
  expiresOn: string;
}

export type ReceiptState = "held" | "gone" | "unknown";

export interface ReceiptStatuses {
  states: Record<string, ReceiptState>;
  offline: boolean;
}
