import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { isLocalWrite, LOCAL_WRITE_EVENT } from "./syncWrites.ts";
import type {
  Account,
  AddHoldingInput,
  AppSettings,
  BudgetItem,
  BuyHoldingInput,
  Category,
  CategorySuggestion,
  ComparePayload,
  DebtItem,
  DonationCandidates,
  DonationMeta,
  FeedInstrument,
  HomePayload,
  LocalReceipt,
  PayBackInput,
  PersonInput,
  PersonItem,
  PocketItem,
  PriceRefreshReport,
  ReconcileBalanceInput,
  ReconcileGuess,
  ReceiptStatuses,
  RecordInput,
  RecordItem,
  SentDonation,
  SlipFeedbackPrompt,
  SlipRereadItem,
  SlipScanCandidate,
  SlipScanReport,
  SummaryPayload,
  Tag,
  UpdateHoldingInput,
  WalletsPayload,
} from "./types";

declare global {
  interface Window {
    __moojotHandleBack?: () => string;
    MooJotAndroid?: {
      isAndroidNative(): boolean;
      setStatusBarLight?(light: boolean): void;
      hasGalleryPermission(): boolean;
      requestGalleryPermission(): void;
      scanBankSlips(
        keywordsJson: string,
        includeShared: boolean,
        sinceSec: number,
        skipIdsJson: string
      ): void;
      /** Answers with moojot:scan-candidates, or moojot:pick-ended when cancelled. */
      pickSlipPhoto(includeBase64: boolean): void;
      /**
       * Android's contact picker (ADR 0013, ADR 0015). Answers with moojot:contact-picked
       * ({ name, lookupKey, phone, photoPath }) or moojot:contact-pick-ended when cancelled.
       */
      pickContact?(): void;
      /**
       * Picks one image for a person or a debt (ADR 0015). Answers with moojot:photo-picked
       * ({ purpose, path }) or moojot:photo-pick-ended when cancelled.
       */
      pickPhoto?(purpose: "person" | "debt"): void;
      /** One stored photo as a JPEG data URL, or "" when the path is not one of ours. */
      readPhotoDataUrl?(path: string): string;
      /** Deletes photo files not in this JSON array that are more than a day old. */
      prunePhotos?(keepJson: string): void;
      backfillExistingSlips(itemsJson: string): void;
      readSlipImageDataUrl(relativePath: string): string | null;
      shareTextFile(filename: string, mimeType: string, content: string): boolean;
      /** The clipboard's first text, or "" when there is none (#1341, read only while an amount pad is open). */
      readClipboardText?(): string;
      pickStatementPdf(): void;
      /** Android 13+: leave the app's screen out of the Recents thumbnail (app lock, #79). */
      setRecentsHidden?(hidden: boolean): void;
      // Daily reminder (#80), see DailyReminder.kt
      hasNotificationPermission?(): boolean;
      /** Answers with the moojot:notification-permission event: { granted }. */
      requestNotificationPermission?(): void;
      configureReminder?(enabled: boolean, hour: number, minute: number, title: string, body: string): void;
      /** Something was recorded on this local date (YYYY-MM-DD): no reminder that day. */
      markJotted?(localDate: string): void;
      // Home-screen widget (#81), see MooWidget.kt
      /** Stores the widget snapshot ($lib/widget) and redraws the widgets. */
      updateWidget?(snapshotJson: string): void;
      /** The widget button that opened the app, once: "add", "scan" or "". */
      takeWidgetAction?(): string;
      /** Asks the launcher to pin the widget. False when pinning is not supported. */
      requestPinWidget?(): boolean;
      /** How many of this app's widgets are on the home screen. */
      widgetCount?(): number;
      // The mascot setting and the launcher icon it switches, see MascotIcon.kt
      /** Stores "robot" or "moo" and redraws the widget; the launcher icon follows on leaving. */
      setMascot?(mascot: string): void;
      // The Android 12+ system splash, see res/values-v31/themes.xml
      /** "pink-white" or anything else: the next cold start's splash uses that hero colour. */
      setLaunchTheme?(theme: string): void;
      // The optional Trajectonomics account, see PlatformAuth.kt
      /** Opens the platform's sign-in page in a Custom Tab. */
      platformSignIn?(): void;
      /** Revokes best effort, then clears the token and profile; also cancels a sign-in. */
      platformSignOut?(): void;
      /** JSON: { status, name?, picture?, signIns?, error? }. State lives natively, so a cold start is right. */
      platformState?(): string;
      /** Opens `https://platform.trajectonomics.com{path}`; only a path from `/` is allowed. */
      platformOpen?(path: string): void;
      // Google Play in-app update (flexible flow), see PlayUpdates.kt
      /** `{ state, versionCode?, progress? }` as JSON; "none" outside Play. */
      updateState?(): string;
      /** Opens Play's consent dialog. Answers with the moojot:update-state event. */
      startUpdate?(): void;
      /** Installs a downloaded update. Only the Restart card calls this. */
      completeUpdate?(): void;
      // Sync's keys in the Android Keystore. None of them throws into JavaScript.
      /** Seals the keystore blob and the recovery key ("" for none). True when both are kept. */
      syncSaveKeys?(blob: string, recoveryKey: string): boolean;
      /** One JSON object: `{state}` with `none`, `unreadable` or `error`, or `ok` with `blob` and an optional `recoveryKey`. */
      syncLoadKeys?(): string;
      /** Removes the recovery key only. True when it is gone. */
      syncForgetRecoveryKey?(): boolean;
      /** Removes both values and the alias. True when they are gone. */
      syncClearKeys?(): boolean;
    };
  }
}

