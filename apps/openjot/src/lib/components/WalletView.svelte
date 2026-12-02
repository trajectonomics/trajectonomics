<script lang="ts">
  import Icon from "./Icon.svelte";
  import MooMascot from "./MooMascot.svelte";
  import PeekRobot from "./PeekRobot.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import WalletSheet from "./WalletSheet.svelte";
  import ReconcileSheet from "./ReconcileSheet.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { formatBaht } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { Account, Category, RecordKind, WalletsPayload } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    refreshToken = 0,
    backHandler = undefined,
    onAddRecord,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    refreshToken?: number;
    /** Lets the page close this tab's panels with Android's Back button. */
    backHandler?: { current: (() => boolean) | null };
    onAddRecord: (preset: { kind: RecordKind; accountId: string; pocketId: string | null }) => void;
  } = $props();

  let payload = $state<WalletsPayload | null>(null);
  let loadFailed = $state<boolean>(false);
  let detailId = $state<string | null>(null);
  let reconcile = $state<{
    accountId: string;
    pocketId: string | null;
    computed: number | null;
  } | null>(null);
  let showAddWallet = $state<boolean>(false);
  const addSheet = { current: null as (() => void) | null };

  const wallets = $derived(payload?.wallets ?? []);
  const detailWallet = $derived(
    detailId === null ? null : (wallets.find((wallet) => wallet.account.id === detailId) ?? null)
  );
  const unsetCount = $derived(payload?.unsetCount ?? 0);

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
    if (!backHandler) return;
    backHandler.current = () => {
      if (reconcile !== null) {
        reconcile = null;
        return true;
      }
      if (showAddWallet) {
        showAddWallet = false;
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

  function openReconcile(accountId: string, pocketId: string | null) {
    detailId = null;
    reconcile = { accountId, pocketId, computed: slotComputed(accountId, pocketId) };
  }

  async function chooseAvailable(account: Account) {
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

  function handleRecord(preset: { kind: RecordKind; accountId: string; pocketId: string | null }) {
    detailId = null;
    onAddRecord(preset);
  }
</script>

<main class="flex-1 pb-28">
  <header
    class="relative overflow-hidden text-white px-4 pb-4"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <div class="flex items-center gap-3">
      <div class="min-w-0 pr-24">
        <div class="text-[11px] font-semibold text-white/85">{t(lang, "totalAssets")}</div>
        <div class="text-3xl font-extrabold leading-tight tracking-tight">
          {#if payload}
            {formatBaht(payload.totalAssetsSatang, true)}
          {:else}
            …
          {/if}
        </div>
        {#if unsetCount > 0}
          <div class="mt-1 text-[11px] font-bold text-white">
            {t(lang, unsetCount === 1 ? "walletNeedsBalance" : "walletsNeedBalance").replace("{n}", String(unsetCount))}
          </div>
        {/if}
      </div>
    </div>
    <PeekRobot variant="work" />
  </header>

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
          onclick={() => (showAddWallet = true)}
          class="rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
        >
          {t(lang, "addWallet")}
        </button>
      </div>
    {:else}
      {#each wallets as wallet (wallet.account.id)}
        <div class="mx-4 mt-3 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs">
          <button
            type="button"
            data-wallet={wallet.account.id}
            onclick={() => (detailId = wallet.account.id)}
            class="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[var(--bg-card-sub)]"
          >
            <WalletBadge account={wallet.account} size="md" />
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-extrabold text-[var(--text-primary)]">{wallet.account.nameEn}</div>
              <div class="truncate text-[11px] text-[var(--text-muted)]">{wallet.account.nameTh}</div>
            </div>
            <div class="shrink-0 text-right">
              {#if wallet.balanceSatang === null}
                <span class="rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-text)]">
                  {t(lang, "setBalance")}
                </span>
              {:else}
                <span class="text-sm font-extrabold text-[var(--text-primary)]">
                  {formatBaht(wallet.balanceSatang, true)}
                </span>
              {/if}
            </div>
          </button>

          {#if wallet.pockets.length > 0}
            <div class="space-y-1 px-4 pb-3">
              <div
                data-wallet-main-row={wallet.account.id}
                class="flex items-center justify-between gap-2 pl-20"
              >
                <span class="truncate text-xs font-semibold text-[var(--text-secondary)]">{t(lang, "main")}</span>
                <span class="shrink-0 text-xs font-bold {wallet.main.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                  {wallet.main.balanceSatang === null ? t(lang, "setBalance") : formatBaht(wallet.main.balanceSatang, true)}
                </span>
              </div>
              {#each wallet.pockets as pocket (pocket.id)}
                <div class="flex items-center justify-between gap-2 pl-20">
                  <span class="truncate text-xs font-semibold text-[var(--text-secondary)]">{pocket.name}</span>
                  <span class="shrink-0 text-xs font-bold {pocket.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
                    {pocket.balanceSatang === null ? t(lang, "setBalance") : formatBaht(pocket.balanceSatang, true)}
                  </span>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/each}

      <div class="mx-4 mt-3">
        <button
          type="button"
          onclick={() => (showAddWallet = true)}
          class="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm font-bold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
        >
          <Icon name="plus" class="size-4" />
          <span>{t(lang, "addWallet")}</span>
        </button>
      </div>
    {/if}
  {/if}
</main>

{#if showAddWallet}
  <ThumbSheet
    title={t(lang, "addWallet")}
    labelId="add-wallet-title"
    closeLabel={t(lang, "close")}
    close={addSheet}
    onClose={() => (showAddWallet = false)}
  >
    {#if payload && payload.availableAccounts.length > 0}
      <div class="grid grid-cols-4 gap-2">
        {#each payload.availableAccounts as account (account.id)}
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
    {:else}
      <p class="py-4 text-center text-sm text-[var(--text-muted)]">{t(lang, "allWalletsAdded")}</p>
    {/if}
  </ThumbSheet>
{/if}

{#if detailWallet}
  <WalletSheet
    {lang}
    wallet={detailWallet}
    onClose={() => (detailId = null)}
    onChanged={load}
    onUpdateBalance={(pocketId) => openReconcile(detailWallet.account.id, pocketId)}
    onAddRecord={handleRecord}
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
    onSaved={(next) => (payload = next)}
  />
{/if}
