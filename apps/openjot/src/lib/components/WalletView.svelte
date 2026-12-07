<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import HoldingAvatar from "./HoldingAvatar.svelte";
  import HoldingSheet from "./HoldingSheet.svelte";
  import MooMascot from "./MooMascot.svelte";
  import PeekRobot from "./PeekRobot.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import WalletSheet from "./WalletSheet.svelte";
  import ReconcileSheet from "./ReconcileSheet.svelte";
  import BalanceSession from "./BalanceSession.svelte";
  import SplitActionButton from "./SplitActionButton.svelte";
  import { api } from "$lib/api";
  import { formatBaht, formatCardBaht } from "$lib/format";
  import { INVEST_APPS } from "$lib/investApps";
  import { pocketLook } from "$lib/pocketLook";
  import { pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import { t } from "$lib/i18n";
  import { heroSplit } from "$lib/walletTotals";
  import {
    heroAction,
    loadSession,
    saveSession,
    sessionItems,
    startSession,
    type BalanceSession as SessionState,
  } from "$lib/balanceSession";
  import {
    WALLET_SORT_MODES,
    loadWalletOrder,
    loadWalletSortMode,
    moveWalletOrder,
    saveWalletOrder,
    saveWalletSortMode,
    sortWallets,
    type WalletSortMode,
  } from "$lib/walletSort";
  import type {
    Account,
    Category,
    HoldingItem,
    RecordSheetPreset,
    WalletItem,
    WalletsPayload,
  } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    refreshToken = 0,
    backHandler = undefined,
    onAddRecord,
    onAccountsChanged = undefined,
    reopenSession = false,
    onSessionReopened = undefined,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    refreshToken?: number;
    /** Lets the page close this tab's panels with Android's Back button. */
    backHandler?: { current: (() => boolean) | null };
    onAddRecord: (preset: RecordSheetPreset) => void;
    /** A holding enabled or hid an investment app, so the page's account lists reload. */
    onAccountsChanged?: () => void;
    /** The page asks for the stored session to open, as Continue does, once the wallets load. */
    reopenSession?: boolean;
    onSessionReopened?: () => void;
  } = $props();

  let payload = $state<WalletsPayload | null>(null);
  // The holding sheet's remove confirm, bound so Android's Back closes it before the sheet.
  let holdingConfirmOpen = $state<boolean>(false);
  let loadFailed = $state<boolean>(false);
  let detailId = $state<string | null>(null);
  let reconcile = $state<{
    accountId: string;
    pocketId: string | null;
    computed: number | null;
  } | null>(null);
  let holdingSheet = $state<{ accountId: string; holdingId: string | null } | null>(null);
  // A balance session (ADR 0021) is walked over this tab; its controller keeps the live copy.
  let session = $state<SessionState | null>(null);
  let storedSession = $state<SessionState | null>(loadSession(new Date()));
  let sessionNotice = $state<string | null>(null);
  const sessionBack: { current: (() => boolean) | null } = { current: null };
  let showAddWallet = $state<boolean>(false);
  let addSearch = $state<string>("");
  let fabMenuOpen = $state<boolean>(false);
  let sheetMenuOpen = $state<boolean>(false);
  // The list's order is the person's own setting: a mode and, for Custom, the ids in order.
  // Both load once on mount; the app has no SSR, so storage is there from the first render.
  let sortMode = $state<WalletSortMode>(loadWalletSortMode());
  let customOrder = $state<string[]>(loadWalletOrder());
  let sortMenuOpen = $state<boolean>(false);
  let reordering = $state<boolean>(false);

  // The labels the sort control and its menu show for each mode.
  const SORT_LABELS = {
    balance_desc: "walletSortBalanceDesc",
    balance_asc: "walletSortBalanceAsc",
    name: "walletSortName",
    custom: "walletSortCustom",
  } as const;

  const wallets = $derived(payload?.wallets ?? []);
  const sortedWallets = $derived(sortWallets(wallets, sortMode, customOrder, lang));
  const sortLabel = $derived(t(lang, SORT_LABELS[sortMode]));
  // A slip-made pocket keeps its masked account-number name in storage (ADR 0018);
  // number every pocket once so a masked one reads as "Pocket N".
  const pocketNumbers = $derived(pocketOrdinals(wallets.flatMap((wallet) => wallet.pockets)));
  const detailWallet = $derived(
    detailId === null ? null : (wallets.find((wallet) => wallet.account.id === detailId) ?? null)
  );
  const unsetCount = $derived(payload?.unsetCount ?? 0);
  const sessionItemsNow = $derived(
    payload === null ? [] : sessionItems(payload, { mode: sortMode, customOrder, lang }, new Date()),
  );
  const hero = $derived(heroAction(sessionItemsNow, storedSession));

  function openSession() {
    if (payload === null) return;
    // Read the stored session now, not the copy from mount: yesterday's must never be continued.
    const stored = loadSession(new Date());
    storedSession = stored;
    const next = stored ?? startSession(sessionItemsNow, payload, new Date());
    saveSession(next);
    session = next;
    sessionNotice = null;
  }

  $effect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") storedSession = loadSession(new Date());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  });

  function leaveSession(notice: string | null) {
    session = null;
    storedSession = loadSession(new Date());
    sessionNotice = notice;
  }

  // The add-wallet picker's two sections, filtered by the search box. Investment apps keep
  // the registry's order rather than the payload's.
  const available = $derived(payload?.availableAccounts ?? []);
  const matches = $derived.by(() => {
    const needle = addSearch.trim().toLowerCase();
    if (needle === "") return available;
    return available.filter(
      (account) =>
        account.nameEn.toLowerCase().includes(needle) ||
        account.nameTh.toLowerCase().includes(needle)
    );
  });
  // Cards keep out of the bank grid and sit in their own group under it (ADR 0020 section 1).
  const availableBanks = $derived(
    matches.filter((account) => account.kind !== "invest" && account.kind !== "card")
  );
  const availableCards = $derived(matches.filter((account) => account.kind === "card"));
  const availableInvest = $derived(
    matches
      .filter((account) => account.kind === "invest")
      .sort(
        (left, right) =>
          INVEST_APPS.findIndex((app) => app.id === left.id) -
          INVEST_APPS.findIndex((app) => app.id === right.id)
      )
  );

  // The header's split of Total assets into cash and investments (walletTotals.ts).
  const split = $derived(heroSplit(payload));

  const holdingAccount = $derived.by(() => {
    const open = holdingSheet;
    if (open === null) return null;
    return (
      wallets.find((wallet) => wallet.account.id === open.accountId)?.account ??
      available.find((account) => account.id === open.accountId) ??
      accounts.find((account) => account.id === open.accountId) ??
      null
    );
  });
  const editedHolding = $derived.by(() => {
    const open = holdingSheet;
    if (open === null || open.holdingId === null) return null;
    return (
      wallets
        .find((wallet) => wallet.account.id === open.accountId)
        ?.holdings.find((holding) => holding.id === open.holdingId) ?? null
    );
  });

  async function load() {
    try {
      payload = await api.getWallets();
      loadFailed = false;
    } catch {
      loadFailed = true;
    }
  }

  $effect(() => {
    void refreshToken;
    void load();
  });

  $effect(() => {
    if (!reopenSession || payload === null) return;
    untrack(() => {
      // The stored session can be gone or stale by now; a reopen never starts a new one.
      if (loadSession(new Date()) !== null) openSession();
      onSessionReopened?.();
    });
  });

  // Removing a wallet's last holding can take the wallet off the list; close its sheet with
  // it, so the add button comes back.
  $effect(() => {
    if (detailId !== null && payload !== null && !payload.wallets.some((item) => item.account.id === detailId)) {
      detailId = null;
      sheetMenuOpen = false;
    }
  });

  $effect(() => {
    if (!backHandler) return;
    backHandler.current = () => {
      if (session !== null) return sessionBack.current?.() ?? false;
      if (sortMenuOpen) {
        sortMenuOpen = false;
        return true;
      }
      if (reordering) {
        reordering = false;
        return true;
      }
      if (holdingConfirmOpen) {
        holdingConfirmOpen = false;
        return true;
      }
      if (holdingSheet !== null) {
        holdingSheet = null;
        return true;
      }
      if (fabMenuOpen) {
        fabMenuOpen = false;
        return true;
      }
      if (reconcile !== null) {
        reconcile = null;
        return true;
      }
      if (showAddWallet) {
        showAddWallet = false;
        return true;
      }
      if (sheetMenuOpen) {
        sheetMenuOpen = false;
        return true;
      }
      if (detailId !== null) {
        detailId = null;
        return true;
      }
      return false;
    };
    return () => {
      backHandler.current = null;
    };
  });

  function slotComputed(accountId: string, pocketId: string | null): number | null {
    const wallet = wallets.find((item) => item.account.id === accountId);
    if (!wallet) return null;
    if (pocketId === null) return wallet.main.balanceSatang;
    return wallet.pockets.find((pocket) => pocket.id === pocketId)?.balanceSatang ?? null;
  }

  // The sheets stack explicitly: `reconcile` opens over the wallet sheet (`detailId`), so
  // closing the update page, by its own control or Android's Back, reveals the same wallet
  // sheet again. A saved balance closes both, so the person lands on the wallet list (#1338).
  // Opening the update page from the add-wallet flow leaves `detailId` null, so it lands on
  // the list either way.
  function openReconcile(accountId: string, pocketId: string | null) {
    reconcile = { accountId, pocketId, computed: slotComputed(accountId, pocketId) };
  }

  function openAddWallet() {
    addSearch = "";
    showAddWallet = true;
  }

  $effect(() => {
    if (wallets.length <= 1 && reordering) reordering = false;
  });

  /**
   * Applies one of the four orders and remembers it. The first time Custom is chosen it
   * seeds from the order on screen; later visits keep the person's saved custom order.
   */
  function chooseSortMode(mode: WalletSortMode) {
    const shown = sortedWallets.map((wallet) => wallet.account.id);
    sortMode = mode;
    saveWalletSortMode(mode);
    sortMenuOpen = false;
    if (mode === "custom") {
      if (customOrder.length === 0) {
        customOrder = shown;
        saveWalletOrder(shown);
      }
      reordering = true;
    } else {
      reordering = false;
    }
  }

  /** One wallet's card moved one place; the custom order is saved as it lands. */
  function moveWallet(accountId: string, delta: -1 | 1) {
    const next = moveWalletOrder(
      sortedWallets.map((wallet) => wallet.account.id),
      accountId,
      delta
    );
    customOrder = next;
    saveWalletOrder(next);
  }

  function finishReordering() {
    reordering = false;
  }

  async function chooseAvailable(account: Account) {
    if (account.kind === "invest") {
      // An app removed earlier comes back with its holdings and cash, so show its sheet.
      try {
        await api.toggleAccountEnabled(account.id, true);
      } catch {
        // A failed toggle leaves the app hidden; the first holding enables it on save.
      }
      await load();
      showAddWallet = false;
      if (payload?.wallets.some((item) => item.account.id === account.id)) {
        detailId = account.id;
        onAccountsChanged?.();
        return;
      }
      // A new app is enabled by its first holding (ADR 0014), so hide it again until then:
      // closing the form must not leave it in the record pickers.
      try {
        await api.toggleAccountEnabled(account.id, false);
      } catch {
        // Nothing to undo if the backend never enabled it.
      }
      holdingSheet = { accountId: account.id, holdingId: null };
      return;
    }
    // A wallet hidden because the person turned it off comes back with its checks; a
    // never-checked one opens the first-balance sheet instead.
    try {
      await api.toggleAccountEnabled(account.id, true);
    } catch {
      // The first balance check enables the account again on the backend.
    }
    await load();
    showAddWallet = false;
    const wallet = payload?.wallets.find((item) => item.account.id === account.id) ?? null;
    if (wallet !== null && wallet.main.balanceSatang !== null) {
      openReconcile(account.id, null);
    } else {
      reconcile = { accountId: account.id, pocketId: null, computed: null };
    }
  }

  function handleRecord(preset: RecordSheetPreset) {
    detailId = null;
    onAddRecord(preset);
  }

  /**
   * Pay the bill: a transfer into the card, from the bank the card's bills were last paid from
   * (reconcile_guess's counterpart), else the default wallet, starting on the amount owed.
   */
  async function payBill(card: WalletItem) {
    const guess = await api.reconcileGuess(card.account.id, null).catch(() => null);
    const owed = card.balanceSatang === null ? 0 : -card.balanceSatang;
    const from = guess?.counterpartAccountId ?? undefined;
    handleRecord({
      kind: "transfer",
      accountId: from,
      pocketId: from === undefined ? null : (guess?.counterpartPocketId ?? null),
      payBill: { cardId: card.account.id, amountSatang: owed > 0 ? owed : null },
    });
  }

  /**
   * Record a buy: Pay from the holding's own Wallet when its cash is the Wallet itself (a bank
   * or an e-wallet) or an investment app whose cash is in use; otherwise Outside.
   */
  function recordBuy(holding: HoldingItem) {
    const wallet = wallets.find((item) => item.account.id === holding.accountId) ?? null;
    const payFrom =
      wallet !== null && (wallet.account.kind !== "invest" || wallet.mainInUse)
        ? wallet.account.id
        : null;
    holdingSheet = null;
    handleRecord({ kind: "invest", accountId: payFrom, pocketId: null, holdingId: holding.id });
  }