export interface ImportStatementReport {
  issuer: string | null;
  imported: number;
  duplicates: number;
  /** Lines a record already in OpenJot absorbed: the card or bank already has them (ADR 0020 section 6). */
  matched: number;
  skipped: number;
  needsPassword: boolean;
  wrongPassword: boolean;
  message: string | null;
}

/** Sync's state on this phone, as `sync_status` gives it: fixed codes and counts, never a record or a secret. */
export type SyncStatus = {
  state: "off" | "locked" | "idle" | "syncing" | "held" | "problem" | "deleted" | "needs-setup";
  /** The ledger space's id, or null when this phone has none saved. A deletion notice is remembered by this id. */
  ledgerSpace: string | null;
  /** The fixed code of the problem, with `problem`; null otherwise. */
  problem: string | null;
  /** Why setup is needed, with `needs-setup` (`restored-copy`). */
  reason: string | null;
  /** One entry per author. `count` is every held change; `deleted` is how many of them delete their record. */
  held: { author: string; count: number; deleted: number }[];
  waiting: number;
  quarantined: number;
  /** Rows flagged for review that could not sync. */
  reviewFlags: number;
  lastRunAt: number | null;
  relayHost: string | null;
  /** A fixed notice, such as `copy-failed`. */
  notice: string | null;
  /** Fixed codes of the last run's warnings, such as `too-large`. A warning does not stop a run. */
  warnings: string[];
  /** Records this call wrote into the database; 0 from `sync_status`. */
  applied: number;
};

/** How strong a Sync password is: `length` counts code points; `ok` is 12 to 1024 characters with a score of 4. */
export type SyncPasswordCheck = { length: number; score: number; ok: boolean };

/** What turning Sync on gives: the recovery key, shown once, and the keystore blob the app seals. */
export type SyncTurnOnReply = { recoveryKey: string; keystoreBlob: string };

/** What adding a phone gives: the keystore blob the app seals. */
export type SyncKeystoreReply = { keystoreBlob: string };

/** A space's kind, as its `sync.space` record names it. */
export type SyncSpaceKind = "household" | "summary";

/** This account's role in a space (`Role::as_str`, ADR 0004). */
export type SyncRole = "owner" | "admin" | "writer" | "reader" | "emergency";

/** A role an invite or a role change may grant: never `owner`, and not `emergency` yet. */
export type SyncGrantRole = "admin" | "writer" | "reader";

/** The history an invite brings in: every epoch so far, or only what is written from now on. */
export type SyncHistory = "all" | "from-now";

