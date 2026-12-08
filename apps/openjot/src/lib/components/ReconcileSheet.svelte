<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import Numpad from "./Numpad.svelte";
  import PocketStyleFields from "./PocketStyleFields.svelte";
  import WalletPicker from "./WalletPicker.svelte";
  import { api } from "$lib/api";
  import { track } from "$lib/analytics";
  import { applyReconcileKey } from "$lib/amountInput";
  import {
    actualFromField,
    canSaveAmount,
    defaultOption,
    fieldComputed,
    padKeyTouches,
    reconcilePadValue,
  } from "$lib/reconcilePad";
  import { evalCalcExpression, formatBaht, todayYmd } from "$lib/format";
  import { pocketLook } from "$lib/pocketLook";
  import { isAccountNumberName, pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import {
    allocateReconcilePaybacks,
    paybackRemaining,
    paybackRowDisabled,
    paybacksArePartial,
    sortReconcileDebts,
    toggleReconcileDebt,
  } from "$lib/reconcilePaybacks";
  import { t } from "$lib/i18n";
  import { uuidV7 } from "$lib/uuid";
  import type {
    Account,
    BalanceResolution,
    Category,
    DebtItem,
    ReconcileGuess,
    WalletsPayload,
  } from "$lib/types";

  let {
    lang,
    accounts,
    wallets,
    categories,
    accountId,
    pocketId,
    onClose,
    onSaved,
    onChanged,
    onStale,
    session = undefined,
    backHandler = undefined,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    wallets: WalletsPayload | null;
    categories: Category[];
    accountId: string;
    pocketId: string | null;
    onClose: () => void;
    /** In session mode the sheet does not close; the session moves on (ADR 0021). */
    onSaved: (payload: WalletsPayload, outcome?: "updated" | "checked", adjustmentId?: string | null) => void;
    /** Reloads the wallet list after a rename or a removal, before the sheet closes. */
    onChanged: () => void | Promise<void>;
    /** Reloads the wallet list when a save is refused because the balance moved (ADR 0021). */
    onStale: () => void | Promise<void>;
    /** A balance session's step: its progress, its controls and what the session saved. */
    session?: {
      position: number;
      total: number;
      onSkip: () => void;
      onBack: (() => void) | null;
      onQuit: () => void;
      counterpartChecked: (accountId: string, pocketId: string | null) => boolean;
      counterpartAdjustments: (accountId: string, pocketId: string | null) => string[];
    };
    /** Lets Android's Back close the open pad before the session quits. */
    backHandler?: { current: (() => boolean) | null };
  } = $props();

  $effect(() => {
    if (!backHandler) return;
    backHandler.current = () => {
      if (showNumpad) {
        showNumpad = false;
        return true;
      }
      if (removeOpen) {
        removeOpen = false;
        return true;
      }
      return false;
    };
    return () => {
      backHandler.current = null;
    };
  });

  const wallet = $derived(wallets?.wallets.find((item) => item.account.id === accountId) ?? null);
  const account = $derived(wallet?.account ?? accounts.find((item) => item.id === accountId) ?? null);
  const pocket = $derived(pocketId === null ? null : (wallet?.pockets.find((item) => item.id === pocketId) ?? null));
  // A slip-made pocket stores its masked account number as its name (ADR 0018); it reads
  // as "Pocket N" here, and the edit form starts empty with that label as its placeholder.
  const pocketNumbers = $derived(pocketOrdinals(wallets?.wallets.flatMap((item) => item.pockets) ?? []));
  const pocketName = $derived(
    pocket === null ? "" : pocketLabel(pocket.name, pocketNumbers.get(pocket.id), lang),
  );
  const computed = $derived(pocket !== null ? pocket.balanceSatang : (wallet?.main.balanceSatang ?? null));
  const startComputed = untrack(() => computed);
  // A card's field is the amount owed, so it is the balance with its sign flipped (ADR 0020 section 5).
  const isCard = $derived(account?.kind === "card");
  const liveField = $derived(fieldComputed(computed, isCard));

  // A slot that has never been checked opens on 0 ฿: the display already reads 0, so the
  // check key must save it, and a first digit replaces the leading zero (`tapKey`) so typing
  // 5 gives 5, not 05. A checked slot opens on its old value with that value selected, so the
  // first digit replaces it (`applyReconcileKey`).
  const startValueText = untrack(() => (liveField === null ? "0" : String(liveField / 100)));
  let expr = $state<string>(startValueText);
  let replacing = $state<boolean>(startComputed !== null);
  // Until the person types, the pad follows the live balance and stays selected (#1338), so a
  // balance that moves while the sheet is open is what an untouched check confirms (ADR 0021).
  let touched = $state<boolean>(false);
  const liveValueText = $derived(liveField === null ? "0" : String(liveField / 100));
  $effect(() => {
    const next = reconcilePadValue(untrack(() => expr), touched, liveField);
    if (next === untrack(() => expr)) return;
    expr = next;
    replacing = true;
  });
  let showNumpad = $state<boolean>(true);
  let option = $state<"spending" | "income" | "transfer" | null>(null);
  let categoryId = $state<string | null>(null);
  let categoryPicked = $state<boolean>(false);
  // The grid of categories stays folded: the amount is the one thing to fill in first.
  let categoryOpen = $state<boolean>(false);
  // A card's income is a refund, which does not count as income (ADR 0020, the lead's choice 2).
  let countsAsIncome = $state<boolean>(untrack(() => account?.kind !== "card"));
  let counterpartAccountId = $state<string | null>(null);
  let counterpartPocketId = $state<string | null>(null);
  let counterpartPicked = $state<boolean>(false);
  let guess = $state<ReconcileGuess | null>(null);
  let saving = $state<boolean>(false);
  let submitError = $state<string | null>(null);
  // A sub-wallet's edit and removal live here, on its own update page. The main slot has
  // neither: "Remove wallet" stays on the wallet sheet.
  let editOpen = $state<boolean>(false);
  let editName = $state<string>("");
  let editIcon = $state<string>("wallet");
  let editColor = $state<string>("#FF4D94");
  let editError = $state<string | null>(null);
  let editing = $state<boolean>(false);
  let removeOpen = $state<boolean>(false);
  let removeError = $state<string | null>(null);
  let removing = $state<boolean>(false);

  // Asked once, when the sheet opens: the person can still change every selection.
  const startAccountId = untrack(() => accountId);
  const startPocketId = untrack(() => pocketId);
  void api
    .reconcileGuess(startAccountId, startPocketId)
    .then((value) => {
      guess = value;
    })
    .catch(() => {
      // Without a guess the sheet opens exactly as it did before.
    });

  const evaluatedBaht = $derived(evalCalcExpression(expr) ?? 0);
  // What the field shows, signed: a card's amount owed may be below 0 (a credit), and a
  // wallet's field is refused below 0 by canSave, so no clamp here.
  const fieldSatang = $derived(Math.round(evaluatedBaht * 100));
  // What the check sends: a card sends −owed, a wallet keeps today's clamp at 0.
  const actualSatang = $derived(actualFromField(fieldSatang, isCard));
  const diff = $derived(computed === null ? null : actualSatang - computed);
  const isFirstBalance = $derived(computed === null);

  // Money coming in can be someone paying a debt back; money going out can be the person
  // paying one back (ADR 0013, ADR 0015). The open debts load once per sheet, when a slot
  // with a known balance first shows a difference either way.
  let openDebts = $state<DebtItem[] | null>(null);
  let debtsRequested = false;
  let tickedDebtIds = $state<string[]>([]);
  let showAllPaybacks = $state(false);
  // The card opens closed: the person taps it when this balance settles a debt.
  let paybacksOpen = $state(false);

  $effect(() => {
    if (debtsRequested || isCard || computed === null || diff === null || diff === 0) return;
    debtsRequested = true;
    void api
      .listDebts("open")
      .then((list) => {
        openDebts = list;
      })
      .catch(() => {
        // Without the list the sheet explains the whole difference as before.
        openDebts = [];
      });
  });

  const differenceSize = $derived(diff === null ? 0 : Math.abs(diff));
  // A positive difference settles money owed to you; a negative one settles what you owe.
  const cardDebts = $derived(
    (openDebts ?? []).filter(
      (debt) => debt.direction === (diff !== null && diff < 0 ? "youOwe" : "owedToYou")
    )
  );
  const sortedDebts = $derived(
    openDebts === null ? [] : sortReconcileDebts(cardDebts, differenceSize)
  );
  // A card takes no paybacks: the engine refuses them there (ADR 0020 section 5).
  const paybacks = $derived(
    diff !== null && diff !== 0 && openDebts !== null && !isCard
      ? allocateReconcilePaybacks(cardDebts, tickedDebtIds, differenceSize)
      : []
  );
  /** What the ticked paybacks leave for the resolution to explain. */
  const remainingSatang = $derived(paybackRemaining(differenceSize, paybacks));
  // The sign of what is left decides whether the resolution adds or removes money.
  const explainSatang = $derived(
    diff === null ? null : diff > 0 ? remainingSatang : -remainingSatang
  );
  const showPaybacks = $derived(!isCard && diff !== null && diff > 0 && sortedDebts.length > 0);
  const showRepayments = $derived(!isCard && diff !== null && diff < 0 && sortedDebts.length > 0);
  const visibleDebts = $derived(
    showAllPaybacks ? sortedDebts : sortedDebts.slice(0, 6)
  );

  // The sign of what is left picks the kind; a tap can still pick the other one.
  const defaultKind = $derived(defaultOption(explainSatang, isCard));
  const effectiveOption = $derived(option ?? defaultKind);

  const allowedOption = $derived.by(() => {
    if (explainSatang === null || explainSatang === 0) return null;
    if (explainSatang < 0) {
      return effectiveOption === "spending" || effectiveOption === "transfer" ? effectiveOption : null;
    }
    return effectiveOption === "income" || effectiveOption === "transfer" ? effectiveOption : null;
  });

  const guessedCategoryId = $derived(
    effectiveOption === "income"
      ? (guess?.incomeCategoryId ?? null)
      : effectiveOption === "spending"
        ? (guess?.spendingCategoryId ?? null)
        : null
  );
  const shownCategoryId = $derived(categoryPicked ? categoryId : guessedCategoryId);
  const shownCounterpartAccountId = $derived(
    counterpartPicked ? counterpartAccountId : (guess?.counterpartAccountId ?? null)
  );
  const shownCounterpartPocketId = $derived(
    counterpartPicked ? counterpartPocketId : (guess?.counterpartPocketId ?? null)
  );

  const transferSameSlot = $derived(
    allowedOption === "transfer" &&
      shownCounterpartAccountId === accountId &&
      (shownCounterpartPocketId ?? null) === (pocketId ?? null)
  );

  const amountIsReal = $derived(expr.trim() !== "" && evalCalcExpression(expr) !== null);

  // In a session the first balance waits for a key the person pressed, so a stray tap cannot save 0.
  const canSave = $derived(
    !saving &&
      !(session !== undefined && isFirstBalance && !touched) &&
      canSaveAmount(fieldSatang, isCard) &&
      amountIsReal &&
      (explainSatang === null ||
        explainSatang === 0 ||
        (allowedOption !== null && !transferSameSlot))
  );

  const categoryKind = $derived(
    explainSatang !== null && explainSatang > 0 ? "income" : "spending"
  );
  const filteredCategories = $derived(categories.filter((category) => category.kind === categoryKind));
  /** The chosen or guessed category's name, for the folded category row. */
  const shownCategoryName = $derived.by(() => {
    const chosen = filteredCategories.find((category) => category.id === shownCategoryId);
    return chosen === undefined ? null : lang === "th" ? chosen.nameTh : chosen.nameEn;
  });

  /** What the check key will save, named for the line above the pad (ADR 0021). */
  const explainLabel = $derived.by(() => {
    if (explainSatang === 0) return t(lang, "paybackExplain");
    if (effectiveOption === "transfer") {
      const counterpart =
        shownCounterpartAccountId === null ? undefined : accounts.find((item) => item.id === shownCounterpartAccountId);
      if (counterpart === undefined) return t(lang, "outside");
      return lang === "th" ? counterpart.nameTh : counterpart.nameEn;
    }
    // A card's decrease is money it gets back, not income (ADR 0020, the lead's choice 2).
    if (effectiveOption === "income" && isCard) return t(lang, "refund");
    return effectiveOption === "income" ? t(lang, "income") : t(lang, "spending");
  });

  const saveLabel = $derived(
    isFirstBalance
      ? t(lang, "save")
      : diff === 0
        ? t(lang, "markAsChecked")
        : t(lang, "save")
  );

  const slotLabel = $derived(
    account === null
      ? ""
      : `${account.nameEn}${pocket !== null ? ` · ${pocketName}` : ` · ${t(lang, isCard ? "amountOwed" : "main")}`}`
  );

  function tapKey(key: string) {
    if (key === "=") {
      const value = evalCalcExpression(expr);
      if (value !== null) expr = String(value);
      replacing = false;
      showNumpad = false;
      return;
    }
    const next = applyReconcileKey(expr, key, replacing);
    expr = next.expr;
    replacing = next.replacing;
  }

  /** Opening the pad on an untouched old value selects it again, so the next digit replaces it. */
  function toggleNumpad() {
    if (!showNumpad && computed !== null && expr === liveValueText) replacing = true;
    showNumpad = !showNumpad;
  }

  function messageFor(error: unknown): string {
    const code = String(error);
    if (code.includes("negative_balance")) return t(lang, "negativeBalance");
    if (code.includes("balance_changed")) return t(lang, "balanceChanged");
    if (code.includes("resolution_required")) return t(lang, "resolutionRequired");
    if (code.includes("resolution_kind_invalid")) return t(lang, "resolutionKindInvalid");
    if (code.includes("transfer_same_slot")) return t(lang, "transferSameSlot");
    if (code.includes("unknown_account")) return t(lang, "unknownAccount");
    if (code.includes("unknown_pocket")) return t(lang, "unknownPocket");
    if (code.includes("pocket_not_empty")) return t(lang, "pocketNotEmpty");
    if (code.includes("pocket_has_scheduled")) return t(lang, "pocketHasScheduled");
    if (code.includes("main_unchecked")) return t(lang, "mainUnchecked");
    if (code.includes("pocket_name_taken")) return t(lang, "pocketNameTaken");
    if (code.includes("pocket_name_invalid")) return t(lang, "pocketNameInvalid");
    if (code.includes("paybacks_exceed_difference")) return t(lang, "paybackFailed");
    if (code.includes("invalid_payback")) return t(lang, "paybackFailed");
    if (code.includes("unknown_debt")) return t(lang, "paybackFailed");
    return t(lang, "error");
  }

  const removeMoveToMain = $derived(
    pocket !== null && pocket.balanceSatang !== null && pocket.balanceSatang !== 0
  );
  const removeMessage = $derived.by(() => {
    if (pocket === null) return "";
    return removeMoveToMain
      ? t(lang, "removePocketMoveConfirm")
          .replace("{amount}", formatBaht(pocket.balanceSatang ?? 0, true))
          .replace("{pocket}", pocketName)
      : t(lang, "removePocketConfirm").replace("{pocket}", pocketName);
  });

  function openEdit() {
    // The pad would cover the form's Save, and its check key saves the balance instead.
    showNumpad = false;
    if (pocket === null) return;
    const look = pocketLook(pocket, account);
    // A masked account number is not something to edit: show an empty field with the
    // computed "Pocket N" as its placeholder, and keep the stored name on an empty save.
    editName = isAccountNumberName(pocket.name) ? "" : pocket.name;
    editIcon = look.icon;
    editColor = look.color;
    editError = null;
    editOpen = true;
  }

  async function submitEdit() {
    if (pocket === null || editing) return;
    const typed = editName.trim();
    const name = typed === "" ? pocket.name : typed;
    if ([...name].length < 1 || [...name].length > 40) {
      editError = t(lang, "pocketNameInvalid");
      return;
    }
    editing = true;
    editError = null;
    try {
      await api.updatePocket(pocket.id, name, editIcon, editColor);
      await onChanged();
      onClose();
    } catch (error) {
      editError = messageFor(error);
      editing = false;
    }
  }

  function openRemove() {
    showNumpad = false;
    if (pocket === null) return;
    removeError = null;
    removeOpen = true;
  }

  async function runRemove() {
    if (pocket === null || removing) return;
    removing = true;
    removeError = null;
    try {
      await api.removePocket(pocket.id, removeMoveToMain);
      await onChanged();
      onClose();
    } catch (error) {
      removeError = messageFor(error);
      removing = false;
    }
  }

  function resolution(): BalanceResolution | null {
    if (explainSatang === null || explainSatang === 0 || allowedOption === null) return null;
    const kind = allowedOption;
    return {
      kind,
      categoryId: kind === "transfer" ? null : shownCategoryId,
      countsAsIncome: kind === "income" ? countsAsIncome : true,
      counterpartAccountId: kind === "transfer" ? shownCounterpartAccountId : null,
      counterpartPocketId: kind === "transfer" ? shownCounterpartPocketId : null,
      note: t(lang, "balanceAdjustment"),
    };
  }

  /** What each ticked debt actually takes from the difference, by debt id. */
  const allocatedById = $derived(
    new Map(paybacks.map((payback) => [payback.debtId, payback.amountSatang]))
  );
  /** Ticked ids that still take money: a tick left with nothing to pay reads as unticked. */
  const paidDebtIds = $derived(paybacks.map((payback) => payback.debtId));

  /** The closed card's one line: who owes how much, or what the ticks pay back. */
  const paybacksSummary = $derived.by(() => {
    if (allocatedById.size > 0) {
      let paid = 0;
      for (const amount of allocatedById.values()) paid += amount;
      return t(lang, "paidBackAmount").replace("{amount}", formatBaht(paid, true));
    }
    const people = new Map<string, { name: string; outstanding: number }>();
    for (const debt of sortedDebts) {
      const person = people.get(debt.personId);
      if (person === undefined) {
        people.set(debt.personId, { name: debt.personName, outstanding: debt.outstandingSatang });
      } else {
        person.outstanding += debt.outstandingSatang;
      }
    }
    const owesYou = diff === null || diff >= 0;
    if (people.size === 1) {
      const person = [...people.values()][0];
      return t(lang, owesYou ? "owes" : "youOwe")
        .replace("{name}", person.name)
        .replace("{amount}", formatBaht(person.outstanding, true));
    }
    let outstanding = 0;
    for (const person of people.values()) outstanding += person.outstanding;
    return t(lang, owesYou ? "peopleOwe" : "youOwePeople")
      .replace("{n}", String(people.size))
      .replace("{amount}", formatBaht(outstanding, true));
  });

  /** Ticks or unticks one debt; the allocation is recomputed in tick order. */
  function togglePayback(debt: DebtItem) {
    if (paybackRowDisabled(debt.id, paidDebtIds, remainingSatang)) return;
    if (allocatedById.has(debt.id)) {
      tickedDebtIds = tickedDebtIds.filter((id) => id !== debt.id);
      return;
    }
    // A stale tick (the amount was lowered after it) goes back to the end of the order.
    tickedDebtIds = toggleReconcileDebt(
      tickedDebtIds.filter((id) => id !== debt.id),
      debt.id
    );
  }

  async function save() {
    if (!canSave) return;
    saving = true;
    submitError = null;
    const explained = resolution();
    // A spending or income step names its record, so a later transfer can shrink it (ADR 0021).
    const adjustmentId =
      session !== undefined && (explained?.kind === "spending" || explained?.kind === "income")
        ? uuidV7()
        : null;
    const counterpartAccount = explained?.kind === "transfer" ? shownCounterpartAccountId : null;
    const counterpartSlotPocket = shownCounterpartPocketId;
    const counterpartConfirmed =
      session !== undefined && counterpartAccount !== null
        ? session.counterpartChecked(counterpartAccount, counterpartSlotPocket)
        : false;
    try {
      const sentPaybacks = diff !== null && diff !== 0 ? paybacks : [];
      const next = await api.reconcileBalance({
        accountId,
        pocketId,
        actualSatang,
        localDate: todayYmd(),
        resolution: explained,
        ...(computed !== null ? { expectedSatang: computed } : {}),
        ...(sentPaybacks.length > 0 ? { paybacks: sentPaybacks } : {}),
        ...(session !== undefined ? { adjustmentId } : {}),
        ...(counterpartConfirmed && counterpartAccount !== null
          ? {
              counterpartAlreadyChecked: true,
              counterpartAdjustmentIds: session?.counterpartAdjustments(counterpartAccount, counterpartSlotPocket) ?? [],
            }
          : {}),
      });
      if (sentPaybacks.length > 0) {
        track("debt_paid_back", {
          via: "wallet",
          partial: openDebts !== null && paybacksArePartial(cardDebts, sentPaybacks),
        });
      }
      if (session !== undefined) {
        onSaved(next, diff === 0 ? "checked" : "updated", adjustmentId);
      } else {
        onSaved(next);
        onClose();
      }
    } catch (error) {
      submitError = messageFor(error);
      saving = false;
      if (String(error).includes("balance_changed")) void onStale();
    }
  }
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain">
  <header
    class="text-white px-3 pb-0 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    {#if session === undefined}
      <button
        type="button"
        onclick={onClose}
        class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
        aria-label={t(lang, "close")}
      >
        <Icon name="x" class="size-6" />
      </button>
    {:else if session.onBack !== null}
      <button
        type="button"
        data-session-back
        onclick={session.onBack}
        disabled={saving}
        class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15 disabled:opacity-40"
      >
        ‹ {t(lang, "back")}
      </button>
    {:else}
      <div class="size-10"></div>
    {/if}
    <div class="min-w-0 text-center">
      <div class="truncate text-sm font-extrabold">{t(lang, isCard ? "updateAmountOwed" : "updateBalance")}</div>
      <div class="truncate text-[11px] font-semibold text-white/85">{slotLabel}</div>
      {#if session !== undefined}
        <div class="mx-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-white/30">
          <div class="h-full rounded-full bg-white" style="width: {(session.position / session.total) * 100}%"></div>
        </div>
        <div class="text-[11px] font-semibold text-white/85">
          {t(lang, "sessionStepOf").replace("{n}", String(session.position)).replace("{total}", String(session.total))}
        </div>
      {/if}
    </div>
    {#if session === undefined}
      <div class="size-10"></div>
    {:else}
      <div class="flex items-center gap-1">
        <button
          type="button"
          data-session-skip
          onclick={session.onSkip}
          disabled={saving}
          class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15 disabled:opacity-40"
        >
          {t(lang, "skip")}
        </button>
        <button
          type="button"
          data-session-quit
          onclick={session.onQuit}
          class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
          aria-label={t(lang, "close")}
        >
          <Icon name="x" class="size-6" />
        </button>
      </div>
    {/if}
  </header>

  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
    <!-- The amount comes first and looks like the field it is: the pad opens under it. -->
    <button
      type="button"
      data-reconcile-amount
      onclick={toggleNumpad}
      class="w-full rounded-2xl border-2 bg-[var(--bg-input)] p-4 text-left transition-colors {showNumpad
        ? 'border-[var(--brand)]'
        : 'border-[var(--border-strong)]'}"
    >
      <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{t(lang, isCard ? "amountOwed" : "actualBalance")}</div>
      <div class="mt-1 flex items-center gap-1.5">
        <span
          data-reconcile-selected={replacing ? "" : undefined}
          class="rounded-lg text-4xl font-extrabold tracking-tight text-[var(--text-primary)] {replacing
            ? 'bg-[var(--brand-border)] px-1'
            : ''}"
        >
          {formatBaht(fieldSatang)}
        </span>
        {#if showNumpad}
          <span
            data-reconcile-caret
            class="h-8 w-0.5 bg-[var(--brand)] animate-pulse motion-reduce:animate-none"
          ></span>
        {/if}
        <span class="text-2xl font-bold text-[var(--text-muted)]">฿</span>
        {#if !showNumpad}
          <Icon name="pen-line" class="ml-auto size-5 shrink-0 text-[var(--text-muted)]" />
        {/if}
      </div>
      <div class="mt-1 text-xs text-[var(--text-muted)]">
        {#if computed !== null}
          {t(lang, "appSays").replace("{amount}", formatBaht(liveField ?? 0, true))}
        {:else}
          {t(lang, "firstBalanceHint")}
        {/if}
      </div>
    </button>

    {#if diff !== null}
      <div class="flex min-h-8 items-center gap-1.5 px-1">
        <span class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "difference")}</span>
        {#if diff === 0}
          <span class="text-sm font-bold text-[var(--text-muted)]">{t(lang, "matchesApp")}</span>
        {:else if isCard}
          <!-- The card's difference is the change in what it owes: owing more is the spending colour. -->
          <span class="text-sm font-extrabold {diff > 0 ? 'text-emerald-500' : 'text-rose-500'}">
            {diff < 0 ? "↑" : "↓"} {t(lang, "owed")} {diff < 0 ? "+" : "-"}{formatBaht(Math.abs(diff), true)}
          </span>
        {:else}
          <span class="text-sm font-extrabold {diff > 0 ? 'text-emerald-500' : 'text-rose-500'}">
            {diff > 0 ? "↑" : "↓"} {formatBaht(Math.abs(diff), true)}
          </span>
        {/if}
      </div>
    {/if}

    <!-- Right under the difference, so a refusal stays in view above the open pad (ADR 0021). -->
    {#if submitError}
      <p class="px-1 text-sm font-semibold text-rose-500" role="status">{submitError}</p>
    {/if}

    {#snippet debtSettleCard(kind: "payback" | "repay", title: string)}
      <div
        data-reconcile-paybacks={kind === "payback" ? "" : undefined}
        data-reconcile-repays={kind === "repay" ? "" : undefined}
        data-covered={remainingSatang === 0 ? "true" : undefined}
        class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs"
      >
        <button
          type="button"
          data-reconcile-paybacks-toggle={kind === "payback" ? "" : undefined}
          data-reconcile-repays-toggle={kind === "repay" ? "" : undefined}
          aria-expanded={paybacksOpen ? "true" : "false"}
          onclick={() => (paybacksOpen = !paybacksOpen)}
          class="flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left active:bg-[var(--bg-card-sub)]"
        >
          <span class="shrink-0 text-sm font-bold text-[var(--text-primary)]">{title}</span>
          <span class="ml-auto truncate text-xs font-semibold text-[var(--text-muted)]">{paybacksSummary}</span>
          <Icon
            name="chevron-down"
            class="size-4 shrink-0 transition-transform {paybacksOpen ? 'rotate-180' : ''}"
          />
        </button>
        {#if paybacksOpen}
          <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
            {#each visibleDebts as debt (debt.id)}
              {@const allocated = allocatedById.get(debt.id) ?? 0}
              {@const disabled = paybackRowDisabled(debt.id, paidDebtIds, remainingSatang)}
              <label
                data-payback-row={debt.id}
                class="flex min-h-11 items-center gap-3 px-4 py-2.5 {disabled ? 'opacity-50' : ''}"
              >
                <input
                  type="checkbox"
                  data-payback-checkbox={debt.id}
                  class="size-5 shrink-0 accent-[var(--brand)]"
                  checked={allocated > 0}
                  {disabled}
                  onchange={() => togglePayback(debt)}
                />
                <div class="min-w-0 flex-1">
                  <div class="text-sm font-semibold text-[var(--text-primary)]">{debt.personName}</div>
                  {#if debt.record.payeeRaw || debt.record.note}
                    <div class="truncate text-xs text-[var(--text-muted)]">
                      {debt.record.payeeRaw || debt.record.note}
                    </div>
                  {/if}
                </div>
                <!-- A ticked debt shows what this balance settles of it, and of how much. -->
                <div class="flex shrink-0 flex-col items-end">
                  <span class="text-sm font-bold text-[var(--text-primary)]">
                    {formatBaht(allocated > 0 ? allocated : debt.outstandingSatang, true)}
                  </span>
                  {#if allocated > 0 && allocated < debt.outstandingSatang}
                    <span class="text-[11px] text-[var(--text-muted)]" data-payback-of>
                      {t(lang, "ofAmount").replace("{amount}", formatBaht(debt.outstandingSatang, true))}
                    </span>
                  {/if}
                </div>
              </label>
            {/each}
          </div>
          {#if sortedDebts.length > 6 && !showAllPaybacks}
            <button
              type="button"
              data-payback-show-all
              onclick={() => (showAllPaybacks = true)}
              class="min-h-11 w-full border-t border-[var(--border-subtle)] px-4 py-2.5 text-sm font-bold text-[var(--brand-text)] active:bg-[var(--bg-card-sub)]"
            >
              {t(lang, "showAll")}
            </button>
          {/if}
          {#if paybacks.length > 0 && remainingSatang > 0}
            <p
              data-reconcile-left
              class="border-t border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-muted)]"
            >
              {t(lang, "leftToExplain").replace("{amount}", formatBaht(remainingSatang, true))}
            </p>
          {/if}
        {/if}
      </div>
    {/snippet}

    {#if showPaybacks}
      <!-- A positive difference can be someone paying a debt back; only the rest then
           needs an explanation. Unticked rows wait once the difference is covered. -->
      {@render debtSettleCard("payback", t(lang, "paidBackQuestion"))}
    {/if}

    {#if showRepayments}
      <!-- A negative difference can be the person paying a debt back; the same ticks settle
           borrowed debts, and only the rest then needs an explanation. -->
      {@render debtSettleCard("repay", t(lang, "paidSomeoneBackQuestion"))}
    {/if}

    {#if explainSatang !== null && explainSatang !== 0 && !(session !== undefined && showNumpad)}
      <div class="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-1.5 shadow-xs">
        {#if explainSatang < 0}
          <button
            type="button"
            data-reconcile-option="spending"
            onclick={() => {
              option = "spending";
              categoryPicked = false;
              categoryId = null;
            }}
            class="rounded-xl py-2.5 text-sm font-bold transition-colors {allowedOption === 'spending'
              ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'text-[var(--text-secondary)]'}"
          >
            {t(lang, "spending")}
          </button>
          <button
            type="button"
            data-reconcile-option="transfer"
            onclick={() => (option = "transfer")}
            class="rounded-xl py-2.5 text-sm font-bold transition-colors {allowedOption === 'transfer'
              ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'text-[var(--text-secondary)]'}"
          >
            {t(lang, "transferOut")}
          </button>
        {:else}
          <button
            type="button"
            data-reconcile-option="income"
            onclick={() => {
              option = "income";
              categoryPicked = false;
              categoryId = null;
            }}
            class="rounded-xl py-2.5 text-sm font-bold transition-colors {allowedOption === 'income'
              ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'text-[var(--text-secondary)]'}"
          >
            {t(lang, isCard ? "refund" : "income")}
          </button>
          <button
            type="button"
            data-reconcile-option="transfer"
            onclick={() => (option = "transfer")}
            class="rounded-xl py-2.5 text-sm font-bold transition-colors {allowedOption === 'transfer'
              ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'text-[var(--text-secondary)]'}"
          >
            {t(lang, "transferIn")}
          </button>
        {/if}
      </div>

      {#if allowedOption === "spending" || allowedOption === "income"}
        <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
          <button
            type="button"
            data-reconcile-category-toggle
            aria-expanded={categoryOpen ? "true" : "false"}
            onclick={() => (categoryOpen = !categoryOpen)}
            class="flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left active:bg-[var(--bg-card-sub)]"
          >
            <span class="shrink-0 text-sm font-bold text-[var(--text-primary)]">{t(lang, "category")}</span>
            <span class="ml-auto truncate text-xs font-semibold text-[var(--text-muted)]">
              {shownCategoryName ?? t(lang, "optional")}
            </span>
            <Icon
              name="chevron-down"
              class="size-4 shrink-0 transition-transform {categoryOpen ? 'rotate-180' : ''}"
            />
          </button>
          {#if categoryOpen}
            <div class="grid grid-cols-4 gap-2 p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)]">
              {#each filteredCategories as category}
                <button
                  type="button"
                  data-reconcile-category={category.id}
                  onclick={() => {
                    categoryPicked = true;
                    categoryId = shownCategoryId === category.id ? null : category.id;
                  }}
                  class="flex flex-col items-center gap-1.5 p-2 rounded-xl transition-colors {shownCategoryId === category.id
                    ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                    : 'hover:bg-black/5'}"
                >
                  <CategoryIcon icon={category.icon} color={category.color} size="sm" />
                  <span class="text-[11px] leading-tight text-center text-[var(--text-primary)] line-clamp-2">
                    {lang === "th" ? category.nameTh : category.nameEn}
                  </span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if allowedOption === "income"}
        <label class="flex min-h-11 items-center justify-between gap-3 px-1 py-2">
          <div class="min-w-0">
            <div class="text-sm font-semibold text-[var(--text-primary)]">{t(lang, "countAsIncome")}</div>
            <div class="text-xs text-[var(--text-muted)]">{t(lang, "countAsIncomeHint")}</div>
          </div>
          <input
            type="checkbox"
            bind:checked={countsAsIncome}
            class="size-5 shrink-0 accent-[var(--brand)]"
          />
        </label>
      {/if}

      {#if allowedOption === "transfer"}
        <WalletPicker
          {lang}
          {accounts}
          {wallets}
          label={explainSatang < 0 ? t(lang, "to") : t(lang, "from")}
          accountId={shownCounterpartAccountId}
          pocketId={shownCounterpartPocketId}
          includeNone
          noneLabel={t(lang, "outside")}
          onChange={(nextAccountId, nextPocketId) => {
            counterpartPicked = true;
            counterpartAccountId = nextAccountId;
            counterpartPocketId = nextPocketId;
          }}
        />
        {#if transferSameSlot}
          <p class="px-1 text-xs font-semibold text-rose-500">{t(lang, "pickDifferentWallet")}</p>
        {/if}
      {/if}
    {/if}

    {#if pocket !== null && session === undefined}
      <!-- A sub-wallet's own page: edit its name, icon and colour here, or remove it with the
           same confirm the wallet sheet used, including moving a non-zero balance to Main. -->
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
        <button
          type="button"
          data-reconcile-edit
          onclick={openEdit}
          class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
        >
          <span class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Icon name="pen-line" class="size-4 text-[var(--brand)]" />
            {t(lang, "edit")}
          </span>
          <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
        </button>
        <button
          type="button"
          data-reconcile-remove
          onclick={openRemove}
          class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
        >
          <span class="flex items-center gap-2 text-sm font-semibold text-rose-500">
            <Icon name="trash" class="size-4" />
            {t(lang, "removePocketAction")}
          </span>
          <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
        </button>
      </div>

      {#if editOpen}
        <form
          class="rounded-2xl border border-[var(--brand-border)] bg-[var(--bg-card)] p-3 space-y-2 shadow-xs"
          onsubmit={(event) => {
            event.preventDefault();
            void submitEdit();
          }}
        >
          <label class="block text-xs font-bold text-[var(--text-primary)]" for="reconcile-pocket-name">
            {t(lang, "editPocket")}
          </label>
          <input
            id="reconcile-pocket-name"
            data-reconcile-edit-input
            type="text"
            maxlength="40"
            bind:value={editName}
            oninput={() => (editError = null)}
            placeholder={pocket !== null && isAccountNumberName(pocket.name)
              ? pocketName
              : t(lang, "pocketNamePlaceholder")}
            class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
          <PocketStyleFields {lang} bind:icon={editIcon} bind:color={editColor} />
          {#if editError}
            <p class="text-xs font-semibold text-rose-500">{editError}</p>
          {/if}
          <div class="flex gap-2">
            <button
              type="button"
              onclick={() => (editOpen = false)}
              class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2 text-sm font-bold text-[var(--text-secondary)]"
            >
              {t(lang, "cancel")}
            </button>
            <button
              type="submit"
              data-reconcile-edit-save
              disabled={editing}
              class="flex-1 rounded-xl bg-[var(--brand)] py-2 text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-60"
            >
              {editing ? t(lang, "loading") : t(lang, "save")}
            </button>
          </div>
        </form>
      {/if}
    {/if}
  </div>

  {#if session !== undefined && showNumpad && diff !== null && diff !== 0}
    <button
      type="button"
      data-session-explain
      onclick={() => (showNumpad = false)}
      class="mx-4 mb-2 flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-left text-sm font-bold text-[var(--text-primary)] shadow-xs"
    >
      <span class="truncate">
        <!-- A card reads as the change in what it owes, as the difference line above does (ADR 0020). -->
        {#if isCard}{diff < 0 ? "↑" : "↓"} {t(lang, "owed")} {diff < 0 ? "+" : "-"}{formatBaht(Math.abs(diff), true)}{:else}{diff > 0 ? "↑" : "↓"} {formatBaht(Math.abs(diff), true)}{/if} · {explainLabel}{explainSatang !== 0 &&
        effectiveOption !== "transfer" &&
        shownCategoryName !== null
          ? ` · ${shownCategoryName}`
          : ""}
      </span>
    </button>
  {/if}

  {#if showNumpad}
    <Numpad
      {lang}
      satangValue={fieldSatang}
      {saving}
      allowZero
      allowNegative={isCard}
      submitDisabled={!canSave}
      onKey={(key) => {
        if (padKeyTouches(key)) touched = true;
        tapKey(key);
      }}
      onInput={(value) => {
        touched = true;
        expr = value;
        replacing = false;
      }}
      onDone={() => (showNumpad = false)}
      onSubmit={save}
    />
  {:else}
    <div
      class="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0"
      style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
    >
      {#if diff === 0}
        <p data-balance-matches-hint class="mb-2 text-center text-xs text-[var(--text-muted)]">
          {t(lang, "balanceMatchesHint")}
        </p>
      {/if}
      <button
        type="button"
        onclick={save}
        disabled={!canSave}
        class="w-full py-3.5 rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-base shadow-lg disabled:opacity-40 active:bg-[var(--brand-deep)]"
      >
        {saving ? t(lang, "loading") : saveLabel}
      </button>
    </div>
  {/if}
</div>

{#if removeOpen && pocket !== null}
  <div
    class="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 px-4 pb-6 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="pocket-remove-title"
    data-reconcile-remove-confirm
  >
    <div class="w-full max-w-md rounded-3xl bg-[var(--bg-card)] p-5 shadow-2xl">
      <p id="pocket-remove-title" class="text-base font-extrabold text-[var(--text-primary)]">
        {t(lang, "removePocketAction")}
      </p>
      <p class="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{removeMessage}</p>
      {#if removeError}
        <p class="mt-2 text-sm font-semibold text-rose-500" role="status">{removeError}</p>
      {/if}
      <div class="mt-4 flex gap-2">
        <button
          type="button"
          onclick={() => (removeOpen = false)}
          class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-secondary)]"
        >
          {t(lang, "cancel")}
        </button>
        <button
          type="button"
          data-reconcile-remove-confirm-button
          onclick={runRemove}
          disabled={removing}
          class="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {removing ? t(lang, "loading") : t(lang, "remove")}
        </button>
      </div>
    </div>
  </div>
{/if}
