<script lang="ts">
  import { onDestroy } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import HoldingAvatar from "./HoldingAvatar.svelte";
  import PocketStyleFields from "./PocketStyleFields.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import SplitActionButton from "./SplitActionButton.svelte";
  import { api } from "$lib/api";
  import { formatBaht, formatCardBaht, formatShortDate } from "$lib/format";
  import { formatUnits, gainPercent } from "$lib/holdings";
  import { pocketLook } from "$lib/pocketLook";
  import { pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import { t, type I18nKey } from "$lib/i18n";
  import type { AssetClass, HoldingItem, WalletsPayload, WalletItem, RecordKind } from "$lib/types";

  let {
    lang,
    wallet,
    onClose,
    onChanged,
    onUpdateBalance,
    onPayBill,
    onAddRecord,
    onAddHolding,
    onEditHolding,
    menuOpen = $bindable(false),
  }: {
    lang: "en" | "th";
    wallet: WalletItem;
    onClose: () => void;
    onChanged: () => void;
    onUpdateBalance: (pocketId: string | null) => void;
    /** A card's Pay the bill: a transfer into the card (ADR 0020 section 7). */
    onPayBill: () => void;
    onAddRecord: (preset: { kind: RecordKind; accountId: string; pocketId: string | null }) => void;
    onAddHolding: () => void;
    onEditHolding: (holding: HoldingItem) => void;
    /** The header's actions menu, bound so Android's Back closes it before the sheet. */
    menuOpen?: boolean;
  } = $props();

  const CLASS_LABEL: Readonly<Record<AssetClass, I18nKey>> = Object.freeze({
    fund: "assetFund",
    stock: "assetStock",
    crypto: "assetCrypto",
    gold: "assetGold",
  });

  const sheet = { current: null as (() => void) | null };
  // The sheet opens at the rest stop; its header menu needs the full height, so ask before it opens.
  const expandSheet = { current: null as (() => void) | null };
  let addOpen = $state<boolean>(false);
  let addName = $state<string>("");
  let addIcon = $state<string>("wallet");
  let addColor = $state<string>("#FF4D94");
  let addError = $state<string | null>(null);
  let busy = $state<boolean>(false);
  let busyTimer: ReturnType<typeof setTimeout> | null = null;
  // The form closes when the pocket is made and the rows move up under the finger; the
  // rows stay deaf for a moment so the second tap of a double tap lands on nothing.
  const BUSY_AFTER_CREATE_MS = 600;
  onDestroy(() => {
    if (busyTimer !== null) clearTimeout(busyTimer);
  });
  let confirmOpen = $state<boolean>(false);
  let confirmError = $state<string | null>(null);
  let confirming = $state<boolean>(false);

  // A slip-made pocket stores its masked account number as its name (ADR 0018);
  // show "Pocket N" and keep the digits on the row's second line.
  const pocketNumbers = $derived(pocketOrdinals(wallet.pockets));

  const checkedAt = $derived.by(() => {
    const stamps = [
      wallet.main.checkedAt,
      ...wallet.pockets.map((pocket) => pocket.checkedAt),
      ...wallet.holdings.map((holding) => holding.checkedAt),
    ]
      .filter((stamp): stamp is string => typeof stamp === "string" && stamp.length > 0)
      .sort((left, right) => Date.parse(right) - Date.parse(left));
    return stamps[0] ?? null;
  });
  const checkedLabel = $derived(
    checkedAt === null
      ? null
      : t(lang, "checkedOn").replace("{date}", formatShortDate(checkedAt.slice(0, 10), lang))
  );

  const isCard = $derived(wallet.account.kind === "card");

  function balanceText(satang: number | null): string {
    if (satang === null) return t(lang, isCard ? "setAmountOwed" : "setBalance");
    return isCard ? formatCardBaht(satang) : formatBaht(satang, true);
  }

  function messageFor(error: unknown): string {
    const code = String(error);
    if (code.includes("wallet_has_scheduled")) return t(lang, "removeWalletScheduled");
    if (code.includes("card_no_pockets")) return t(lang, "cardNoPockets");
    if (code.includes("card_no_holdings")) return t(lang, "cardNoHoldings");
    if (code.includes("card_has_balance")) return t(lang, "cardHasBalance");
    return t(lang, "error");
  }

  function openAddPocket() {
    menuOpen = false;
    addOpen = true;
    addName = "";
    const look = pocketLook({ icon: null, color: null }, wallet.account);
    addIcon = look.icon;
    addColor = look.color;
    addError = null;
  }

  async function submitAdd() {
    if (!addOpen || busy) return;
    const name = addName.trim();
    if ([...name].length < 1 || [...name].length > 40) {
      addError = t(lang, "pocketNameInvalid");
      return;
    }
    busy = true;
    addError = null;
    try {
      await api.createPocket(wallet.account.id, name, addIcon, addColor);
      addOpen = false;
      addName = "";
      onChanged();
      busyTimer = setTimeout(() => (busy = false), BUSY_AFTER_CREATE_MS);
    } catch (error) {
      addError = messageFor(error);
      busy = false;
    }
  }

  function openRemoveWallet() {
    menuOpen = false;
    confirmError = null;
    confirmOpen = true;
  }

  async function runConfirm() {
    if (!confirmOpen || confirming) return;
    confirming = true;
    confirmError = null;
    try {
      await api.removeWallet(wallet.account.id);
      confirmOpen = false;
      onClose();
      onChanged();
    } catch (error) {
      confirmError = messageFor(error);
    } finally {
      confirming = false;
    }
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

<ThumbSheet
  title={wallet.account.nameEn}
  labelId="wallet-sheet-title"
  closeLabel={t(lang, "close")}
  close={sheet}
  initialSnap="half"
  expand={expandSheet}
  {onClose}
>
  <div class="flex items-center gap-3">
    <WalletBadge account={wallet.account} size="md" />
    <!-- The sheet title already names the wallet; the badge row adds only the Thai name. -->
    <div class="min-w-0 truncate text-sm font-semibold text-[var(--text-muted)]">{wallet.account.nameTh}</div>
  </div>

  <div class="mt-4">
    <div class="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
      {balanceText(wallet.balanceSatang)}
    </div>
    {#if isCard && wallet.balanceSatang !== null && wallet.balanceSatang !== 0}
      <div class="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
        {t(lang, wallet.balanceSatang < 0 ? "owed" : "inCredit")}
      </div>
    {/if}
    {#if checkedLabel}
      <div class="mt-0.5 text-xs text-[var(--text-muted)]">{checkedLabel}</div>
    {/if}
  </div>

  <div class="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)] overflow-hidden shadow-xs">
    <button
      type="button"
      data-wallet-slot="main"
      disabled={busy}
      onclick={() => {
        if (busy) return;
        onUpdateBalance(null);
      }}
      class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
    >
      <span class="flex min-w-0 items-center gap-2">
        <Icon name="wallet" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="min-w-0">
          <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">
            {wallet.account.kind === "invest" ? t(lang, "walletCash") : t(lang, "main")}
          </span>
          {@render accountDigits(wallet.accountLast4s)}
        </span>
      </span>
      <span class="flex items-center gap-2">
        <span class="flex flex-col items-end">
          <span class="text-sm font-bold {wallet.main.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
            {balanceText(wallet.main.balanceSatang)}
          </span>
          {#if isCard && wallet.main.balanceSatang !== null && wallet.main.balanceSatang !== 0}
            <span class="text-[11px] font-semibold text-[var(--text-muted)]">
              {t(lang, wallet.main.balanceSatang < 0 ? "owed" : "inCredit")}
            </span>
          {/if}
        </span>
        <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
      </span>
    </button>

    {#each wallet.pockets as pocket (pocket.id)}
      {@const look = pocketLook(pocket, wallet.account)}
      <button
        type="button"
        data-wallet-slot={pocket.id}
        disabled={busy}
        onclick={() => {
          if (busy) return;
          onUpdateBalance(pocket.id);
        }}
        class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
      >
        <span class="flex min-w-0 items-center gap-2">
          <span data-pocket-icon={pocket.id} class="shrink-0">
            <CategoryIcon icon={look.icon} color={look.color} size="xs" />
          </span>
          <span class="min-w-0">
            <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">{pocketLabel(pocket.name, pocketNumbers.get(pocket.id), lang)}</span>
            {@render accountDigits(pocket.accountLast4s)}
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-2">
          <span class="text-sm font-bold {pocket.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
            {balanceText(pocket.balanceSatang)}
          </span>
          <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
        </span>
      </button>
    {/each}
  </div>

  {#if wallet.holdings.length > 0}
    <div class="mt-4 mb-1.5 px-1 text-xs font-bold text-[var(--text-muted)]">{t(lang, "investments")}</div>
    <div class="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)] overflow-hidden shadow-xs">
      {#each wallet.holdings as holding (holding.id)}
        {@const gain = gainPercent(holding.valueSatang, holding.costSatang)}
        {@const roundedGain = gain === null ? null : Math.round(gain * 10) / 10}
        <button
          type="button"
          data-holding-row={holding.id}
          onclick={() => onEditHolding(holding)}
          class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
        >
          <span class="flex min-w-0 items-center gap-2">
            <HoldingAvatar
              assetClass={holding.assetClass}
              symbol={holding.symbol}
              name={holding.name}
              size="sm"
            />
            <span class="min-w-0">
              <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">{holding.name}</span>
              <span class="block truncate text-xs text-[var(--text-muted)]">
                {formatUnits(holding.units)} · {t(lang, CLASS_LABEL[holding.assetClass])}
              </span>
            </span>
          </span>
          <span class="flex shrink-0 items-center gap-2">
            <span class="text-right">
              <span class="block text-sm font-bold {holding.valueSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                {holding.valueSatang === null ? t(lang, "setValue") : formatBaht(holding.valueSatang, true)}
              </span>
              {#if roundedGain !== null}
                <span
                  class="mt-0.5 flex items-center justify-end gap-0.5 whitespace-nowrap text-[11px] font-bold {roundedGain >
                  0
                    ? 'text-[#16A34A]'
                    : roundedGain < 0
                      ? 'text-rose-500'
                      : 'text-[var(--text-muted)]'}"
                >
                  {#if roundedGain > 0}
                    <Icon name="trending-up" class="size-3" />
                  {:else if roundedGain < 0}
                    <Icon name="trending-down" class="size-3" />
                  {/if}
                  {roundedGain > 0 ? "+" : ""}{roundedGain.toFixed(1)}%
                </span>
              {/if}
            </span>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
          </span>
        </button>
      {/each}
    </div>
  {/if}

  {#if addOpen}
    <form
      class="mt-3 rounded-2xl border border-[var(--brand-border)] bg-[var(--bg-card)] p-3 space-y-2 shadow-xs"
      onsubmit={(event) => {
        event.preventDefault();
        void submitAdd();
      }}
    >
      <label class="block text-xs font-bold text-[var(--text-primary)]" for="pocket-name">
        {t(lang, "addPocket")}
      </label>
      <input
        id="pocket-name"
        type="text"
        maxlength="40"
        bind:value={addName}
        oninput={() => (addError = null)}
        placeholder={t(lang, "pocketNamePlaceholder")}
        class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
      />
      <PocketStyleFields {lang} bind:icon={addIcon} bind:color={addColor} />
      {#if addError}
        <p class="text-xs font-semibold text-rose-500">{addError}</p>
      {/if}
      <div class="flex gap-2">
        <button
          type="button"
          onclick={() => (addOpen = false)}
          class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2 text-sm font-bold text-[var(--text-secondary)]"
        >
          {t(lang, "cancel")}
        </button>
        <button
          type="submit"
          disabled={busy}
          class="flex-1 rounded-xl bg-[var(--brand)] py-2 text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-60"
        >
          {t(lang, "save")}
        </button>
      </div>
    </form>
  {/if}

  {#snippet actions()}
    <div data-wallet-sheet-actions class="relative flex shrink-0 items-center justify-end">
      {#if menuOpen}
        <button
          type="button"
          data-wallet-menu-backdrop
          aria-label={t(lang, "close")}
          onclick={() => (menuOpen = false)}
          class="fixed inset-0 z-0"
        ></button>
        <div
          data-wallet-sheet-menu
          class="absolute right-0 top-full z-10 mt-2 w-56 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-xl"
        >
          {#if isCard}
            <button
              type="button"
              data-wallet-sheet-action="pay-the-bill"
              onclick={() => {
                menuOpen = false;
                onPayBill();
              }}
              class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
            >
              <Icon name="arrow-left-right" class="size-4 text-[var(--brand)]" />
              <span>{t(lang, "payTheBill")}</span>
            </button>
          {:else}
            <button
              type="button"
              data-wallet-sheet-action="add-pocket"
              onclick={openAddPocket}
              class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
            >
              <Icon name="plus" class="size-4 text-[var(--brand)]" />
              <span>{t(lang, "addPocket")}</span>
            </button>
          {/if}
          {#if wallet.account.kind !== "cash" && wallet.account.kind !== "invest" && !isCard}
            <button
              type="button"
              data-wallet-sheet-action="add-holding"
              onclick={() => {
                menuOpen = false;
                onAddHolding();
              }}
              class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
            >
              <Icon name="chart-line" class="size-4 text-[var(--brand)]" />
              <span>{t(lang, "addHolding")}</span>
            </button>
          {/if}
          {#if !isCard}
            <button
              type="button"
              data-wallet-sheet-action="transfer"
              onclick={() => {
                menuOpen = false;
                onAddRecord({ kind: "transfer", accountId: wallet.account.id, pocketId: null });
              }}
              class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
            >
              <Icon name="arrow-left-right" class="size-4 text-[var(--brand)]" />
              <span>{t(lang, "transfer")}</span>
            </button>
          {/if}
          <button
            type="button"
            data-wallet-sheet-action="record"
            onclick={() => {
              menuOpen = false;
              onAddRecord({ kind: "spending", accountId: wallet.account.id, pocketId: null });
            }}
            class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-card-sub)]"
          >
            <Icon name="pen-line" class="size-4 text-[var(--brand)]" />
            <span>{t(lang, "addRecord")}</span>
          </button>
          <div class="my-1 h-px bg-[var(--border-subtle)]"></div>
          <button
            type="button"
            data-remove-wallet
            onclick={openRemoveWallet}
            class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-500 active:bg-[var(--bg-card-sub)]"
          >
            <Icon name="trash" class="size-4" />
            <span>{t(lang, "removeWallet")}</span>
          </button>
        </div>
      {/if}
      <div class="relative z-10">
        <SplitActionButton
          label={wallet.account.kind === "invest"
            ? t(lang, "addHolding")
            : t(lang, isCard ? "updateAmountOwed" : "updateBalance")}
          icon="plus"
          size="sm"
          direction="down"
          {menuOpen}
          onPrimary={() =>
            wallet.account.kind === "invest" ? onAddHolding() : onUpdateBalance(null)}
          onToggleMenu={() => {
            // The menu hangs below the header; a resting sheet would cut it off.
            if (!menuOpen) expandSheet.current?.();
            menuOpen = !menuOpen;
          }}
        />
      </div>
    </div>
  {/snippet}
</ThumbSheet>

{#if confirmOpen}
  <div
    class="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 px-4 pb-6 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="wallet-confirm-title"
    data-wallet-confirm
  >
    <div class="w-full max-w-md rounded-3xl bg-[var(--bg-card)] p-5 shadow-2xl">
      <p id="wallet-confirm-title" class="text-base font-extrabold text-[var(--text-primary)]">
        {t(lang, "removeWallet")}
      </p>
      <p class="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{t(lang, "removeWalletConfirm")}</p>
      {#if confirmError}
        <p class="mt-2 text-sm font-semibold text-rose-500" role="status">{confirmError}</p>
      {/if}
      <div class="mt-4 flex gap-2">
        <button
          type="button"
          onclick={() => (confirmOpen = false)}
          class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-secondary)]"
        >
          {t(lang, "cancel")}
        </button>
        <button
          type="button"
          data-confirm-remove
          onclick={runConfirm}
          disabled={confirming}
          class="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {confirming ? t(lang, "loading") : t(lang, "remove")}
        </button>
      </div>
    </div>
  </div>
{/if}