/**
 * One space in the spaces list (`sync_spaces`). The personal space has no `sync.space` record, so its `kind` and
 * `name` are null, as they are for a space whose record is not readable yet. `waiting` holds a join not yet accepted.
 */
export interface SyncSpace {
  spaceId: string;
  kind: SyncSpaceKind | null;
  name: string | null;
  role: SyncRole | null;
  members: number;
  ledger: boolean;
  waiting: unknown;
}

export interface SyncCreateReply {
  spaceId: string;
  kind: SyncSpaceKind;
  name: string;
}

/** The link carries the invite's secret: it is shown once and never logged. */
export interface SyncInviteReply {
  link: string;
  inviteId: string;
  role: SyncGrantRole;
  history: SyncHistory;
  expiresAt: number;
}

export interface SyncJoinReply {
  spaceId: string;
  status: "pending";
  safetyCode: string;
}

/** One checked join request. Only a `ready` request carries the requester's name, account and code. */
export interface SyncRequestView {
  inviteId: string;
  spaceId: string;
  status: "ready" | "unknown" | "expired" | "cleared";
  accountId?: string;
  name?: string;
  safetyCode?: string;
  role?: SyncRole;
  history?: SyncHistory;
}

export interface SyncAdmitReply {
  spaceId: string;
  inviteId: string;
  accountId: string;
}

export interface SyncDeclineReply {
  inviteId: string;
  spaceId: string;
  deleted: boolean;
}

export interface SyncAcceptReply {
  spaceId: string;
  kind: SyncSpaceKind;
  role: SyncRole;
  ledger: boolean;
}

/** One member of a space (`sync_members`). `you` marks this account's own row. */
export interface SyncMember {
  accountId: string;
  role: SyncRole;
  name: string | null;
  safetyCode: string;
  you: boolean;
}

/** What one entry's re-sign did: how many it re-signed, skipped as pending, and found unreadable. */
export interface SyncResign {
  entry: number;
  resigned: number;
  skipped: number;
  unreadable: number;
}

export interface SyncRemoveReply {
  spaceId: string;
  accountId: string;
  name: string | null;
  n: number;
  epoch: number;
  resign: SyncResign | null;
}

/** One record a dry-run remove would re-sign. */
export interface SyncDryRecord {
  type: string;
  id: string;
  deleted: boolean;
}

/** What a dry-run remove answers: nothing is posted, and the records it would re-sign are listed. */
export interface SyncRemoveDryReply {
  spaceId: string;
  accountId: string;
  dryRun: true;
  records: SyncDryRecord[];
  skipped: number;
  unreadable: number;
}

export type SyncRemoveOutcome = SyncRemoveReply | SyncRemoveDryReply;

export interface SyncLeaveReply {
  spaceId: string;
  kind: SyncSpaceKind;
  n: number;
  ledgerMoved: boolean;
}

export interface SyncSetRoleReply {
  spaceId: string;
  accountId: string;
  from: SyncRole;
  to: SyncRole;
  n: number;
  newEpoch: boolean;
  resign: SyncResign | null;
}

export interface SyncSummariesReply {
  spaceId: string;
  summaries: string[];
  deleted: number;
}

/** The net worth a shared plan summary gives as of a day. The amounts are text, as the relay's record holds them. */
export interface SyncSharedPlan {
  asOf: string;
  currency: string;
  netWorth: string;
  stopWork: string | null;
  safetyNetMonths: string | null;
}

export interface SyncSharedCategory {
  name: string;
  amount: string;
}

/** One shared month: its totals in its currency, and its categories largest first. */
export interface SyncSharedMonth {
  month: string;
  currency: string;
  income: string;
  spending: string;
  categories: SyncSharedCategory[];
}

/** One summary space this account reads (`sync_shared`). Its months are newest first. */
export interface SyncSharedSpace {
  spaceId: string;
  name: string;
  owner: { accountId: string; name: string | null };
  role: SyncRole;
  plan: SyncSharedPlan | null;
  months: SyncSharedMonth[];
  invalid: number;
}

