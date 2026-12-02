<script lang="ts">
  import Icon from "./Icon.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import SplitActionButton from "./SplitActionButton.svelte";
  import { api } from "$lib/api";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { WalletsPayload, WalletItem, RecordKind } from "$lib/types";

  let {
    lang,
    wallet,
    onClose,
    onChanged,
    onUpdateBalance,
    onAddRecord,
  }: {
    lang: "en" | "th";
    wallet: WalletItem;
    onClose: () => void;
    onChanged: () => void;
    onUpdateBalance: (pocketId: string | null) => void;
    onAddRecord: (preset: { kind: RecordKind; accountId: string; pocketId: string | null }) => void;
  } = $props();

  const sheet = { current: null as (() => void) | null };
  let menuOpen = $state<boolean>(false);
  let addOpen = $state<boolean>(false);
  let addName = $state<string>("");
  let addError = $state<string | null>(null);
  let busy = $state<boolean>(false);
  let confirmOpen = $state<boolean>(false);
  let confirmError = $state<string | null>(null);
  let confirming = $state<boolean>(false);

  const checkedAt = $derived.by(() => {
    const stamps = [wallet.main.checkedAt, ...wallet.pockets.map((pocket) => pocket.checkedAt)]
      .filter((stamp): stamp is string => typeof stamp === "string" && stamp.length > 0)
      .sort((left, right) => Date.parse(right) - Date.parse(left));
    return stamps[0] ?? null;
  });
  const checkedLabel = $derived(
    checkedAt === null
      ? null
      : t(lang, "checkedOn").replace("{date}", formatShortDate(checkedAt.slice(0, 10), lang))
  );

  function balanceText(satang: number | null): string {
    return satang === null ? t(lang, "setBalance") : formatBaht(satang, true);
  }

  function messageFor(error: unknown): string {
    const code = String(error);
    if (code.includes("wallet_has_scheduled")) return t(lang, "removeWalletScheduled");
    return t(lang, "error");
  }

  function openAddPocket() {
    menuOpen = false;
    addOpen = true;
    addName = "";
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
      await api.createPocket(wallet.account.id, name);
      addOpen = false;
      addName = "";
      onChanged();
    } catch (error) {
      addError = messageFor(error);
    } finally {
      busy = false;
    }
  }

  function openRemoveWallet() {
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

<ThumbSheet
  title={wallet.account.nameEn}
  labelId="wallet-sheet-title"
  closeLabel={t(lang, "close")}
  close={sheet}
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
    {#if checkedLabel}
      <div class="mt-0.5 text-xs text-[var(--text-muted)]">{checkedLabel}</div>
    {/if}
  </div>

  <div class="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)] overflow-hidden shadow-xs">
    <button
      type="button"
      data-wallet-slot="main"
      onclick={() => onUpdateBalance(null)}
      class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
    >
      <span class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Icon name="wallet" class="size-4 text-[var(--brand)]" />
        {t(lang, "main")}
      </span>
      <span class="flex items-center gap-2">
        <span class="text-sm font-bold {wallet.main.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
          {balanceText(wallet.main.balanceSatang)}
        </span>
        <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
      </span>
    </button>

    {#each wallet.pockets as pocket (pocket.id)}
      <button
        type="button"
        data-wallet-slot={pocket.id}
        onclick={() => onUpdateBalance(pocket.id)}
        class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
      >
        <span class="flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <span class="size-1.5 shrink-0 rounded-full bg-[var(--border-strong)]"></span>
          <span class="truncate">{pocket.name}</span>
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

  <button
    type="button"
    data-remove-wallet
    onclick={openRemoveWallet}
    class="mt-3 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm font-bold text-rose-500 shadow-xs active:bg-[var(--bg-card-sub)]"
  >
    {t(lang, "removeWallet")}
  </button>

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
        placeholder={t(lang, "pocketNamePlaceholder")}
        class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
      />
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

  {#snippet footer()}
    <div class="relative flex items-end justify-end">
      {#if menuOpen}
        <button
          type="button"
          aria-label={t(lang, "close")}
          onclick={() => (menuOpen = false)}
          class="fixed inset-0 z-0 bg-black/60 backdrop-blur-xs"
        ></button>
        <div class="absolute bottom-full right-0 z-10 mb-3 flex flex-col items-end gap-3">
          <button
            type="button"
            onclick={openAddPocket}
            class="flex items-center gap-3 text-sm font-bold text-white"
          >
            <span>{t(lang, "addPocket")}</span>
            <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
              <Icon name="plus" class="size-5" />
            </span>
          </button>
          <button
            type="button"
            onclick={() => {
              menuOpen = false;
              onAddRecord({ kind: "transfer", accountId: wallet.account.id, pocketId: null });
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
            onclick={() => {
              menuOpen = false;
              onAddRecord({ kind: "spending", accountId: wallet.account.id, pocketId: null });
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
      <div class="relative z-10">
        <SplitActionButton
          label={t(lang, "updateBalance")}
          icon="plus"
          {menuOpen}
          onPrimary={() => onUpdateBalance(null)}
          onToggleMenu={() => (menuOpen = !menuOpen)}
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