</script>

{#snippet accountDigits(last4s: string[] | undefined)}
  {#if last4s && last4s.length > 0}
    <span class="flex flex-wrap gap-x-1.5 text-xs font-medium leading-tight text-[var(--text-muted)]">
      {#each last4s as last4}
        <span data-account-last4={last4}>
          <span class="sr-only">{t(lang, "accountEnding").replace("{last4}", last4)}</span>
          <span aria-hidden="true">•••{last4}</span>
        </span>
      {/each}
    </span>
  {/if}
{/snippet}

<main class="flex-1" style="padding-bottom: calc(max(env(safe-area-inset-bottom), 24px) + 140px);">
  <header
    class="relative overflow-hidden text-white px-4 pb-4 shadow-xl"
    style="background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; border-radius: 0 0 28px 28px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <!-- Decorative, in the Home hero's translucent-white language: a tilted card behind a
         soft stack of coins on one gentle wave, at the lower right. It sits behind the text
         and behind the peeking robot. -->
    <svg
      class="ds-hero-waves pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 360 150"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <path
        d="M0 122 C60 108 110 134 176 122 C242 110 300 132 360 114 L360 150 L0 150 Z"
        fill="#ffffff"
        opacity="0.22"
      />
      <rect
        x="176"
        y="44"
        width="106"
        height="68"
        rx="16"
        transform="rotate(-14 229 78)"
        fill="#ffffff"
        opacity="0.12"
      />
      <circle cx="194" cy="112" r="22" fill="#ffffff" opacity="0.18" />
      <circle cx="194" cy="112" r="22" fill="none" stroke="#ffffff" stroke-width="2.5" opacity="0.32" />
      <circle cx="194" cy="112" r="13" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.22" />
      <circle cx="230" cy="94" r="16" fill="#ffffff" opacity="0.24" />
      <circle cx="230" cy="94" r="16" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.34" />
      <circle cx="252" cy="116" r="19" fill="#ffffff" opacity="0.26" />
      <circle cx="252" cy="116" r="19" fill="none" stroke="#ffffff" stroke-width="2.5" opacity="0.36" />
      <circle cx="252" cy="116" r="11" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.24" />
      <circle cx="218" cy="130" r="12" fill="#ffffff" opacity="0.3" />
      <circle cx="218" cy="130" r="12" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.38" />
    </svg>
    <div class="relative flex items-center gap-3">
      <div class="min-w-0 pr-24">
        <div class="text-[11px] font-semibold text-white/85">{t(lang, "totalAssets")}</div>
        <div class="text-3xl font-extrabold leading-tight tracking-tight">
          {#if payload}
            {formatBaht(payload.totalAssetsSatang, true)}
          {:else}
            …
          {/if}
        </div>
        {#if split}
          <div
            class="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/20"
            role="img"
            aria-label="{t(lang, 'heroCash')} {formatBaht(split.cash, true)}, {t(lang, 'heroInvested')} {formatBaht(split.invested, true)}"
          >
            <span
              class="h-full bg-white"
              style="width: {split.cashWidth}%; opacity: 0.95;"
            ></span>
            <span
              class="h-full bg-white"
              style="width: {split.investedWidth}%; opacity: 0.45;"
            ></span>
          </div>
          <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            <span class="flex items-center gap-1 text-[11px] font-semibold text-white/90">
              <span class="size-1.5 shrink-0 rounded-full bg-white" style="opacity: 0.95;"></span>
              {t(lang, "heroCash")} {formatBaht(split.cash, true)}
            </span>
            <span class="flex items-center gap-1 text-[11px] font-semibold text-white/90">
              <span class="size-1.5 shrink-0 rounded-full bg-white" style="opacity: 0.45;"></span>
              {t(lang, "heroInvested")} {formatBaht(split.invested, true)}
            </span>
          </div>
        {/if}
        {#if payload && payload.owedSatang !== 0}
          <div data-owed-on-cards class="mt-1 text-[11px] font-semibold text-white/90">
            {t(lang, "owedOnCards")} {formatCardBaht(-payload.owedSatang)}
          </div>
        {/if}
        {#if unsetCount > 0}
          <div class="mt-1 text-[11px] font-bold text-white">
            {t(lang, unsetCount === 1 ? "walletNeedsBalance" : "walletsNeedBalance").replace("{n}", String(unsetCount))}
          </div>
        {/if}
        {#if hero !== null}
          <button
            type="button"
            data-session-start
            onclick={openSession}
            class="mt-3 min-h-10 w-full rounded-full bg-white px-4 text-sm font-extrabold text-[var(--hero-from)] shadow-xs active:bg-white/85"
          >
            {#if hero.kind === "continue"}
              {t(lang, "continueSession").replace("{n}", String(hero.position)).replace("{total}", String(hero.total))}
            {:else}
              {t(lang, "updateBalances")} ({hero.count})
            {/if}
          </button>
        {/if}
      </div>
    </div>
    <PeekRobot variant="work" />
  </header>

  {#if sessionNotice !== null}
    <p data-session-notice class="mx-4 mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs font-semibold text-[var(--text-secondary)] shadow-xs">
      {sessionNotice}
    </p>
  {/if}

  {#if loadFailed}
    <div class="mx-4 mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-sm font-semibold text-[var(--text-secondary)] shadow-xs">
      {t(lang, "error")}
    </div>
  {:else if payload}
    {#if wallets.length === 0}
      <div class="mx-4 mt-4 flex flex-col items-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center shadow-xs">
        <MooMascot mood="scan" size="md" interactive={false} alt="" />
        <p class="text-sm text-[var(--text-secondary)]">{t(lang, "noWallets")}</p>
        <button
          type="button"
          onclick={openAddWallet}
          class="rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
        >
          {t(lang, "addWallet")}
        </button>
      </div>
    {:else}
      {#if wallets.length > 1}
        <!-- The list's order: a slim pill that names the active one, and a Reorder button
             once Custom is on. In reorder mode the same row carries Done instead. -->
        <div class="mx-4 mt-3 flex min-h-9 items-center justify-between gap-2">
          {#if reordering}
            <span class="text-xs font-bold text-[var(--text-secondary)]">{t(lang, "reorderWallets")}</span>
            <button
              type="button"
              data-wallet-reorder-done
              onclick={finishReordering}
              class="min-h-9 rounded-full bg-[var(--brand)] px-4 text-xs font-extrabold text-[var(--brand-contrast)] shadow-xs active:bg-[var(--brand-deep)]"
            >
              {t(lang, "done")}
            </button>
          {:else}
            <div class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
              {#if sortMode === "custom"}
                <button
                  type="button"
                  data-wallet-reorder
                  onclick={() => (reordering = true)}
                  class="min-h-9 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-bold text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)]"
                >
                  {t(lang, "reorderWallets")}
                </button>
              {/if}
              <button
                type="button"
                data-wallet-sort-button
                onclick={() => (sortMenuOpen = true)}
                aria-haspopup="dialog"
                aria-expanded={sortMenuOpen}
                class="flex min-h-9 min-w-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-bold text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)]"
              >
                <Icon name="sliders-horizontal" class="size-3.5 shrink-0" />
                <span class="truncate">{sortLabel}</span>
              </button>
            </div>
          {/if}
        </div>
      {/if}
      {#each sortedWallets as wallet, index (wallet.account.id)}
        <div class="mx-4 mt-3 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs">
          <!-- One button for the whole card: tapping anywhere, including the sub-row half,
               opens this wallet's sheet. While the list is being reordered the card is a
               label only, and the two arrows at its foot move it. -->
          <button
            type="button"
            data-wallet={wallet.account.id}
            onclick={reordering ? undefined : () => (detailId = wallet.account.id)}
            tabindex={reordering ? -1 : undefined}
            aria-disabled={reordering ? "true" : undefined}
            class="block w-full text-left active:bg-[var(--bg-card-sub)]"
          >
            <span class="flex w-full items-center gap-3 px-4 py-3">
              <WalletBadge account={wallet.account} size="md" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-extrabold text-[var(--text-primary)]">{wallet.account.nameEn}</span>
                <span class="block truncate text-xs text-[var(--text-muted)]">{wallet.account.nameTh}</span>
                {@render accountDigits(wallet.accountLast4s)}
              </span>
              <span class="shrink-0 text-right">
                {#if wallet.balanceSatang === null}
                  <span class="rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-text)]">
                    {t(lang, wallet.account.kind === "card" ? "setAmountOwed" : "setBalance")}
                  </span>
                {:else}
                  <span class="block text-sm font-extrabold text-[var(--text-primary)]">
                    {wallet.account.kind === "card" ? formatCardBaht(wallet.balanceSatang) : formatBaht(wallet.balanceSatang, true)}
                  </span>
                  {#if wallet.account.kind === "card" && wallet.balanceSatang !== 0}
                    <span class="block text-[11px] font-semibold text-[var(--text-muted)]">
                      {t(lang, wallet.balanceSatang < 0 ? "owed" : "inCredit")}
                    </span>
                  {/if}
                {/if}
              </span>
            </span>

            {#if wallet.pockets.length > 0 || wallet.holdings.length > 0}
              <!-- The card's inner rows start at the same left edge as the bank logo, so a
                   sub-wallet reads as part of the card rather than nested under the name. -->
              <span class="flex flex-col gap-1 px-4 pb-3">
                {#if wallet.mainInUse}
                  <span
                    data-wallet-main-row={wallet.account.id}
                    class="flex items-center justify-between gap-2"
                  >
                    <span class="flex min-w-0 items-center gap-2">
                      <span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)]">
                        <Icon name="wallet" class="size-3" />
                      </span>
                      <span class="truncate text-xs font-semibold text-[var(--text-secondary)]">
                        {wallet.account.kind === "invest" ? t(lang, "walletCash") : t(lang, "main")}
                      </span>
                    </span>
                    <span class="shrink-0 text-xs font-bold {wallet.main.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                      {wallet.main.balanceSatang === null ? t(lang, "setBalance") : formatBaht(wallet.main.balanceSatang, true)}
                    </span>
                  </span>
                {/if}
                {#each wallet.pockets as pocket (pocket.id)}
                  {@const look = pocketLook(pocket, wallet.account)}
                  <span data-pocket-row={pocket.id} class="flex items-center justify-between gap-2">
                    <span class="flex min-w-0 items-center gap-2">
                      <span data-pocket-icon={pocket.id} class="shrink-0">
                        <CategoryIcon icon={look.icon} color={look.color} size="xs" />
                      </span>
                      <span class="min-w-0">
                        <span class="block truncate text-xs font-semibold text-[var(--text-secondary)]">{pocketLabel(pocket.name, pocketNumbers.get(pocket.id), lang)}</span>
                        {@render accountDigits(pocket.accountLast4s)}
                      </span>
                    </span>
                    <span class="shrink-0 text-xs font-bold {pocket.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                      {pocket.balanceSatang === null ? t(lang, "setBalance") : formatBaht(pocket.balanceSatang, true)}
                    </span>
                  </span>
                {/each}
                {#each wallet.holdings as holding (holding.id)}
                  <span data-holding-row={holding.id} class="flex items-center justify-between gap-2">
                    <span class="flex min-w-0 items-center gap-2">
                      <HoldingAvatar
                        assetClass={holding.assetClass}
                        symbol={holding.symbol}
                        name={holding.name}
                      />
                      <span class="truncate text-xs font-semibold text-[var(--text-secondary)]">{holding.name}</span>
                    </span>
                    <span class="shrink-0 text-xs font-bold {holding.valueSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                      {holding.valueSatang === null ? t(lang, "setValue") : formatBaht(holding.valueSatang, true)}
                    </span>
                  </span>
                {/each}
              </span>
            {/if}
          </button>
          {#if reordering}
            <div class="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-2 py-1">
              <button
                type="button"
                data-wallet-move-up={wallet.account.id}
                onclick={() => moveWallet(wallet.account.id, -1)}
                disabled={index === 0}
                aria-label={`${t(lang, "moveUp")} ${wallet.account.nameEn}`}
                class="flex size-11 items-center justify-center rounded-full text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)] disabled:opacity-30"
              >
                <Icon name="chevron-up" class="size-5" />
              </button>
              <button
                type="button"
                data-wallet-move-down={wallet.account.id}
                onclick={() => moveWallet(wallet.account.id, 1)}
                disabled={index === sortedWallets.length - 1}
                aria-label={`${t(lang, "moveDown")} ${wallet.account.nameEn}`}
                class="flex size-11 items-center justify-center rounded-full text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)] disabled:opacity-30"
              >
                <Icon name="chevron-down" class="size-5" />
              </button>
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  {/if}
</main>

<!-- Add wallet | transfer / add record, the same split FAB Home and Summary use. -->
{#if detailId === null && reconcile === null && holdingSheet === null && !showAddWallet}
  {#if fabMenuOpen}
    <button
      type="button"
      onclick={() => (fabMenuOpen = false)}
      class="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
      aria-label={t(lang, "close")}
    ></button>
    <div class="fixed right-4 bottom-36 z-50 flex flex-col items-end gap-3">
      <button
        type="button"
        data-wallet-fab-action="transfer"
        onclick={() => {
          fabMenuOpen = false;
          onAddRecord({ kind: "transfer", pocketId: null });
        }}
        class="flex items-center gap-3 text-sm font-bold text-white"
      >
        <span>{t(lang, "transfer")}</span>
        <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
          <Icon name="arrow-left-right" class="size-5" />
        </span>
      </button>
      <button
        type="button"
        data-wallet-fab-action="record"
        onclick={() => {
          fabMenuOpen = false;
          onAddRecord({ kind: "spending", pocketId: null });
        }}
        class="flex items-center gap-3 text-sm font-bold text-white"
      >
        <span>{t(lang, "addRecord")}</span>
        <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
          <Icon name="pen-line" class="size-5" />
        </span>
      </button>
    </div>
  {/if}
  <div
    data-wallet-fab
    class="fixed right-4 z-50"
    style="bottom: calc(max(env(safe-area-inset-bottom), 20px) + 64px);"
  >
    <SplitActionButton
      label={t(lang, "addWallet")}
      icon="plus"
      menuOpen={fabMenuOpen}
      onPrimary={() => {
        fabMenuOpen = false;
        openAddWallet();
      }}
      onToggleMenu={() => (fabMenuOpen = !fabMenuOpen)}
    />
  </div>
{/if}

{#if showAddWallet}
  <!-- A full page, like ReconcileSheet: adding a wallet is a place to be, not a peek at a
       sheet, and the phone's whole height lists every bank without scrolling the tab behind. -->
  <div
    class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain"
    data-add-wallet-page
  >
    <header
      class="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 text-white"
      style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
    >
      <button
        type="button"
        onclick={() => (showAddWallet = false)}
        class="flex size-10 items-center justify-center rounded-full active:bg-black/15"
        aria-label={t(lang, "back")}
      >
        <Icon name="chevron-left" class="size-6" />
      </button>
      <div class="min-w-0 text-center">
        <div id="add-wallet-title" class="truncate text-sm font-extrabold">{t(lang, "addWallet")}</div>
      </div>
      <div class="size-10"></div>
    </header>

    {#if payload && payload.availableAccounts.length > 0}
      <!-- The search stays above the list, so the grid scrolls under it and a longer list
           never pushes it off the screen. -->
      <div class="shrink-0 px-4 pt-3">
        <input
          type="search"
          bind:value={addSearch}
          placeholder={t(lang, "searchApps")}
          aria-label={t(lang, "searchApps")}
          data-add-wallet-search
          class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
        />
      </div>
    {/if}

    <div
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
      style="padding-bottom: calc(max(env(safe-area-inset-bottom), 20px) + 16px);"
    >
      {#if payload && payload.availableAccounts.length > 0}
        {#if availableBanks.length > 0}
          <div class="mt-4 mb-1.5 px-1 text-xs font-bold text-[var(--text-muted)]">
            {t(lang, "banksAndWallets")}
          </div>
          <div data-add-wallet-section="banks" class="grid grid-cols-4 gap-2">
            {#each availableBanks as account (account.id)}
              <button
                type="button"
                data-available-wallet={account.id}
                onclick={() => void chooseAvailable(account)}
                class="flex flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-black/5"
              >
                <WalletBadge {account} size="sm" />
                <span class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]">
                  {account.nameEn}
                </span>
              </button>
            {/each}
          </div>
        {/if}
        {#if availableCards.length > 0}
          <div class="mt-4 mb-1.5 px-1 text-xs font-bold text-[var(--text-muted)]">
            {t(lang, "creditCards")}
          </div>
          <div data-add-wallet-section="cards" class="grid grid-cols-4 gap-2">
            {#each availableCards as account (account.id)}
              <button
                type="button"
                data-available-wallet={account.id}
                onclick={() => void chooseAvailable(account)}
                class="flex flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-black/5"
              >
                <WalletBadge {account} size="sm" />
                <span class="line-clamp-3 text-center text-[11px] leading-tight text-[var(--text-primary)]">
                  {account.nameEn}
                </span>
              </button>
            {/each}
          </div>
        {/if}
        {#if availableInvest.length > 0}
          <div class="mt-4 mb-1.5 px-1 text-xs font-bold text-[var(--text-muted)]">
            {t(lang, "investments")}
          </div>
          <div data-add-wallet-section="invest" class="grid grid-cols-4 gap-2">
            {#each availableInvest as account (account.id)}
              <button
                type="button"
                data-available-wallet={account.id}
                onclick={() => void chooseAvailable(account)}
                class="flex flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-black/5"
              >
                <WalletBadge {account} size="sm" />
                <span class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]">
                  {account.nameEn}
                </span>
              </button>
            {/each}
          </div>
        {/if}
        {#if availableBanks.length === 0 && availableCards.length === 0 && availableInvest.length === 0 && addSearch.trim() !== ""}
          <p class="py-4 text-center text-sm text-[var(--text-muted)]">{t(lang, "noAppMatches")}</p>
        {/if}
      {:else}
        <p class="py-4 text-center text-sm text-[var(--text-muted)]">{t(lang, "allWalletsAdded")}</p>
      {/if}
    </div>
  </div>
{/if}

{#if sortMenuOpen}
  <!-- A small sheet of the four orders; the active one carries the check. -->
  <button
    type="button"
    class="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs"
    aria-label={t(lang, "close")}
    onclick={() => (sortMenuOpen = false)}
  ></button>
  <div
    class="fixed inset-x-0 bottom-0 z-[60] px-4"
    style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
  >
    <div
      class="mx-auto w-full max-w-md overflow-hidden rounded-3xl bg-[var(--bg-card)] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-sort-title"
      data-wallet-sort-menu
    >
      <div id="wallet-sort-title" class="px-5 pb-2 pt-4 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
        {t(lang, "sortWallets")}
      </div>
      {#each WALLET_SORT_MODES as mode (mode)}
        <button
          type="button"
          data-wallet-sort-option={mode}
          aria-current={sortMode === mode ? "true" : undefined}
          onclick={() => chooseSortMode(mode)}
          class="flex min-h-12 w-full items-center gap-3 px-5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
        >
          <span class="min-w-0 flex-1 truncate">{t(lang, SORT_LABELS[mode])}</span>
          {#if sortMode === mode}
            <Icon name="check" class="size-5 shrink-0 text-[var(--brand)]" />
          {/if}
        </button>
      {/each}
      <div class="h-2"></div>
    </div>
  </div>
{/if}

{#if detailWallet}
  <WalletSheet
    {lang}
    wallet={detailWallet}
    onClose={() => {
      detailId = null;
      sheetMenuOpen = false;
    }}
    onChanged={load}
    onUpdateBalance={(pocketId) => openReconcile(detailWallet.account.id, pocketId)}
    onPayBill={() => void payBill(detailWallet)}
    onAddRecord={handleRecord}
    onAddHolding={() => (holdingSheet = { accountId: detailWallet.account.id, holdingId: null })}
    onEditHolding={(holding) =>
      (holdingSheet = { accountId: detailWallet.account.id, holdingId: holding.id })}
    bind:menuOpen={sheetMenuOpen}
  />
{/if}

{#if holdingSheet && holdingAccount && (holdingSheet.holdingId === null || editedHolding !== null)}
  <HoldingSheet
    {lang}
    account={holdingAccount}
    holding={editedHolding}
    onClose={() => (holdingSheet = null)}
    onSaved={(next) => {
      payload = next;
      holdingSheet = null;
      onAccountsChanged?.();
    }}
    onRecordBuy={recordBuy}
    bind:confirmOpen={holdingConfirmOpen}
  />
{/if}

{#if session !== null && payload !== null}
  <BalanceSession
    {lang}
    {accounts}
    {categories}
    {payload}
    initial={session}
    backHandler={sessionBack}
    onReload={load}
    onExit={leaveSession}
  />
{/if}

{#if reconcile}
  <ReconcileSheet
    {lang}
    {accounts}
    wallets={payload}
    {categories}
    accountId={reconcile.accountId}
    pocketId={reconcile.pocketId}
    onClose={() => (reconcile = null)}
    onSaved={(next) => {
      payload = next;
      reconcile = null;
      detailId = null;
    }}
    onChanged={load}
    onStale={load}
  />
{/if}