/**
 * Tauri's invoke, with one addition: after a command that changes records or settings succeeds,
 * the window gets `openjot:local-write` (syncWrites.ts), so Sync can run a few seconds later.
 */
async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const result = await tauriInvoke<T>(command, args);
  if (
    isLocalWrite(command) &&
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function"
  ) {
    window.dispatchEvent(new Event(LOCAL_WRITE_EVENT));
  }
  return result;
}

export const api = {
  getHomeData: (periodOffset: number, accountIds?: string[]) =>
    invoke<HomePayload>("get_home_data", {
      periodOffset,
      accountIds: accountIds && accountIds.length > 0 ? accountIds : null,
    }),

  getSummaryData: (
    periodOffset: number,
    kind: string,
    accountIds?: string[],
    includeNonBudget = false,
  ) =>
    invoke<SummaryPayload>("get_summary_data", {
      periodOffset,
      kind,
      accountIds: accountIds && accountIds.length > 0 ? accountIds : null,
      includeNonBudget,
    }),

  getCompareData: (
    periodOffset: number,
    kind: string,
    months = 6,
    accountIds?: string[],
    includeNonBudget = false,
  ) =>
    invoke<ComparePayload>("get_compare_data", {
      periodOffset,
      kind,
      months,
      accountIds: accountIds && accountIds.length > 0 ? accountIds : null,
      includeNonBudget,
    }),

  getBudgets: (periodOffset: number, accountIds?: string[]) =>
    invoke<BudgetItem[]>("get_budgets", {
      periodOffset,
      accountIds: accountIds && accountIds.length > 0 ? accountIds : null,
    }),

  upsertBudget: (input: {
    id?: string;
    scopeType: string;
    scopeId: string | null;
    periodType: string;
    limitSatang: number;
    alertThresholdPct: number;
  }) => invoke<string>("upsert_budget", { input }),

  deleteBudget: (id: string) => invoke<void>("delete_budget", { id }),

  saveRecord: (input: RecordInput) => invoke<RecordItem>("save_record", { input }),

  setRecordCategory: (recordId: string, categoryId: string) =>
    invoke<void>("set_record_category", { recordId, categoryId }),

  deleteRecord: (id: string) => invoke<void>("delete_record", { id }),

  deleteRecurringRule: (ruleId: string) =>
    invoke<void>("delete_recurring_rule", { ruleId }),

  postDueRecurringRecords: () => invoke<number>("post_due_recurring_records"),

  searchRecords: (query: string) => invoke<RecordItem[]>("search_records", { query }),

  /** One record by id, from any period, or null when it is gone. */
  getRecord: (id: string) => invoke<RecordItem | null>("get_record", { id }),

  /** The newest salary record, to prefill a new Salary form, or null when there is none. */
  getLastSalary: () => invoke<RecordItem | null>("get_last_salary"),

  getAccounts: () => invoke<Account[]>("get_accounts"),

  toggleAccountEnabled: (id: string, enabled: boolean) =>
    invoke<void>("toggle_account_enabled", { id, enabled }),

  getWallets: () => invoke<WalletsPayload>("get_wallets"),

  createPocket: (accountId: string, name: string, icon: string | null, color: string | null) =>
    invoke<PocketItem>("create_pocket", { accountId, name, icon, color }),

  renamePocket: (id: string, name: string) =>
    invoke<PocketItem>("rename_pocket", { id, name }),

  updatePocket: (id: string, name: string, icon: string | null, color: string | null) =>
    invoke<PocketItem>("update_pocket", { id, name, icon, color }),

  archivePocket: (id: string) => invoke<void>("archive_pocket", { id }),

  removeWallet: (accountId: string) =>
    invoke<void>("remove_wallet", { accountId }),

  removePocket: (id: string, moveToMain: boolean) =>
    invoke<void>("remove_pocket", { id, moveToMain }),

  reconcileGuess: (accountId: string, pocketId: string | null) =>
    invoke<ReconcileGuess>("reconcile_guess", { accountId, pocketId }),

  reconcileBalance: (input: ReconcileBalanceInput) =>
    invoke<WalletsPayload>("reconcile_balance", { input }),

  addHolding: (input: AddHoldingInput) =>
    invoke<WalletsPayload>("add_holding", { input }),

  buyHolding: (input: BuyHoldingInput) =>
    invoke<WalletsPayload>("buy_holding", { input }),

  updateHolding: (input: UpdateHoldingInput) =>
    invoke<WalletsPayload>("update_holding", { input }),

  removeHolding: (holdingId: string) =>
    invoke<WalletsPayload>("remove_holding", { holdingId }),

  refreshPrices: () => invoke<PriceRefreshReport>("refresh_prices"),

  priceFeedInstruments: () => invoke<FeedInstrument[]>("price_feed_instruments"),

  getCategories: () => invoke<Category[]>("get_categories"),

  createCategory: (input: {
    nameEn: string;
    nameTh: string;
    kind: "spending" | "income";
    icon: string;
    color: string;
  }) => invoke<Category>("create_category", { input }),

  deleteCategory: (id: string) => invoke<void>("delete_category", { id }),

  getTags: () => invoke<Tag[]>("get_tags"),

  createTag: (name: string, color?: string) =>
    invoke<Tag>("create_tag", { name, color: color ?? null }),

  toggleTagDisabled: (id: string, disabled: boolean) =>
    invoke<void>("toggle_tag_disabled", { id, disabled }),

  getSettings: () => invoke<AppSettings>("get_settings"),

  updateSettings: (settings: AppSettings) =>
    invoke<void>("update_settings", { settings }),

  getAlbumScanKeywords: () => invoke<string[]>("get_album_scan_keywords"),

  listKnownSlipMediaIds: () => invoke<string[]>("list_known_slip_media_ids"),

  rememberScannedMedia: (ids: string[]) =>
    invoke<void>("remember_scanned_media", { ids }),

  listScannedMonths: () => invoke<string[]>("list_scanned_months"),

  rememberScannedMonths: (months: string[]) =>
    invoke<void>("remember_scanned_months", { months }),

  importSlipCandidates: (candidates: SlipScanCandidate[]) =>
    invoke<SlipScanReport>("import_slip_candidates", { candidates }),

  reparseAllSlips: () =>
    invoke<{ updated: number; removedNonSlips: number; transfersDetected: number }>(
      "reparse_all_slips"
    ),

  /** The changes an old slip's fresh re-read would make, newest first; writes nothing. */
  slipRereadPreview: () => invoke<SlipRereadItem[]>("slip_reread_preview"),

  /** Re-reads the ticked saved slips and returns how many records changed. */
  slipRereadApply: (recordIds: string[]) => invoke<number>("slip_reread_apply", { recordIds }),

  /** Whether Home asks about sharing the slips a person moved to another wallet. */
  slipFeedbackPrompt: () => invoke<SlipFeedbackPrompt>("slip_feedback_prompt"),

  /** Stores the person's answer to the slip-feedback card. Sending is a separate step. */
  slipFeedbackAnswer: (choice: "send" | "dismiss") =>
    invoke<void>("slip_feedback_answer", { choice }),

  /** Every corrected slip the person can share, newest first. */
  donationCandidates: (lang: "en" | "th", platform: string | null) =>
    invoke<DonationCandidates>("donation_candidates", { lang, platform }),

  /** The stored picture of one slip as base64, for the blurred preview. */
  donationImage: (recordId: string) => invoke<string>("donation_image", { recordId }),

  /** Sends one previewed slip and keeps its receipt. */
  sendDonation: (
    recordId: string,
    lang: "en" | "th",
    platform: string | null,
    shownMeta: DonationMeta,
    imageBase64: string | null
  ) => invoke<SentDonation>("send_donation", { recordId, lang, platform, shownMeta, imageBase64 }),

  /** Every saved receipt, newest first, without the secret. */
  intakeReceipts: () => invoke<LocalReceipt[]>("intake_receipts"),

  /** Held, gone or unknown for each saved receipt, and whether the check reached the service. */
  intakeReceiptsStatus: () => invoke<ReceiptStatuses>("intake_receipts_status"),

  /** Deletes one receipt at the service, then locally only when it is gone. */
  deleteIntakeReceipt: (id: string) => invoke<"deleted" | "gone">("delete_intake_receipt", { id }),

  getBackfillTargets: () =>
    invoke<{ mediaStoreId: string; contentSha256: string; needsThaiOcr: boolean }[]>(
      "get_backfill_targets"
    ),

  applySlipBackfill: (
    items: { contentSha256: string; imagePath: string | null; ocrText: string | null }[]
  ) => invoke<number>("apply_slip_backfill", { items }),

  listPayeeRules: () =>
    invoke<{ id: string; pattern: string; categoryId: string; hitCount: number; isBuiltin: boolean }[]>(
      "list_payee_rules"
    ),

  upsertPayeeRule: (pattern: string, categoryId: string) =>
    invoke<{ id: string; pattern: string; categoryId: string; hitCount: number; isBuiltin: boolean }>(
      "upsert_payee_rule",
      { pattern, categoryId }
    ),

  deletePayeeRule: (id: string) => invoke<void>("delete_payee_rule", { id }),

  autoCategorizeUncategorized: () =>
    invoke<number>("auto_categorize_uncategorized"),

  suggestCategories: (recordIds: string[]) =>
    invoke<CategorySuggestion[]>("suggest_categories", { recordIds }),

  exportRecordsCsv: () => invoke<string>("export_records_csv"),

  exportBackupJson: () => invoke<string>("export_backup_json"),

  listPeople: () => invoke<PersonItem[]>("list_people"),

  /** The Person to suggest for a spending record's owed-back row (ADR 0019). */
  suggestDebtPerson: (payee: string | null) =>
    invoke<string | null>("suggest_debt_person", { payee }),

  savePerson: (input: PersonInput) => invoke<PersonItem>("save_person", { input }),

  archivePerson: (id: string) => invoke<void>("archive_person", { id }),

  listDebts: (status: "open" | "all") => invoke<DebtItem[]>("list_debts", { status }),

  payBack: (input: PayBackInput) => invoke<RecordItem>("pay_back", { input }),

  setDebtForgiven: (debtId: string, forgiven: boolean) =>
    invoke<DebtItem>("set_debt_forgiven", { debtId, forgiven }),

  /** Every photo file still in use, for the Android side to prune the rest (ADR 0015). */
  photoPathsInUse: () => invoke<string[]>("photo_paths_in_use"),

  importStatementPdf: (pdfBase64: string, password?: string | null) =>
    invoke<ImportStatementReport>("import_statement_pdf", {
      input: {
        pdfBase64,
        password: password && password.length > 0 ? password : null,
      },
    }),

  /** Posts one feedback message to the intake Worker (#1195); the Rust side adds the app version. */
  sendFeedback: (input: {
    message: string;
    replyEmail: string | null;
    lang: "en" | "th";
    platform: string | null;
  }) => invoke<{ id: string; expiresOn: string }>("send_feedback", { input }),

  /** The Sync state the screens read. It never waits for a run (`docs/sync-adapter.md`, "Commands"). */
  syncStatus: () => invoke<SyncStatus>("sync_status"),

  /** Turns Sync on for an account that has no keys, with the relay's origin and a password of at least 12 characters. */
  syncTurnOn: (input: { relayUrl: string; token: string | null; password: string }) =>
    invoke<SyncTurnOnReply>("sync_turn_on", input),

  /** Adds this phone to an account that has Sync, with its password or its recovery key. */
  syncAddPhone: (input: {
    relayUrl: string;
    token: string | null;
    password: string | null;
    recoveryKey: string | null;
  }) => invoke<SyncKeystoreReply>("sync_add_phone", input),

  /** Opens the keys at start from the keystore blob the app kept; `null` when it kept none. */
  syncUnlock: (keystoreBlob: string | null) => invoke<SyncStatus>("sync_unlock", { keystoreBlob }),

  /** One sync run. With no keys open, it runs nothing and gives the status it has. */
  syncNow: () => invoke<SyncStatus>("sync_now"),

  /** The person approves or denies the held changes, then a run. */
  syncDecideHold: (approve: boolean) => invoke<SyncStatus>("sync_decide_hold", { approve }),

  /** Turns Sync off on this phone: the keys and the saved state go, and the records stay. */
  syncTurnOff: () => invoke<SyncStatus>("sync_turn_off"),

  /** Scores a Sync password in Rust. The password is passed through and never logged. */
  syncCheckPassword: (password: string) =>
    invoke<SyncPasswordCheck>("sync_check_password", { password }),

  /** Six words from the EFF list, drawn in Rust so the words never pass through JavaScript first. */
  syncGeneratePassphrase: () => invoke<string>("sync_generate_passphrase"),

  /** Creates a household or summary space, and this account's name in it (`sync_space_create`). */
  syncSpaceCreate: (input: {
    kind: SyncSpaceKind;
    name: string;
    myName: string;
    summaries: string[] | null;
  }) => invoke<SyncCreateReply>("sync_space_create", input),

  /** The spaces this phone knows, with the pending joins it has not accepted (`sync_spaces`). */
  syncSpaces: () => invoke<SyncSpace[]>("sync_spaces"),

  /** Invites someone to a space with a role and a history (`sync_invite`). The reply's link is secret. */
  syncInvite: (input: { spaceId: string; role: SyncGrantRole | null; history: SyncHistory | null }) =>
    invoke<SyncInviteReply>("sync_invite", input),

  /** Sends a join request for the invite a link names, and gives the code to share with the inviter (`sync_join_space`). */
  syncJoinSpace: (input: { link: string; myName: string }) =>
    invoke<SyncJoinReply>("sync_join_space", input),

  /** The join requests the open invites have, checked with the relay (`sync_requests`). */
  syncRequests: () => invoke<SyncRequestView[]>("sync_requests"),

  /** Admits a join request whose code the person typed in (`sync_admit`). */
  syncAdmit: (input: { inviteId: string; code: string }) => invoke<SyncAdmitReply>("sync_admit", input),

  /** Declines a join request, or cancels an invite (`sync_decline`). */
  syncDecline: (input: { inviteId: string }) => invoke<SyncDeclineReply>("sync_decline", input),

  /** Accepts a join once the inviter's code is typed in (`sync_accept`). */
  syncAccept: (input: { spaceId: string; code: string }) => invoke<SyncAcceptReply>("sync_accept", input),

  /** The members of a space (`sync_members`). */
  syncMembers: (input: { spaceId: string }) => invoke<SyncMember[]>("sync_members", input),

  /** Removes a member and re-signs their records. A dry run posts nothing and lists the records it would re-sign (`sync_remove`). */
  syncRemove: (input: { spaceId: string; accountId: string; dryRun: boolean }) =>
    invoke<SyncRemoveOutcome>("sync_remove", input),

  /** Leaves a space, detaching it from this phone (`sync_leave`). */
  syncLeave: (input: { spaceId: string }) => invoke<SyncLeaveReply>("sync_leave", input),

  /** Changes a member's role in a space (`sync_set_role`). */
  syncSetRole: (input: { spaceId: string; accountId: string; role: SyncGrantRole }) =>
    invoke<SyncSetRoleReply>("sync_set_role", input),

  /** Switches the summary types a summary space shares on and off (`sync_summaries`). */
  syncSummaries: (input: { spaceId: string; summaries: string[] }) =>
    invoke<SyncSummariesReply>("sync_summaries", input),

  /** The summary spaces shared with this account, read from the session with no relay call (`sync_shared`). */
  syncShared: () => invoke<SyncSharedSpace[]>("sync_shared"),
};

export function hasAndroidBridge(): boolean {
  return typeof window !== "undefined" && Boolean(window.MooJotAndroid?.isAndroidNative());
}

export function triggerAndroidDownloadOrShare(
  filename: string,
  mimeType: string,
  content: string
): boolean {
  if (typeof window !== "undefined" && window.MooJotAndroid) {
    return window.MooJotAndroid.shareTextFile(filename, mimeType, content);
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
