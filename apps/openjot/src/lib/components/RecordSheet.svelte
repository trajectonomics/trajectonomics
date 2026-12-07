<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import PhotoViewer from "./PhotoViewer.svelte";
  import SlipLightbox from "./SlipLightbox.svelte";
  import Numpad from "./Numpad.svelte";
  import WalletPicker from "./WalletPicker.svelte";
  import HoldingPicker from "./HoldingPicker.svelte";
  import { api } from "$lib/api";
  import { amountSatang, appendAmountKey, applyReconcileKey } from "$lib/amountInput";
  import { track } from "$lib/analytics";
  import { registerBackClaim } from "$lib/backClaims";
  import { canPickContact, pickContact } from "$lib/contacts";
  import { sanitizeDecimalInput } from "$lib/decimalInput";
  import { messageFor } from "$lib/debtErrors";
  import { equalShareSatang } from "$lib/debtSplit";
  import { evalCalcExpression, formatBaht, formatShortDate, todayYmd } from "$lib/format";
  import { parseUnitsInput } from "$lib/holdings";
  import { pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import { nowLocalTime } from "$lib/period";
  import { copiedFlags } from "$lib/recordCopy";
  import { newHoldingId } from "$lib/rememberedSlots";
  import { t, type I18nKey } from "$lib/i18n";
  import { canPickPhoto, pickPhoto, photoSrc } from "$lib/photos";
  import { belowZeroAfter } from "$lib/walletNotice";
  import {
    MAX_SPLIT_PARTS,
    isSplit,
    legsFromParts,
    restSatang,
    splitError as checkSplit,
    splitParts,
    type SplitError,
  } from "$lib/split";
  import type {
    Account,
    AssetClass,
    BuyHoldingInput,
    Category,
    DebtDirection,
    DebtInput,
    DebtKind,
    HoldingPick,
    PersonItem,
    RecordInput,
    RecordItem,
    RecordKind,
    RecordSheetKind,
    SalaryPreset,
    Tag,
    WalletSlot,
    WalletsPayload,
  } from "$lib/types";
  import type { TransferPair } from "$lib/rememberedSlots";

  let {
    lang,
    accounts,
    categories,
    tags,
    editing = null,
    copyOf = null,
    initialKind = null,
    initialAccountId = "cash",
    initialPocketId = null,
    initialHoldingId = null,
    initialTransfer = null,
    initialAmountSatang = null,
    payFromOf = () => null,
    startOwed = false,
    startOwe = false,
    showLightbox = $bindable(false),
    onSave,
    onDelete,
    onDuplicate,
    onOpenSalary,
    editSplitTransactions = false,
    onClose,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    tags: Tag[];
    editing: RecordItem | null;
    /** A new record that starts from another record's values (Duplicate, #1340). */
    copyOf?: RecordItem | null;
    initialKind?: RecordSheetKind | null;
    initialAccountId?: string | null;
    initialPocketId?: string | null;
    /** The holding the Invest tab opens with, from the holding's Record a buy button. */
    initialHoldingId?: string | null;
    /** The pair a new transfer starts on, while the person has picked no wallet (#1340). */
    initialTransfer?: TransferPair | null;
    /** The amount a new record starts with, selected so the first digit replaces it (Pay the bill). */
    initialAmountSatang?: number | null;
    /** The wallet a buy into this holding starts on, while the person has picked no wallet (#1340). */
    payFromOf?: (holdingId: string) => WalletSlot | null;
    /** Open with the owed-back section already on (Debts, ADR 0013). */
    startOwed?: boolean;
    /** Open with the "I need to pay this back" section already on (ADR 0015). */
    startOwe?: boolean;
    showLightbox?: boolean;
    /** `stayOpen` is Save and add another: the sheet keeps its place for the next record. */
    onSave: (input: RecordInput, buy?: BuyHoldingInput | null, stayOpen?: boolean) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    onDuplicate?: (record: RecordItem) => void;
    /** The Income tab's Payslip button: the salary form opens with this record's values (ADR 0022). */
    onOpenSalary?: (preset: SalaryPreset) => void;
    /** Settings → Advanced → Edit split transactions: a split's parts can be changed here (ADR 0022). */
    editSplitTransactions?: boolean;
    onClose: () => void;
  } = $props();

  const initial = untrack(() => editing);
  // What a field starts from: the record being edited, or the one being duplicated.
  const seed = untrack(() => initial ?? copyOf);
  // Invest is a tab, not a record kind: it saves a transfer into a holding (ADR 0017).
  const initialTab = untrack((): RecordSheetKind => {
    if (initial?.toHoldingId) return "invest";
    return initial?.kind ?? initialKind ?? "spending";
  });
  let tab = $state<RecordSheetKind>(initialTab);
  const kind = $derived<RecordKind>(tab === "invest" ? "transfer" : tab);
  const startAmount = untrack(() => (initial === null ? initialAmountSatang : null));
  let expr = $state<string>(
    seed ? (seed.amountSatang / 100).toString() : startAmount !== null ? (startAmount / 100).toString() : "0"
  );
  let localDate = $state<string>(initial?.localDate ?? todayYmd());
  // A new record is now unless the person picks a time; an edit keeps the time it was saved
  // with (an old record with none shows "--:--" and saves none unless one is picked).
  let localTime = $state<string>(initial ? (initial.localTime ?? "") : nowLocalTime());
  let categoryId = $state<string | null>(seed?.categoryId ?? null);
  let accountId = $state<string | null>(
    initial ? initial.accountId : untrack(() => initialAccountId)
  );
  let pocketId = $state<string | null>(
    initial ? initial.pocketId : (untrack(() => initialPocketId) ?? null)
  );
  let toAccountId = $state<string | null>(seed?.toAccountId ?? null);
  let toPocketId = $state<string | null>(seed?.toPocketId ?? null);
  const initialHolding = untrack(() => initial?.toHoldingId ?? initialHoldingId ?? null);
  let holdingChoice = $state<HoldingPick | null>(
    initialHolding === null ? null : { holdingId: initialHolding }
  );

  // A new transfer starts on the pair it was last saved with, and a buy on its holding's
  // pay-from wallet, until the person picks a wallet by hand (#1340).
  let walletPicked = $state<boolean>(false);
  /** The Spending or Income wallet, kept while the sheet is on Transfers or Invest (#1340). */
  let spendingSlot: WalletSlot | null = null;
  /** The Transfers or Invest wallets (From or Pay from, and the transfer To), kept while the sheet is on Spending or Income. */
  let transferSlot: { from: WalletSlot; to: WalletSlot } | null = null;
  /** The buy's Pay from, kept while the sheet is on another tab, so a trip to Transfers never swaps it for the transfer's From. */
  let buySlot: WalletSlot | null = null;
  const startPair = untrack(() => (initial === null ? initialTransfer : null));
  function applyStartPair(pair: TransferPair) {
    accountId = pair.from.accountId;
    pocketId = pair.from.pocketId;
    toAccountId = pair.to.accountId;
    toPocketId = pair.to.pocketId;
  }
  function applyPayFrom(holdingId: string) {
    const slot = payFromOf(holdingId);
    if (slot === null) return;
    accountId = slot.accountId;
    pocketId = slot.pocketId;
  }
  if (startPair !== null && untrack(() => initialKind) === "transfer") {
    // The slot the sheet was opened with stays the Spending wallet for a switch to Spending.
    spendingSlot = untrack(() => ({ accountId, pocketId }));
    applyStartPair(startPair);
  }
  if (initialHolding !== null && initial === null && untrack(() => copyOf) === null) {
    spendingSlot = untrack(() => ({ accountId, pocketId }));
    applyPayFrom(initialHolding);
  }
  let unitsText = $state<string>(seed?.units ?? "");
  const seedFlags = copiedFlags(seed);
  let countsAsIncome = $state<boolean>(seedFlags.countsAsIncome);
  /** Set by hand on a spending record: wholly outside the budget (ADR 0019). */
  let outOfBudget = $state<boolean>(seedFlags.outOfBudget);
  let payeeRaw = $state<string>(seed?.payeeRaw ?? "");
  let note = $state<string>(seed?.note ?? "");
  let selectedTags = $state<string[]>(seedFlags.tagIds);
  let recurringFreq = $state<string>("none");
  let showNumpad = $state<boolean>(!initial);
  // A copied amount starts selected: the first digit replaces it, as the balance check's does (#1340).
  let replacing = $state<boolean>((untrack(() => copyOf !== null) || startAmount !== null) && initial === null);
  let showCatPicker = $state<boolean>(false);
  let showSlipRaw = $state<boolean>(false);
  let saving = $state<boolean>(false);
  let wallets = $state<WalletsPayload | null>(null);

  $effect(() => {
    let cancelled = false;
    api
      .getWallets()
      .then((payload) => {
        if (!cancelled) wallets = payload;
      })
      .catch(() => {
        // The picker still lists the accounts it was given.
      });
    return () => {
      cancelled = true;
    };
  });

  // ---- Debts (ADR 0013), on a spending record: who pays part of it back ----

  interface DebtRow {
    key: string;
    /** The saved debt's id, or null for a row that will be inserted. */
    id: string | null;
    personId: string | null;
    kind: DebtKind;
    /** The amount as typed in baht, like the record's own amount. */
    expr: string;
    paidSatang: number;
    /** The saved debt's photo, sent back so saving the record does not clear it. */
    photoPath: string | null;
    kindTouched: boolean;
    /**
     * "All" took exactly the rest of the record. While it is the only such row it follows
     * the record's amount, so editing the amount moves the friend's share with it (#1292).
     */
    follow: boolean;
  }

  let rowKeySeq = 0;

  function bahtText(satang: number): string {
    const baht = satang / 100;
    return Number.isInteger(baht) ? String(baht) : baht.toFixed(2);
  }

  function makeDebtRow(partial: Partial<DebtRow> = {}): DebtRow {
    rowKeySeq += 1;
    return {
      key: `debt-row-${rowKeySeq}`,
      id: null,
      personId: null,
      kind: "lent",
      expr: "",
      paidSatang: 0,
      photoPath: null,
      kindTouched: false,
      follow: false,
      ...partial,
    };
  }

  const initialDebts = initial?.debts ?? [];
  const owedOnInitial = initialDebts.length > 0 || untrack(() => startOwed || startOwe);
  let people = $state<PersonItem[]>([]);
  let owedOn = $state<boolean>(owedOnInitial);
  let owedTouched = $state<boolean>(owedOnInitial);

  function initialDebtRows(): DebtRow[] {
    const rows = initialDebts.map((debt) =>
      makeDebtRow({
        id: debt.id,
        personId: debt.personId,
        kind: debt.kind,
        expr: bahtText(debt.amountSatang),
        paidSatang: debt.paidSatang,
        photoPath: debt.photoPath,
        kindTouched: true,
      }),
    );
    if (rows.length > 0 || !owedOnInitial) return rows;
    return [makeDebtRow()];
  }

  const startingRows = initialDebtRows();
  const startingOwedOn = owedOnInitial;
  // An edited record's debts keep the direction they were saved with. Moving the
  // record between Spending and Income cannot re-kind them: the engine refuses that
  // (debt_kind_mismatch), so the old card is sent as removed instead.
  const initialDirection: DebtDirection | null =
    initialDebts.length > 0 ? (initialDebts[0].kind === "borrowed" ? "youOwe" : "owedToYou") : null;
  // A copy, so edits never reach startingRows, which a kind switch restores from.
  let debtRows = $state<DebtRow[]>(startingRows.map((row) => ({ ...row })));
  // A record with saved debts cannot also be a payback or a repayment (ADR 0015), so the
  // link cards wait until those debts are saved away.
  const hasSavedDebts = (initial?.debts?.length ?? 0) > 0;
  let keepOwedNotice = $state<boolean>(false);
  let newPersonRow = $state<string | null>(null);
  let newPersonName = $state("");
  let addingPerson = $state<boolean>(false);
  let movedDirection = $state<boolean>(false);
  let touchedBeforeMove = false;
  /** The debt row whose photo is open in the full-screen viewer. */
  let photoViewerRow = $state<DebtRow | null>(null);

  // ---- Leaving a half-filled form (#1285): ask before discarding edits ----

  let leaveAsk = $state<boolean>(false);
  /** What the prompt's Discard does: close the sheet, or duplicate the saved record without the edits. */
  let leaveThen = $state<"close" | "duplicate">("close");

  /** Everything a discard would lose, as one string that only changes with the form. */
  function formSnapshot(): string {
    return JSON.stringify({
      tab,
      expr,
      localDate,
      localTime,
      categoryId,
      accountId,
      pocketId,
      toAccountId,
      toPocketId,
      holdingChoice,
      unitsText,
      countsAsIncome,
      outOfBudget,
      payeeRaw,
      note,
      selectedTags,
      recurringFreq,
      owedOn,
      paybackPersonId,
      debts: debtRows.map((row) => ({ personId: row.personId, expr: row.expr })),
      splitOpen,
      parts: splitRows.map((row) => ({ categoryId: row.categoryId, expr: row.expr })),
    });
  }

  function requestClose() {
    if (!dirty) {
      onClose();
      return;
    }
    // The pad's Back claim would otherwise sit above the dialog's.
    showNumpad = false;
    leaveThen = "close";
    leaveAsk = true;
  }

  /** Duplicate asks first when the edit has unsaved changes, as closing does (#1285). */
  function requestDuplicate() {
    if (editing === null || onDuplicate === undefined) return;
    if (!dirty) {
      onDuplicate(editing);
      return;
    }
    showNumpad = false;
    leaveThen = "duplicate";
    leaveAsk = true;
  }

  function discardAndLeave() {
    if (leaveThen === "duplicate" && editing !== null && onDuplicate !== undefined) {
      onDuplicate(editing);
    } else {
      onClose();
    }
  }

  // Android's Back asks what the header's X asks. The pad registers its own claim while it
  // is open, and this one waits until the pad is gone, so Back hides the pad first.
  $effect(() => {
    if (showNumpad) return;
    const asking = leaveAsk;
    return registerBackClaim(() => {
      if (asking) leaveAsk = false;
      else requestClose();
    });
  });

  function switchKind(next: RecordSheetKind) {
    if (next === tab) return;
    // Spending and Income on one side, Transfers and Invest on the other, share the wallet fields:
    // each side's wallets are kept for the way back, so a trip across the sides changes neither.
    const spendingTab = (value: RecordSheetKind) => value === "spending" || value === "income";
    const spendingNow = spendingTab(tab);
    const spendingNext = spendingTab(next);
    if (tab === "invest") buySlot = { accountId, pocketId };
    if (spendingNow && !spendingNext) {
      spendingSlot = { accountId, pocketId };
      if (transferSlot !== null) {
        accountId = transferSlot.from.accountId;
        pocketId = transferSlot.from.pocketId;
        toAccountId = transferSlot.to.accountId;
        toPocketId = transferSlot.to.pocketId;
      }
    } else if (!spendingNow && spendingNext) {
      transferSlot = {
        from: { accountId, pocketId },
        to: { accountId: toAccountId, pocketId: toPocketId },
      };
      if (spendingSlot !== null) {
        accountId = spendingSlot.accountId;
        pocketId = spendingSlot.pocketId;
      }
    }
    tab = next;
    if (next === "transfer" || next === "invest") {
      splitOpen = false;
      splitRows = [];
    } else {
      // A part keeps its category only when the new kind has it: income and spending differ.
      const wanted = next === "income" ? "income" : "spending";
      splitRows = splitRows.map((row) => ({
        ...row,
        categoryId: categories.find((cat) => cat.id === row.categoryId)?.kind === wanted ? row.categoryId : null,
      }));
    }
    if (next === "transfer" && startPair !== null && !walletPicked) applyStartPair(startPair);
    if (next === "invest" && buySlot !== null && !walletPicked) {
      accountId = buySlot.accountId;
      pocketId = buySlot.pocketId;
    }
    if (next === "transfer" || next === "invest") categoryId = null;
    if (next === "spending" || next === "income") {
      // A payback link points the other way once the kind flips: clear it so the engine
      // never turns it into a repayment with nothing to pay.
      if (paybackPersonId !== null) {
        paybackPersonId = null;
        paybackTouched = true;
      }
    }
    if (initialDirection === null || (next !== "spending" && next !== "income")) return;
    const nextDirection: DebtDirection = next === "income" ? "youOwe" : "owedToYou";
    if (nextDirection === initialDirection) {
      if (movedDirection) {
        debtRows = startingRows.map((row) => ({ ...row }));
        owedOn = startingOwedOn;
        owedTouched = touchedBeforeMove;
        movedDirection = false;
        keepOwedNotice = false;
        formError = null;
      }
      return;
    }
    if (!movedDirection) touchedBeforeMove = owedTouched;
    debtRows = [];
    owedOn = false;
    owedTouched = true;
    movedDirection = true;
    keepOwedNotice = false;
    formError = null;
  }

  // ---- Paybacks, on an income record: which Person it pays back ----
  let paybackPersonId = $state<string | null>(initial?.payback?.personId ?? null);
  let paybackTouched = $state<boolean>(initial?.payback != null);
  let formError = $state<string | null>(null);

  // ---- Split transactions (ADR 0022): the extra parts; the main category keeps the rest ----
  interface SplitRow {
    key: number;
    categoryId: string | null;
    /** The amount as typed, in baht. */
    expr: string;
  }
  let splitKey = 0;
  function splitRowsOf(record: RecordItem | null): SplitRow[] {
    if (record === null || !isSplit(record)) return [];
    return splitParts(record)
      .slice(1)
      .map((part) => ({ key: ++splitKey, categoryId: part.categoryId, expr: bahtText(part.satang) }));
  }
  let splitOpen = $state<boolean>(untrack(() => initial !== null && isSplit(initial)));
  let splitRows = $state<SplitRow[]>(untrack(() => splitRowsOf(initial)));

  // Taken before any edit, so a new record that is still blank leaves without a prompt.
  // Below every field the snapshot reads, so none is read before it is declared.
  let startKey = untrack(() => formSnapshot());
  const dirty = $derived(formSnapshot() !== startKey);

  $effect(() => {
    let cancelled = false;
    api
      .listPeople()
      .then((listed) => {
        if (!cancelled) people = listed;
      })
      .catch(() => {
        // The chips still show the record's own person when it has one.
      });
    return () => {
      cancelled = true;
    };
  });

  const sameSlot = $derived(
    tab === "transfer" &&
      accountId !== null &&
      accountId === toAccountId &&
      (pocketId ?? null) === (toPocketId ?? null)
  );

  const slipDataUrl = $derived.by(() => {
    const p = editing?.slipImagePath;
    if (!p || typeof window === "undefined" || !window.MooJotAndroid) return null;
    return window.MooJotAndroid.readSlipImageDataUrl(p);
  });

  const filteredCategories = $derived(
    categories.filter((c) => c.kind === (kind === "income" ? "income" : "spending"))
  );

  const activeCategory = $derived(
    categories.find((c) => c.id === categoryId) ?? null
  );

  const evaluatedBaht = $derived(evalCalcExpression(expr) ?? 0);
  // A result over the cap is refused, not rounded, so it can never reach Save (#1312).
  const evaluatedSatang = $derived(amountSatang(evaluatedBaht));
  const amountTooLarge = $derived(evaluatedSatang === null);
  const satangValue = $derived(Math.max(0, evaluatedSatang ?? 0));

  // ---- Invest (ADR 0017): a transfer into a holding ----

  const allHoldings = $derived((wallets?.wallets ?? []).flatMap((wallet) => wallet.holdings));
  const chosenHolding = $derived.by(() => {
    const pick = holdingChoice;
    if (pick === null || !("holdingId" in pick)) return null;
    return allHoldings.find((holding) => holding.id === pick.holdingId) ?? null;
  });
  const holdingClass = $derived<AssetClass | null>(
    holdingChoice === null
      ? null
      : "newHolding" in holdingChoice
        ? holdingChoice.newHolding.assetClass
        : (chosenHolding?.assetClass ?? null),
  );
  const unitsLabel = $derived.by(() => {
    if (holdingClass === "stock") return t(lang, "unitsStock");
    if (holdingClass === "crypto") return t(lang, "unitsCrypto");
    if (holdingClass === "gold") return t(lang, "unitsGold");
    return t(lang, "unitsFund");
  });
  const parsedUnits = $derived(tab === "invest" ? parseUnitsInput(unitsText) : null);
  const unitsReady = $derived(parsedUnits !== null && parsedUnits !== "0");
  // An existing holding must still be in the loaded wallets; a new one is only emitted
  // by the picker once it names a Wallet and a valid name.
  const holdingReady = $derived(
    holdingChoice !== null &&
      ("newHolding" in holdingChoice || chosenHolding !== null),
  );
  // An edited buy whose holding has since been removed: the record stays a buy, but it needs
  // a holding of the person's choosing before it can be saved again.
  const holdingGone = $derived(
    tab === "invest" &&
      wallets !== null &&
      holdingChoice !== null &&
      "holdingId" in holdingChoice &&
      chosenHolding === null,
  );
  const investReady = $derived(holdingReady && unitsReady);
  const SPLIT_MESSAGE: Record<SplitError, I18nKey> = {
    partCategory: "splitPickCategory",
    partAmount: "splitTypeAmount",
    duplicate: "splitDuplicateCategory",
    restTooSmall: "splitRestTooSmall",
  };
  /** The Split button: a spending or income record with a category and no debts or payback. */
  const splitAllowed = $derived(
    editSplitTransactions &&
      (tab === "spending" || tab === "income") &&
      !splitOpen &&
      categoryId !== null &&
      !owedOn &&
      debtRows.length === 0 &&
      paybackPersonId === null
  );
  const splitActive = $derived(editSplitTransactions && splitOpen && (tab === "spending" || tab === "income"));
  function partSatang(expr: string): number {
    return Math.max(0, Math.round((evalCalcExpression(expr) ?? 0) * 100));
  }
  const extraParts = $derived(splitRows.map((row) => ({ categoryId: row.categoryId, satang: partSatang(row.expr) })));
  const splitRest = $derived(restSatang(satangValue, extraParts));
  const splitMessage = $derived.by((): I18nKey | null => {
    if (!splitActive) return null;
    const error = checkSplit(satangValue, categoryId, extraParts);
    return error === null ? null : SPLIT_MESSAGE[error];
  });
  function categoryName(id: string | null): string {
    const cat = categories.find((candidate) => candidate.id === id);
    return cat === undefined ? "" : lang === "th" ? cat.nameTh : cat.nameEn;
  }
  function categoryColour(id: string | null): string {
    return categories.find((candidate) => candidate.id === id)?.color ?? "#94a3b8";
  }
  const splitBar = $derived(
    splitActive && satangValue > 0
      ? [{ categoryId, satang: Math.max(0, splitRest) }, ...extraParts]
          .filter((part) => part.satang > 0)
          .map((part) => ({
            fraction: part.satang / satangValue,
            colour: categoryColour(part.categoryId),
            label: `${categoryName(part.categoryId)} ${formatBaht(part.satang, true)}`,
          }))
      : []
  );
  const splitBarLabel = $derived(`${t(lang, "parts")}: ${splitBar.map((part) => part.label).join(", ")}`);
  function partCategoryOptions(row: SplitRow): Category[] {
    const taken = new Set<string | null>([
      categoryId,
      ...splitRows.filter((other) => other.key !== row.key).map((other) => other.categoryId),
    ]);
    return filteredCategories.filter((cat) => cat.id === row.categoryId || !taken.has(cat.id));
  }
  function openSplit() {
    splitOpen = true;
    showNumpad = false;
    // A recurring rule carries no parts, so a repeat chosen before the split is dropped.
    recurringFreq = "none";
  }
  function addSplitRow() {
    splitRows = [...splitRows, { key: ++splitKey, categoryId: null, expr: "" }];
    formError = null;
  }
  function removeSplitRow(row: SplitRow) {
    splitRows = splitRows.filter((other) => other.key !== row.key);
    formError = null;
  }

  const canSave = $derived(
    satangValue > 0 && !saving && !sameSlot && (tab !== "invest" || investReady) && splitMessage === null
  );
  const showPayslip = $derived(tab === "income" && editing === null && onOpenSalary !== undefined);

  /** The Payslip button: the typed amount becomes the gross pay and the date carries over; the wallet
   *  carries over unless an earlier salary sets it (ADR 0022 decision 8). */
  function openPayslip() {
    onOpenSalary?.({
      grossSatang: satangValue > 0 ? satangValue : undefined,
      localDate,
      accountId,
      pocketId,
    });
  }

  // ---- Debts and paybacks (ADR 0013) ----

  function rowAmount(row: DebtRow): number {
    const value = evalCalcExpression(row.expr) ?? 0;
    return Math.max(0, Math.round(value * 100));
  }

  const rowsTotal = $derived(debtRows.reduce((sum, row) => sum + rowAmount(row), 0));
  const mineSatang = $derived(Math.max(0, satangValue - rowsTotal));
  // Debts covering the whole amount make the hand switch show ON and stay disabled (ADR 0019).
  const debtsCoverFull = $derived(owedOn && satangValue > 0 && rowsTotal >= satangValue);
  // The one row that took "All" keeps the rest as the record's amount changes (#1292).
  $effect(() => {
    if (!owedOn) return;
    const followers = debtRows.filter((row) => row.follow);
    if (followers.length !== 1) return;
    const row = followers[0]!;
    const rest = Math.max(0, satangValue - (rowsTotal - rowAmount(row)));
    const next = bahtText(rest);
    if (row.expr !== next) row.expr = next;
  });
  /** What the owed rows already keep outside the budget, while the owed section is on. */
  const owedOutsideSatang = $derived(owedOn ? rowsTotal : 0);
  const owedPeople = $derived(people.filter((person) => person.openSatang > 0));
  const paybackChips = $derived.by(() => {
    const chips = owedPeople.map((person) => ({
      id: person.id,
      name: person.name,
      satang: person.openSatang,
    }));
    if (paybackPersonId !== null && !chips.some((chip) => chip.id === paybackPersonId)) {
      const linked = people.find((person) => person.id === paybackPersonId) ?? null;
      const name =
        linked?.name ??
        (initial?.payback?.personId === paybackPersonId ? initial.payback.personName : "");
      chips.push({ id: paybackPersonId, name, satang: 0 });
    }
    return chips;
  });
  /** People the person still owes: the mirror of the payback chips on spending. */
  const owePeople = $derived(people.filter((person) => person.youOweSatang > 0));
  const paybackToChips = $derived.by(() => {
    const chips = owePeople.map((person) => ({
      id: person.id,
      name: person.name,
      satang: person.youOweSatang,
    }));
    // An edited repayment keeps its person listed even when nothing is left to owe.
    if (
      paybackPersonId !== null &&
      initial?.kind === "spending" &&
      !chips.some((chip) => chip.id === paybackPersonId)
    ) {
      const linked = people.find((person) => person.id === paybackPersonId) ?? null;
      const name =
        linked?.name ??
        (initial?.payback?.personId === paybackPersonId ? initial.payback.personName : "");
      chips.push({ id: paybackPersonId, name, satang: 0 });
    }
    return chips;
  });

  /** The rest of the record's amount this row could still take. */
  function rowRest(row: DebtRow): number {
    return Math.max(0, satangValue - (rowsTotal - rowAmount(row)));
  }

  function onBahtInput(event: Event): string {
    const input = event.currentTarget as HTMLInputElement;
    let next = input.value.replace(/[^0-9.]/g, "");
    const dot = next.indexOf(".");
    if (dot !== -1) {
      next = next.slice(0, dot + 1) + next.slice(dot + 1).replace(/\./g, "").slice(0, 2);
    }
    input.value = next;
    return next;
  }

  function addDebtRow() {
    const rest = Math.max(0, satangValue - rowsTotal);
    debtRows = [
      ...debtRows,
      makeDebtRow({ expr: rest > 0 ? bahtText(rest) : "", follow: rest > 0 }),
    ];
    owedTouched = true;
    formError = null;
  }

  function removeDebtRow(row: DebtRow) {
    if (row.paidSatang > 0) return;
    debtRows = debtRows.filter((candidate) => candidate.key !== row.key);
    owedTouched = true;
    formError = null;
  }

  function toggleOwed(next: boolean) {
    if (!next && debtRows.some((row) => row.paidSatang > 0)) {
      // A debt already has money back: turning the section off would delete it,
      // which the engine refuses. Keep it on and say why.
      keepOwedNotice = true;
      return;
    }
    keepOwedNotice = false;
    owedOn = next;
    owedTouched = true;
    formError = null;
    if (next && debtRows.length === 0) {
      addDebtRow();
      const row = debtRows[debtRows.length - 1];
      // Turning the row on is the moment the record becomes out of budget, so that is
      // also when the app suggests who owes it (ADR 0019).
      if (row !== undefined) void suggestPersonFor(row);
    }
  }

  /**
   * Suggests the Person for a fresh owed row: the payee's last debt, else the latest debt.
   * Only while the row is untouched and the owed section is still on.
   */
  async function suggestPersonFor(row: DebtRow) {
    if (kind !== "spending" || row.personId !== null || row.kindTouched) return;
    if (newPersonRow === row.key) return;
    const payee = payeeRaw.trim();
    try {
      const suggested = await api.suggestDebtPerson(payee === "" ? null : payee);
      if (
        suggested === null ||
        !owedOn ||
        row.personId !== null ||
        row.kindTouched ||
        newPersonRow === row.key ||
        !debtRows.some((candidate) => candidate.key === row.key)
      ) {
        return;
      }
      const person = people.find((candidate) => candidate.id === suggested);
      if (person === undefined) return;
      // The suggestion moves first in the chip list and is selected.
      people = [person, ...people.filter((candidate) => candidate.id !== person.id)];
      applyPerson(row, person);
    } catch {
      // The chips work without a suggestion; a failed call changes nothing.
    }
  }

  function setRowAll(row: DebtRow) {
    row.expr = bahtText(rowRest(row));
    row.follow = rowRest(row) > 0;
    formError = null;
  }

  function setRowHalf(row: DebtRow) {
    row.expr = bahtText(Math.floor(rowRest(row) / 2));
    row.follow = false;
    formError = null;
  }

  /** Every owed row takes the same share, and the payer keeps the rest (`debtSplit.ts`). */
  function splitEqually() {
    const share = bahtText(equalShareSatang(satangValue, debtRows.length));
    for (const row of debtRows) {
      row.expr = share;
      row.follow = false;
    }
    formError = null;
  }

  function mergePerson(person: PersonItem): PersonItem[] {
    const found = people.some((candidate) => candidate.id === person.id);
    return found
      ? people.map((candidate) => (candidate.id === person.id ? person : candidate))
      : [...people, person];
  }

  /** A chip only carries a name and an id; its photo comes from the loaded people. */
  function photoOf(personId: string): string | null {
    return people.find((candidate) => candidate.id === personId)?.photoPath ?? null;
  }

  function applyPerson(row: DebtRow, person: PersonItem) {
    row.personId = person.id;
    if (!row.kindTouched) {
      row.kind = kind === "income" ? "borrowed" : (person.lastKind ?? "lent");
    }
  }

  function chooseRowPerson(row: DebtRow, person: PersonItem) {
    applyPerson(row, person);
    owedTouched = true;
    formError = null;
  }

  async function saveNewDebtPerson(row: DebtRow) {
    if (addingPerson || newPersonRow !== row.key) return;
    const name = newPersonName.trim();
    if (name === "") {
      newPersonRow = null;
      newPersonName = "";
      return;
    }
    addingPerson = true;
    formError = null;
    try {
      const person = await api.savePerson({ name });
      track("person_added", { from_contacts: false });
      people = mergePerson(person);
      applyPerson(row, person);
      newPersonRow = null;
      newPersonName = "";
    } catch (caught) {
      formError = messageFor(caught, lang, name);
    } finally {
      addingPerson = false;
    }
  }

  async function pickDebtContact(row: DebtRow) {
    if (addingPerson) return;
    const picked = await pickContact();
    if (picked === null) return;
    addingPerson = true;
    formError = null;
    try {
      const person = await api.savePerson({
        name: picked.name,
        contactKey: picked.lookupKey,
        phone: picked.phone,
        photoPath: picked.photoPath,
      });
      track("person_added", { from_contacts: true });
      people = mergePerson(person);
      applyPerson(row, person);
    } catch (caught) {
      formError = messageFor(caught, lang, picked.name);
    } finally {
      addingPerson = false;
    }
  }

  /** A photo on the bill this row is part of (ADR 0015). */
  async function pickRowPhoto(row: DebtRow) {
    const path = await pickPhoto("debt");
    if (path === null) return;
    row.photoPath = path;
  }

  function rowPhotoAlt(row: DebtRow): string {
    const person = people.find((candidate) => candidate.id === row.personId) ?? null;
    const payee = payeeRaw.trim();
    return t(lang, "photoAlt")
      .replace("{name}", person?.name ?? "")
      .replace("{debt}", payee === "" ? t(lang, "debtPhoto") : payee);
  }

  // "Count as income" before a payback link turned it off, so unlinking gives it back.
  let countsBeforeLink = initial?.countsAsIncome ?? true;

  function choosePaybackPerson(personId: string) {
    paybackTouched = true;
    if (paybackPersonId === personId) {
      paybackPersonId = null;
      if (kind === "income") countsAsIncome = countsBeforeLink;
      return;
    }
    if (paybackPersonId === null && kind === "income") countsBeforeLink = countsAsIncome;
    paybackPersonId = personId;
    if (kind === "income") countsAsIncome = false;
  }

  /** The `debts` list to send, `[]` for a record the switch was turned off on, or none. */
  function buildDebts(): { debts?: DebtInput[]; error?: string } {
    if (!owedOn) return { debts: owedTouched ? [] : undefined };
    const rows = debtRows.filter((row) => row.personId !== null || rowAmount(row) > 0);
    for (const row of rows) {
      if (row.personId === null) return { error: t(lang, "choosePerson") };
      if (rowAmount(row) <= 0) return { error: t(lang, "nothingOwed") };
    }
    const total = rows.reduce((sum, row) => sum + rowAmount(row), 0);
    if (total > satangValue) return { error: t(lang, "debtsExceedAmount") };
    return {
      debts: rows.map((row) => ({
        ...(row.id === null ? {} : { id: row.id }),
        photoPath: row.photoPath,
        personId: row.personId as string,
        // A row keeps its person and amount across a kind switch; its kind follows the record.
        kind: kind === "income" ? "borrowed" : row.kind === "borrowed" ? "lent" : row.kind,
        amountSatang: rowAmount(row),
      })),
    };
  }

  const slotWallet = $derived(
    accountId === null ? null : (wallets?.wallets.find((wallet) => wallet.account.id === accountId) ?? null)
  );
  const slotPocket = $derived(
    slotWallet === null || pocketId === null
      ? null
      : (slotWallet.pockets.find((pocket) => pocket.id === pocketId) ?? null)
  );
  // A slip-made pocket keeps its masked account-number name in storage (ADR 0018); the
  // person reads it as "Pocket N" here too.
  const pocketNumbers = $derived(pocketOrdinals(wallets?.wallets.flatMap((wallet) => wallet.pockets) ?? []));
  const slotBalance = $derived(
    slotWallet === null
      ? null
      : pocketId === null
        ? slotWallet.main.balanceSatang
        : (slotPocket?.balanceSatang ?? null)
  );
  // A spending or transfer out of this slot can take it below zero. When this same
  // record is being edited, its old amount is still inside the balance, so add it back.
  const previousAmount = $derived(
    editing !== null &&
      (editing.kind === "spending" || editing.kind === "transfer") &&
      editing.accountId === accountId &&
      (editing.pocketId ?? null) === (pocketId ?? null)
      ? editing.amountSatang
      : 0
  );
  const belowZero = $derived(
    kind === "spending" || kind === "transfer"
      ? belowZeroAfter(slotBalance, satangValue, previousAmount)
      : null
  );
  const slotLabel = $derived.by(() => {
    if (accountId === null) return "";
    const account = accounts.find((item) => item.id === accountId) ?? null;
    const name = account === null ? "" : lang === "th" ? account.nameTh : account.nameEn;
    return slotPocket === null
      ? name
      : `${name} · ${pocketLabel(slotPocket.name, pocketNumbers.get(slotPocket.id), lang)}`;
  });

  function tapKey(key: string) {
    if (replacing && key !== "=") {
      const next = applyReconcileKey(expr, key, true);
      expr = next.expr;
      replacing = next.replacing;
      return;
    }
    replacing = false;
    if (key === "AC") {
      expr = "0";
      return;
    }
    if (key === "BS") {
      expr = expr.length <= 1 ? "0" : expr.slice(0, -1);
      return;
    }
    if (key === "=") {
      // The `=` key only settles the expression; Save is the one control that saves.
      // A result over the amount cap leaves the expression exactly as it was (#1312).
      const val = evalCalcExpression(expr);
      if (val !== null && amountSatang(val) !== null) expr = String(val);
      return;
    }
    expr = appendAmountKey(expr, key);
  }

  function toggleTag(id: string) {
    if (selectedTags.includes(id)) {
      selectedTags = selectedTags.filter((x) => x !== id);
    } else {
      selectedTags = [...selectedTags, id];
    }
  }

  /** The backend errors a buy can send, in the app's words; anything else keeps its own line. */
  function buyErrorMessage(cause: unknown): string {
    const code = String(cause);
    if (code.includes("units_invalid")) return t(lang, "unitsInvalid");
    if (code.includes("holding_taken")) return t(lang, "holdingTaken");
    if (code.includes("holding_name_invalid")) return t(lang, "holdingNameInvalid");
    return messageFor(cause, lang);
  }

  /**
   * After Save and add another, the balances and the people's open amounts are read again, and a
   * holding the buy just created becomes the holding the form shows (#1340).
   */
  async function reloadAfterSave(buy: BuyHoldingInput | null) {
    try {
      const [payload, listed] = await Promise.all([api.getWallets(), api.listPeople()]);
      wallets = payload;
      people = listed;
      if (buy?.newHolding) {
        const holdingId = newHoldingId(payload.wallets, buy.newHolding);
        if (holdingId !== null) holdingChoice = { holdingId };
      }
    } catch (error) {
      console.warn("reload after save", error);
    }
  }

  /** Save and add another: the sheet stays a new record of the same kind, date and wallet (#1340). */
  function resetForAnother() {
    expr = "0";
    replacing = false;
    unitsText = "";
    categoryId = null;
    showCatPicker = false;
    payeeRaw = "";
    note = "";
    localTime = nowLocalTime();
    countsAsIncome = true;
    outOfBudget = false;
    recurringFreq = "none";
    splitOpen = false;
    splitRows = [];
    owedOn = false;
    owedTouched = false;
    debtRows = [];
    keepOwedNotice = false;
    newPersonRow = null;
    newPersonName = "";
    movedDirection = false;
    paybackPersonId = null;
    paybackTouched = false;
    countsBeforeLink = true;
    formError = null;
    showNumpad = true;
    startKey = formSnapshot();
  }

  async function submit(stayOpen = false) {
    if (saving || satangValue <= 0 || sameSlot || splitMessage !== null) return;
    if (tab === "invest" && !investReady) return;
    // A transfer, a buy included, carries no debts and pays nothing back.
    const built: { debts?: DebtInput[]; error?: string } =
      kind === "transfer" ? (hasSavedDebts ? { debts: [] } : {}) : buildDebts();
    if (built.error !== undefined) {
      formError = built.error;
      return;
    }
    saving = true;
    formError = null;
    try {
      const input: RecordInput = {
        id: editing?.id,
        kind,
        amountSatang: satangValue,
        localDate,
        localTime: localTime.trim() || null,
        accountId,
        categoryId: kind === "transfer" ? null : categoryId,
        payeeRaw: tab === "invest" ? null : payeeRaw.trim() || null,
        note: note.trim() || null,
        tagIds: selectedTags,
        recurringFrequency:
          tab === "invest" || recurringFreq === "none" ? null : recurringFreq,
        pocketId,
        toAccountId: kind === "transfer" && tab !== "invest" ? toAccountId : null,
        toPocketId: kind === "transfer" && tab !== "invest" ? toPocketId : null,
        toHoldingId: tab === "invest" && holdingChoice !== null && "holdingId" in holdingChoice
          ? holdingChoice.holdingId
          : null,
        units: tab === "invest" ? parsedUnits : null,
        // A borrowed debt always counts as income (ADR 0015 rule 2); the rest is real income.
        countsAsIncome: kind === "income" ? (owedOn ? true : countsAsIncome) : true,
        // The hand mark is a spending rule (ADR 0019).
        outOfBudget: kind === "spending" ? outOfBudget : false,
      };
      // A transfer only ever sends `debts: []`, to remove the debts it had as spending or income.
      if (built.debts !== undefined) {
        input.debts = built.debts;
      }
      if ((kind === "spending" || kind === "income") && paybackTouched) {
        input.payback = { personId: paybackPersonId };
      }
      // The parts are sent only from the open parts section, so a split this sheet did not open
      // keeps its parts; a transfer or an invest drops them (ADR 0022).
      if (tab === "transfer" || tab === "invest") {
        if ((editing?.legs?.length ?? 0) > 0) input.legs = [];
      } else if (splitActive) {
        input.legs = legsFromParts(kind, extraParts);
      } else if (
        editSplitTransactions &&
        (editing?.legs ?? []).some((leg) => leg.kind === "category")
      ) {
        // The parts section was closed, so the record goes back to a plain record.
        input.legs = [];
      }
      // Every Invest save goes through buy_holding, which writes the holding first when it
      // is new; an edited buy keeps its id there, so moving it to a new holding works too
      // (ADR 0017).
      const buy: BuyHoldingInput | null =
        tab === "invest" && holdingChoice !== null
          ? "holdingId" in holdingChoice
            ? { holdingId: holdingChoice.holdingId, record: input }
            : { newHolding: holdingChoice.newHolding, record: input }
          : null;
      await onSave(input, buy, stayOpen);
      if (built.debts !== undefined && built.debts.length > 0) {
        track("debt_marked", { kind: built.debts[0].kind, people: built.debts.length });
      }
      if (paybackTouched && paybackPersonId !== null) {
        track("debt_paid_back", { via: "record", partial: false });
      }
      if (stayOpen) {
        // The holding choice is part of the form snapshot, so the reload comes before the reset.
        await reloadAfterSave(buy);
        resetForAnother();
      }
    } catch (caught) {
      formError = tab === "invest" ? buyErrorMessage(caught) : messageFor(caught, lang);
    } finally {
      saving = false;
    }
  }
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain" data-record-sheet>
  <!-- Brand top header extending seamlessly behind status bar -->
  <header
    class="text-white px-3 pb-0 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <button
      type="button"
      onclick={requestClose}
      class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "close")}
    >
      <Icon name="x" class="size-6" />
    </button>

    <!-- Four tabs share the header's middle; equal widths keep the fourth tab on a 360px phone. -->
    <div class="flex min-w-0 flex-1 bg-black/15 rounded-t-2xl overflow-hidden text-[11px] font-bold">
      {#each (["spending", "income", "transfer", "invest"] as const) as next}
        <button
          type="button"
          onclick={() => switchKind(next)}
          class="min-w-0 flex-1 whitespace-nowrap px-1 py-2.5 transition-colors {tab === next
            ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] rounded-t-2xl'
            : 'text-white/90'}"
          aria-pressed={tab === next}
        >
          {t(lang, next === "transfer" ? "transfers" : next)}
        </button>
      {/each}
    </div>

    {#if editing && onDelete}
      <button
        type="button"
        onclick={() => onDelete(editing.id)}
        class="size-10 flex items-center justify-center rounded-full bg-black/15 text-white active:bg-red-600"
        aria-label={t(lang, "delete")}
      >
        <Icon name="trash" class="size-5" />
      </button>
    {:else}
      <div class="size-10"></div>
    {/if}
  </header>

  <!-- Scrollable form body (isolated from background page) -->
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
    <!-- Date and time row: the visible text follows the Language (BE year in Thai); the
         native inputs stay invisible on top so the platform pickers still open. A new
         record starts at now, and the time is one tap from changing it. -->
    <div class="flex items-center gap-4">
      <label class="relative flex min-h-11 min-w-0 flex-1 items-center gap-2 text-[var(--brand-text)] text-sm font-semibold">
        <Icon name="calendar" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="truncate text-[var(--text-primary)] font-semibold">{formatShortDate(localDate, lang)}</span>
        <input
          type="date"
          bind:value={localDate}
          aria-label={t(lang, "date")}
          class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <label class="relative flex min-h-11 min-w-0 flex-1 items-center gap-2 text-[var(--brand-text)] text-sm font-semibold">
        <Icon name="clock" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="truncate text-[var(--text-primary)] font-semibold" data-record-time-text>{localTime || "--:--"}</span>
        <input
          type="time"
          bind:value={localTime}
          aria-label={t(lang, "time")}
          data-record-time
          class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>

    <!-- Amount display card, with the not-in-budget switch in its top right (ADR 0019) -->
    <div class="relative" data-not-in-budget-card>
      <button
        type="button"
        data-record-amount
        onclick={() => (showNumpad = !showNumpad)}
        class="w-full text-left rounded-2xl bg-[var(--bg-card)] border {showNumpad
          ? 'border-[var(--brand)]'
          : 'border-[var(--border-subtle)]'} p-4 transition-colors shadow-xs"
      >
        <div
          class="flex justify-between gap-2 {kind === 'spending' || showPayslip
            ? 'min-h-11 items-center pr-36'
            : 'items-baseline'}"
        >
          <span class="text-xs uppercase tracking-wider text-[var(--text-muted)]">
            {t(lang, tab === "invest" ? "amountPaid" : "amount")}
          </span>
          {#if expr !== String(evaluatedBaht) && /[+\-×÷*/%]/.test(expr)}
            <span class="text-xs text-[var(--brand-text)] font-mono">{expr}</span>
          {/if}
        </div>
        <div class="mt-1 flex items-baseline gap-2">
          <span
            class="text-3xl font-bold {kind === 'income'
              ? 'text-emerald-500'
              : 'text-[var(--brand)]'}"
          >
            {kind === "income" ? "↓" : kind === "transfer" ? "⇄" : "↑"}
          </span>
          <span
            data-amount-selected={replacing ? "" : undefined}
            class="rounded-lg text-4xl font-extrabold tracking-tight text-[var(--text-primary)] {replacing
              ? 'bg-[var(--brand-border)] px-1'
              : ''}"
          >
            {formatBaht(satangValue)}
          </span>
          <span class="text-xl text-[var(--text-muted)]">฿</span>
        </div>
      </button>

      {#if kind === "spending"}
        <button
          type="button"
          role="switch"
          aria-checked={debtsCoverFull || outOfBudget}
          aria-disabled={debtsCoverFull}
          data-not-in-budget-switch
          disabled={debtsCoverFull}
          onclick={() => {
            outOfBudget = !outOfBudget;
            formError = null;
          }}
          class="absolute right-4 top-4 flex min-h-11 items-center rounded-full"
        >
          <span
            class="inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold transition-colors {debtsCoverFull ||
            outOfBudget
              ? 'border-transparent bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'border-[var(--border-subtle)] bg-transparent text-[var(--text-muted)]'} {debtsCoverFull
              ? 'opacity-70'
              : ''}"
          >
            <Icon name="eye-off" class="size-3.5" />
            {t(lang, "notInBudget")}
          </span>
        </button>
      {/if}

      {#if showPayslip}
        <button
          type="button"
          data-payslip-button
          onclick={openPayslip}
          class="absolute right-4 top-4 flex min-h-11 items-center rounded-full"
        >
          <span
            class="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-transparent px-2.5 text-xs font-bold text-[var(--text-muted)]"
          >
            <Icon name="receipt" class="size-3.5" />
            {t(lang, "payslip")}
          </span>
        </button>
      {/if}

      {#if kind === "spending" && (debtsCoverFull || owedOutsideSatang > 0)}
        <p class="mt-1.5 text-[11px] text-[var(--text-muted)]" data-not-in-budget-hint>
          {#if debtsCoverFull}
            {t(lang, "notInBudgetFull")}
          {:else}
            {t(lang, "notInBudgetPartial").replace(
              "{owed}",
              formatBaht(owedOutsideSatang, true),
            )}
          {/if}
        </p>
      {/if}
    </div>

    <!-- Category selector -->
    {#if tab === "spending" || tab === "income"}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
        <button
          type="button"
          onclick={() => {
            showCatPicker = !showCatPicker;
            showNumpad = false;
          }}
          class="w-full flex items-center justify-between px-4 py-3.5"
        >
          <div class="flex items-center gap-3">
            {#if activeCategory}
              <CategoryIcon
                icon={activeCategory.icon}
                color={activeCategory.color}
                size="sm"
              />
              <span class="font-semibold text-[var(--text-primary)]">
                {lang === "th" ? activeCategory.nameTh : activeCategory.nameEn}
              </span>
            {:else}
              <CategoryIcon icon="leaf" color="#71717a" size="sm" />
              <span class="text-[var(--brand-text)] font-semibold">{t(lang, "selectCategory")}</span>
            {/if}
          </div>
          <Icon
            name="chevron-down"
            class="size-4 text-[var(--text-muted)] transition-transform {showCatPicker ? 'rotate-180' : ''}"
          />
        </button>

        {#if showCatPicker}
          <div class="grid grid-cols-4 gap-2 p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)]">
            {#each filteredCategories as cat}
              <button
                type="button"
                onclick={() => {
                  categoryId = cat.id;
                  showCatPicker = false;
                }}
                class="flex flex-col items-center gap-1.5 p-2 rounded-xl transition-colors {categoryId === cat.id
                  ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                  : 'hover:bg-black/5'}"
              >
                <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />
                <span class="text-[11px] leading-tight text-center text-[var(--text-primary)] line-clamp-2">
                  {lang === "th" ? cat.nameTh : cat.nameEn}
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      {#if splitAllowed}
        <button
          type="button"
          data-split-button
          onclick={openSplit}
          class="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm font-bold text-[var(--brand-text)] shadow-xs active:opacity-75"
        >
          <Icon name="git-fork" class="size-4" />
          {t(lang, "split")}
        </button>
      {/if}

      {#if splitActive}
        <div data-split-parts class="mt-2 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-xs">
          <p class="text-xs uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "parts")}</p>
          {#if splitBar.length > 0}
            <div
              class="flex h-4 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              role="img"
              aria-label={splitBarLabel}
              data-split-bar
            >
              {#each splitBar as segment, index (index)}
                <span class="h-full shrink-0" style="width: {segment.fraction * 100}%; background: {segment.colour};"></span>
              {/each}
            </div>
          {/if}
          <div class="flex items-center gap-2 rounded-xl bg-[var(--bg-elevated)] px-3 py-2.5" data-split-rest>
            <span class="size-2.5 shrink-0 rounded-full" style="background: {categoryColour(categoryId)};" aria-hidden="true"></span>
            <CategoryIcon icon={activeCategory?.icon ?? "leaf"} color={activeCategory?.color ?? "#71717a"} size="sm" />
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-primary)]">
              {activeCategory ? (lang === "th" ? activeCategory.nameTh : activeCategory.nameEn) : t(lang, "selectCategory")}
            </span>
            <span class="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">{t(lang, "rest")}</span>
            <span class="text-sm font-bold text-[var(--text-primary)]" data-split-rest-amount>{formatBaht(Math.max(0, splitRest))}</span>
          </div>
          {#each splitRows as row, index (row.key)}
            <div class="flex items-center gap-2" data-split-part-row={row.key}>
              <span class="size-2.5 shrink-0 rounded-full" style="background: {categoryColour(row.categoryId)};" aria-hidden="true"></span>
              <select
                data-split-part-category={row.key}
                aria-label={t(lang, "partCategoryLabel").replace("{n}", String(index + 2))}
                value={row.categoryId ?? ""}
                onchange={(event) => {
                  row.categoryId = event.currentTarget.value === "" ? null : event.currentTarget.value;
                  formError = null;
                }}
                class="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-sm text-[var(--text-primary)] outline-none"
              >
                <option value="">{t(lang, "selectCategory")}</option>
                {#each partCategoryOptions(row) as cat (cat.id)}
                  <option value={cat.id}>{lang === "th" ? cat.nameTh : cat.nameEn}</option>
                {/each}
              </select>
              <input
                data-split-part-amount={row.key}
                aria-label={t(lang, "partAmountLabel").replace("{n}", String(index + 2))}
                type="text"
                inputmode="decimal"
                value={row.expr}
                oninput={(event) => {
                  row.expr = onBahtInput(event);
                  formError = null;
                }}
                class="min-h-11 w-24 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-right text-sm font-bold text-[var(--text-primary)] outline-none"
              />
              <button
                type="button"
                data-split-part-remove={row.key}
                aria-label={t(lang, "removePart")}
                onclick={() => removeSplitRow(row)}
                class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:opacity-75"
              >
                <Icon name="x" class="size-4" />
              </button>
            </div>
          {/each}
          <button
            type="button"
            data-split-add-part
            onclick={addSplitRow}
            disabled={splitRows.length >= MAX_SPLIT_PARTS}
            class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] text-sm font-bold text-[var(--brand-text)] disabled:opacity-40"
          >
            <Icon name="plus" class="size-4" />
            {t(lang, "addPart")}
          </button>
        </div>
      {/if}
    {/if}

    <!-- Tags chips -->
    {#if tags.filter((tg) => !tg.disabled).length > 0}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 space-y-2 shadow-xs">
        <div class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Icon name="tag" class="size-3.5" />
          <span>{t(lang, "tags")}</span>
        </div>
        <div class="flex flex-wrap gap-2">
          {#each tags.filter((tg) => !tg.disabled) as tg}
            {@const active = selectedTags.includes(tg.id)}
            <button
              type="button"
              onclick={() => toggleTag(tg.id)}
              class="px-3 py-1 rounded-full text-xs font-semibold transition-colors {active
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
            >
              #{tg.name}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Wallet / pocket selector -->
    {#if tab === "transfer"}
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={accountId}
        pocketId={pocketId}
        label={t(lang, "from")}
        includeNone
        noneLabel={t(lang, "outside")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          walletPicked = true;
          accountId = nextAccountId;
          pocketId = nextPocketId;
        }}
      />
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={toAccountId}
        pocketId={toPocketId}
        label={t(lang, "to")}
        includeNone
        noneLabel={t(lang, "outside")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          walletPicked = true;
          toAccountId = nextAccountId;
          toPocketId = nextPocketId;
        }}
      />
      {#if sameSlot}
        <p class="px-1 text-xs font-semibold text-rose-500">{t(lang, "pickTwoWallets")}</p>
      {/if}
    {:else if tab === "invest"}
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={accountId}
        pocketId={pocketId}
        label={t(lang, "payFrom")}
        includeNone
        noneLabel={t(lang, "outside")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          walletPicked = true;
          accountId = nextAccountId;
          pocketId = nextPocketId;
        }}
      />
      <HoldingPicker
        {lang}
        {accounts}
        {wallets}
        value={holdingChoice}
        label={t(lang, "buy")}
        onOpen={() => (showNumpad = false)}
        onChange={(pick) => {
          holdingChoice = pick;
          if (!initial && !walletPicked && pick !== null && "holdingId" in pick) applyPayFrom(pick.holdingId);
        }}
      />
      {#if holdingGone}
        <p class="px-1 text-xs text-[var(--text-muted)]">{t(lang, "holdingGone")}</p>
      {/if}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 shadow-xs">
        <label class="block text-[11px] font-bold text-[var(--text-muted)]" for="invest-units">
          {unitsLabel}
        </label>
        <input
          id="invest-units"
          data-invest-units
          type="text"
          inputmode="decimal"
          autocomplete="off"
          value={unitsText}
          oninput={(event) => {
            const next = sanitizeDecimalInput(event.currentTarget.value);
            event.currentTarget.value = next;
            unitsText = next;
          }}
          onfocus={() => (showNumpad = false)}
          placeholder="0"
          class="mt-0.5 w-full bg-transparent text-lg font-bold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
        />
      </div>
    {:else}
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={accountId}
        pocketId={pocketId}
        includeNone
        noneLabel={t(lang, "other")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          walletPicked = true;
          accountId = nextAccountId;
          pocketId = nextPocketId;
        }}
      />
    {/if}

    {#snippet debtEditor(row: DebtRow, withKind: boolean)}
      <div
        class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] p-2.5 space-y-2"
        data-debt-editor={row.key}
      >
        <div class="flex gap-1.5 overflow-x-auto pb-1">
          {#each people as person (person.id)}
            {@const selected = row.personId === person.id}
            <button
              type="button"
              data-debt-person={person.id}
              onclick={() => chooseRowPerson(row, person)}
              class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold {selected
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'}"
            >
              <PersonAvatar
                name={person.name}
                id={person.id}
                photoPath={person.photoPath}
                size={22}
              />
              <span class="max-w-28 truncate">{person.name}</span>
            </button>
          {/each}
          {#if newPersonRow === row.key}
            <input
              data-debt-new-person
              type="text"
              bind:value={newPersonName}
              placeholder={t(lang, "personName")}
              maxlength="60"
              class="min-h-11 w-32 shrink-0 rounded-full bg-[var(--bg-input)] px-3 text-xs font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
              onkeydown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void saveNewDebtPerson(row);
                }
              }}
              onblur={() => void saveNewDebtPerson(row)}
            />
          {:else}
            <button
              type="button"
              data-debt-new-person-open={row.key}
              aria-label={t(lang, "addPerson")}
              onclick={() => {
                newPersonRow = row.key;
                newPersonName = "";
              }}
              class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--brand-text)]"
            >
              <Icon name="plus" class="size-4" />
            </button>
          {/if}
          {#if canPickContact()}
            <button
              type="button"
              data-debt-contacts={row.key}
              aria-label={t(lang, "fromContacts")}
              onclick={() => void pickDebtContact(row)}
              class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--brand-text)]"
            >
              <Icon name="users" class="size-4" />
            </button>
          {/if}
        </div>

        {#if row.paidSatang > 0}
          <p class="text-[11px] text-[var(--text-muted)]">
            {t(lang, "partlyPaid")
              .replace("{paid}", formatBaht(row.paidSatang, true))
              .replace("{amount}", formatBaht(rowAmount(row), true))}
          </p>
        {/if}

        <div class="flex flex-wrap items-center gap-2">
          {#if withKind}
            <div class="flex rounded-full bg-[var(--bg-elevated)] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onclick={() => {
                  row.kind = "lent";
                  row.kindTouched = true;
                }}
                class="min-h-11 rounded-full px-2.5 transition-colors {row.kind === 'lent'
                  ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                  : 'text-[var(--text-muted)]'}"
              >
                {t(lang, "debtKindLent")}
              </button>
              <button
                type="button"
                onclick={() => {
                  row.kind = "reimbursement";
                  row.kindTouched = true;
                }}
                class="min-h-11 rounded-full px-2.5 transition-colors {row.kind === 'reimbursement'
                  ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                  : 'text-[var(--text-muted)]'}"
              >
                {t(lang, "debtKindReimbursement")}
              </button>
            </div>
          {/if}
          <div class="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5">
            <input
              data-debt-amount={row.key}
              type="text"
              inputmode="decimal"
              value={row.expr}
              oninput={(event) => {
                row.expr = onBahtInput(event);
                row.follow = false;
                formError = null;
              }}
              class="min-h-11 min-w-0 flex-1 bg-transparent text-right text-sm font-bold text-[var(--text-primary)] outline-none"
            />
            <span class="text-xs text-[var(--text-muted)]">฿</span>
          </div>
          <button
            type="button"
            data-debt-remove={row.key}
            aria-label={t(lang, "delete")}
            onclick={() => removeDebtRow(row)}
            disabled={row.paidSatang > 0}
            class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            <Icon name="x" class="size-4" />
          </button>
        </div>

        <div class="flex items-center justify-between gap-2">
          <div class="flex gap-1.5">
            <button
              type="button"
              data-debt-all={row.key}
              onclick={() => setRowAll(row)}
              class="min-h-11 rounded-full bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] active:opacity-75"
            >
              {t(lang, "all")}
            </button>
            <button
              type="button"
              data-debt-half={row.key}
              onclick={() => setRowHalf(row)}
              class="min-h-11 rounded-full bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] active:opacity-75"
            >
              {t(lang, "half")}
            </button>
            {#if withKind}
              <button
                type="button"
                data-debt-split={row.key}
                onclick={splitEqually}
                class="min-h-11 rounded-full bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] active:opacity-75"
              >
                {t(lang, "splitEqually")}
              </button>
            {/if}
          </div>

          {#if canPickPhoto()}
            {#if row.photoPath !== null}
              {@const thumb = photoSrc(row.photoPath)}
              {#if thumb !== null}
                <button
                  type="button"
                  data-debt-photo-person={row.personId ?? ""}
                  data-debt-photo={row.key}
                  aria-label={rowPhotoAlt(row)}
                  onclick={() => (photoViewerRow = row)}
                  class="flex size-11 shrink-0 items-center justify-center rounded-full"
                >
                  <img src={thumb} alt="" class="size-9 rounded-lg object-cover" />
                </button>
              {:else}
                <button
                  type="button"
                  data-debt-photo-add={row.key}
                  aria-label={t(lang, "addPhoto")}
                  onclick={() => void pickRowPhoto(row)}
                  class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
                >
                  <Icon name="image-plus" class="size-5" />
                </button>
              {/if}
            {:else}
              <button
                type="button"
                data-debt-photo-add={row.key}
                aria-label={t(lang, "addPhoto")}
                onclick={() => void pickRowPhoto(row)}
                class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
              >
                <Icon name="image-plus" class="size-5" />
              </button>
            {/if}
          {/if}
        </div>
      </div>
    {/snippet}

    {#if kind === "spending" && paybackPersonId === null && !splitOpen}
      <div
        class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3.5 py-3 space-y-2.5 shadow-xs"
        data-owed-card
      >
        <label class="flex items-center justify-between gap-3">
          <span class="flex min-w-0 items-center gap-2">
            <Icon name="hand-coins" class="size-4 shrink-0 text-[var(--brand)]" />
            <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "owedBack")}</span>
          </span>
          <input
            data-owed-switch
            type="checkbox"
            checked={owedOn}
            onchange={(event) => void toggleOwed(event.currentTarget.checked)}
            class="size-5 shrink-0 accent-[var(--brand)]"
          />
        </label>
        {#if keepOwedNotice}
          <p class="text-[11px] text-[var(--text-muted)]" data-owed-kept>
            {t(lang, "debtHasPaybacks")}
          </p>
        {/if}

        {#if owedOn}
          <div class="space-y-2">
            {#each debtRows as row (row.key)}
              {@render debtEditor(row, true)}
            {/each}

            <button
              type="button"
              data-debt-add-person
              onclick={addDebtRow}
              class="min-h-11 w-full rounded-full border border-dashed border-[var(--border-strong)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
            >
              + {t(lang, "addAnotherPerson")}
            </button>
          </div>

          <p class="border-t border-[var(--border-subtle)] pt-2 text-xs font-bold text-[var(--text-secondary)]" data-owed-summary>
            {t(lang, "owedBackSummary")
              .replace("{owed}", formatBaht(rowsTotal, true))
              .replace("{mine}", formatBaht(mineSatang, true))}
          </p>
        {/if}
      </div>
    {/if}

    {#if kind === "spending" && !owedOn && !hasSavedDebts && paybackToChips.length > 0 && !splitOpen}
      <div
        class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3.5 py-3 space-y-2 shadow-xs"
        data-paid-back-to-card
      >
        <div class="flex items-center gap-2">
          <Icon name="rotate-ccw" class="size-4 text-[var(--brand)]" />
          <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "paidBackToLabel")}</span>
        </div>
        <div class="flex gap-1.5 overflow-x-auto pb-1">
          {#each paybackToChips as chip (chip.id)}
            {@const selected = paybackPersonId === chip.id}
            <button
              type="button"
              data-payback-to-person={chip.id}
              onclick={() => choosePaybackPerson(chip.id)}
              class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold {selected
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'}"
            >
              <PersonAvatar
                name={chip.name}
                id={chip.id}
                photoPath={photoOf(chip.id)}
                size={22}
              />
              <span class="max-w-28 truncate">{chip.name}</span>
              {#if chip.satang > 0}
                <span class="shrink-0 font-semibold {selected ? 'opacity-80' : 'text-[var(--text-muted)]'}">
                  {formatBaht(chip.satang, true)}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    {#if kind === "income" && paybackPersonId === null && !splitOpen}
      <div
        class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3.5 py-3 space-y-2.5 shadow-xs"
        data-owe-card
      >
        <label class="flex items-center justify-between gap-3">
          <span class="flex min-w-0 items-center gap-2">
            <Icon name="arrow-down" class="size-4 shrink-0 text-[var(--brand)]" />
            <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "oweBack")}</span>
          </span>
          <input
            data-owe-switch
            type="checkbox"
            checked={owedOn}
            onchange={(event) => void toggleOwed(event.currentTarget.checked)}
            class="size-5 shrink-0 accent-[var(--brand)]"
          />
        </label>
        {#if keepOwedNotice}
          <p class="text-[11px] text-[var(--text-muted)]" data-owe-kept>
            {t(lang, "debtHasPaybacks")}
          </p>
        {/if}

        {#if owedOn}
          <div class="space-y-2">
            {#each debtRows as row (row.key)}
              {@render debtEditor(row, false)}
            {/each}

            <button
              type="button"
              data-owe-add-person
              onclick={addDebtRow}
              class="min-h-11 w-full rounded-full border border-dashed border-[var(--border-strong)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
            >
              + {t(lang, "addAnotherPerson")}
            </button>
          </div>

          <p class="border-t border-[var(--border-subtle)] pt-2 text-xs font-bold text-[var(--text-secondary)]" data-owe-summary>
            {t(lang, "oweBackSummary")
              .replace("{owed}", formatBaht(rowsTotal, true))
              .replace("{mine}", formatBaht(mineSatang, true))}
          </p>
        {/if}
      </div>
    {/if}

    {#if kind === "income" && !owedOn && !hasSavedDebts && paybackChips.length > 0 && !splitOpen}
      <div
        class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3.5 py-3 space-y-2 shadow-xs"
        data-paid-back-by-card
      >
        <div class="flex items-center gap-2">
          <Icon name="hand-coins" class="size-4 text-[var(--brand)]" />
          <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "paidBackByLabel")}</span>
        </div>
        <div class="flex gap-1.5 overflow-x-auto pb-1">
          {#each paybackChips as chip (chip.id)}
            {@const selected = paybackPersonId === chip.id}
            <button
              type="button"
              data-payback-person={chip.id}
              onclick={() => choosePaybackPerson(chip.id)}
              class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold {selected
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'}"
            >
              <PersonAvatar
                name={chip.name}
                id={chip.id}
                photoPath={photoOf(chip.id)}
                size={22}
              />
              <span class="max-w-28 truncate">{chip.name}</span>
              {#if chip.satang > 0}
                <span class="shrink-0 font-semibold {selected ? 'opacity-80' : 'text-[var(--text-muted)]'}">
                  {formatBaht(chip.satang, true)}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    {#if kind === "income" && paybackPersonId === null && !owedOn}
      <label class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
        <div class="min-w-0">
          <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "countAsIncome")}</div>
          <div class="text-xs text-[var(--text-muted)]">{t(lang, "countAsIncomeHint")}</div>
        </div>
        <input
          type="checkbox"
          bind:checked={countsAsIncome}
          class="size-5 shrink-0 accent-[var(--brand)]"
        />
      </label>
    {/if}

    <!-- Payee & Note -->
    <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-3.5 space-y-3 shadow-xs">
      {#if tab !== "invest"}
        <input
          type="text"
          bind:value={payeeRaw}
          onfocus={() => (showNumpad = false)}
          placeholder={t(lang, "payee")}
          class="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none border-b border-[var(--border-subtle)] pb-2"
        />
      {/if}
      <div class="flex items-start gap-2">
        <Icon name="file-text" class="size-4 text-[var(--text-muted)] mt-0.5 shrink-0" />
        <input
          type="text"
          bind:value={note}
          onfocus={() => (showNumpad = false)}
          placeholder={t(lang, "note")}
          class="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
        />
      </div>
    </div>

    <!-- Recurring record -->
    {#if !editing && tab !== "invest" && !splitActive}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
        <div class="flex items-center gap-2 text-sm text-[var(--text-primary)]">
          <Icon name="repeat" class="size-4 text-[var(--brand)]" />
          <span>{t(lang, "recurringRecord")}</span>
        </div>
        <select
          bind:value={recurringFreq}
          class="bg-[var(--bg-elevated)] text-xs text-[var(--brand-text)] font-semibold rounded-lg px-2.5 py-1.5 outline-none"
        >
          <option value="none">{lang === "th" ? "ไม่ซ้ำ" : "One-time"}</option>
          <option value="weekly">{t(lang, "weekly")}</option>
          <option value="biweekly">{t(lang, "biweekly")}</option>
          <option value="monthly">{t(lang, "monthly")}</option>
          <option value="yearly">{lang === "th" ? "รายปี" : "Yearly"}</option>
        </select>
      </div>
    {/if}

    <!-- Attached E-Slip Image & Metadata -->
    {#if editing && (slipDataUrl || editing.slipRef || editing.slipOcrText)}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--brand-border)] p-3.5 space-y-2.5 shadow-xs">
        {#if slipDataUrl}
          <button
            type="button"
            onclick={() => (showLightbox = true)}
            class="w-full relative rounded-xl overflow-hidden bg-black/5 border border-[var(--border-subtle)]"
          >
            <img
              src={slipDataUrl}
              alt="Attached bank slip"
              class="w-full max-h-56 object-contain mx-auto"
            />
            <span class="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/80 text-white text-[11px] font-semibold px-2.5 py-1">
              <Icon name="maximize" class="size-3 text-[var(--brand)]" />
              <span>{lang === "th" ? "ขยายสลิป" : "View Slip"}</span>
            </span>
          </button>
        {:else if editing.slipRef}
          <div class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Icon name="image" class="size-4 text-[var(--brand)]" />
            <span>
              {lang === "th"
                ? "กด 'ประมวลผล + แนบสลิปใหม่' ในหน้าข้อมูล เพื่อแนบรูปสลิป"
                : "Tap Re-parse & Attach Slips in Info to attach slip image"}
            </span>
          </div>
        {/if}

        <button
          type="button"
          onclick={() => (showSlipRaw = !showSlipRaw)}
          class="w-full flex items-center justify-between text-xs font-semibold text-[var(--brand-text)]"
        >
          <span>E-Slip Ref: {editing.slipRef ?? "OCR-only"}</span>
          <span>{showSlipRaw ? "▲" : "▼"}</span>
        </button>
        {#if showSlipRaw && editing.slipOcrText}
          <pre class="text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap bg-[var(--bg-input)] rounded-lg p-2.5 max-h-44 overflow-y-auto overscroll-contain border border-[var(--border-subtle)]">{editing.slipOcrText}</pre>
        {/if}
      </div>
    {/if}
  </div>

  <!-- The one Save control (#1287). It stays visible with the pad open, where it sits
       directly above the pad and the pad keeps the safe-area padding. -->
  <div
    class="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0 {showNumpad
      ? 'px-4 pt-2 pb-2'
      : 'p-4'}"
    style={showNumpad ? undefined : "padding-bottom: max(env(safe-area-inset-bottom), 24px);"}
  >
    {#if splitMessage !== null}
      <p
        data-split-error
        class="mb-2 rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]"
        role="status"
      >
        {t(lang, splitMessage)}
      </p>
    {/if}
    {#if formError !== null}
      <p
        data-record-error
        class="mb-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500"
        role="alert"
      >
        {formError}
      </p>
    {/if}
    {#if belowZero !== null}
      <p
        data-below-zero
        class="mb-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500"
        role="status"
      >
        {t(lang, "belowZeroNotice")
          .replace("{wallet}", slotLabel)
          .replace("{amount}", formatBaht(belowZero, true))}
      </p>
    {/if}
    {#if amountTooLarge || evaluatedBaht < 0 || (satangValue === 0 && !showNumpad)}
      <p data-amount-hint class="mb-2 text-center text-xs font-semibold text-[var(--text-muted)]">
        {t(
          lang,
          amountTooLarge
            ? "amountTooLarge"
            : evaluatedBaht < 0
              ? "amountNegative"
              : "amountNeeded",
        )}
      </p>
    {/if}
    <div class="flex gap-2">
      {#if editing && onDuplicate}
        <button
          type="button"
          data-record-duplicate
          onclick={requestDuplicate}
          class="flex-1 py-3.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] font-bold text-base active:opacity-75"
        >
          {t(lang, "duplicate")}
        </button>
      {:else if !editing}
        <button
          type="button"
          data-record-save-another
          onclick={() => submit(true)}
          disabled={!canSave}
          class="flex-1 py-3.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] font-bold text-base disabled:opacity-40 active:opacity-75"
        >
          {t(lang, "saveAndAddAnother")}
        </button>
      {/if}
      <button
        type="button"
        data-record-save
        onclick={() => submit()}
        disabled={!canSave}
        class="flex-1 py-3.5 rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-base shadow-lg disabled:opacity-40 active:bg-[var(--brand-deep)]"
      >
        {saving ? t(lang, "loading") : t(lang, "save")}
      </button>
    </div>
  </div>

  {#if showNumpad}
    <Numpad
      {lang}
      {satangValue}
      single
      onKey={tapKey}
      onInput={(value) => {
        replacing = false;
        expr = value;
      }}
      onDone={() => (showNumpad = false)}
    />
  {/if}

  {#if showLightbox && slipDataUrl}
    <SlipLightbox
      src={slipDataUrl}
      title={editing?.payeeRaw ?? "E-Slip"}
      onClose={() => (showLightbox = false)}
    />
  {/if}

  {#if photoViewerRow !== null && photoViewerRow.photoPath !== null}
    {@const viewerSrc = photoSrc(photoViewerRow.photoPath)}
    {#if viewerSrc !== null}
      <PhotoViewer
        src={viewerSrc}
        alt={rowPhotoAlt(photoViewerRow)}
        {lang}
        onClose={() => (photoViewerRow = null)}
        onReplace={() => {
          const row = photoViewerRow;
          photoViewerRow = null;
          if (row !== null) void pickRowPhoto(row);
        }}
        onRemove={() => {
          const row = photoViewerRow;
          photoViewerRow = null;
          if (row !== null) row.photoPath = null;
        }}
      />
    {/if}
  {/if}

  {#if leaveAsk}
    <!-- The leave prompt (#1285): above the sheet, over the whole screen. -->
    <div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-6" data-leave-backdrop>
      <div
        class="w-full max-w-sm rounded-2xl bg-[var(--bg-card)] p-5 shadow-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-dialog-title"
        data-leave-dialog
      >
        <h2 id="leave-dialog-title" class="text-base font-bold text-[var(--text-primary)]">
          {t(lang, editing ? "leaveTitleEdit" : "leaveTitleNew")}
        </h2>
        <div class="mt-4 flex flex-col gap-2">
          <button
            type="button"
            data-leave-keep
            onclick={() => (leaveAsk = false)}
            class="w-full rounded-full bg-[var(--brand)] px-4 py-3 text-sm font-bold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
          >
            {t(lang, "keepEditing")}
          </button>
          <button
            type="button"
            data-leave-discard
            onclick={discardAndLeave}
            class="w-full rounded-full px-4 py-3 text-sm font-bold text-rose-500 active:bg-rose-500/10"
          >
            {t(lang, "discard")}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>
