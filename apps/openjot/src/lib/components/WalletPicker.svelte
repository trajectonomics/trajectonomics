<script lang="ts">
  import Icon from "./Icon.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import { categoryIcon } from "$lib/categoryIcons";
  import { pocketLook } from "$lib/pocketLook";
  import { pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import { t } from "$lib/i18n";
  import type { Account, WalletsPayload } from "$lib/types";

  let {
    lang,
    accounts,
    wallets,
    accountId,
    pocketId,
    label = null,
    includeNone = false,
    noneLabel = null,
    onChange,
    onOpen,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    wallets: WalletsPayload | null;
    accountId: string | null;
    pocketId: string | null;
    label?: string | null;
    includeNone?: boolean;
    noneLabel?: string | null;
    onChange: (accountId: string | null, pocketId: string | null) => void;
    /** Called as the grid opens, so the host can put its numpad away first. */
    onOpen?: () => void;
  } = $props();

  let open = $state(false);

  const walletById = $derived(new Map((wallets?.wallets ?? []).map((wallet) => [wallet.account.id, wallet])));
  const ordered = $derived.by(() => {
    const rows: Account[] = [];
    const seen = new Set<string>();
    for (const wallet of wallets?.wallets ?? []) {
      rows.push(wallet.account);
      seen.add(wallet.account.id);
    }
    for (const account of accounts) {
      if (!account.enabled || seen.has(account.id)) continue;
      rows.push(account);
    }
    return rows;
  });
  const chosen = $derived(
    accountId === null ? null : (ordered.find((account) => account.id === accountId) ?? accounts.find((account) => account.id === accountId) ?? null)
  );
  const chosenPocket = $derived(
    accountId === null ? null : (walletById.get(accountId)?.pockets.find((pocket) => pocket.id === pocketId) ?? null)
  );
  const pockets = $derived(accountId === null ? [] : (walletById.get(accountId)?.pockets ?? []));
  const pocketNumbers = $derived(pocketOrdinals(pockets));
  const chosenPocketLabel = $derived(
    chosenPocket === null
      ? null
      : pocketLabel(chosenPocket.name, pocketNumbers.get(chosenPocket.id), lang),
  );
  const displayName = (account: Account) => (lang === "th" ? account.nameTh : account.nameEn);

  function choose(account: Account) {
    onChange(account.id, null);
    // Keep the grid open when the wallet has pockets, so their chips stay in reach.
    open = (walletById.get(account.id)?.pockets.length ?? 0) > 0;
  }

  function choosePocket(pocketId: string | null) {
    onChange(accountId, pocketId);
    open = false;
  }

  function chooseNone() {
    onChange(null, null);
    open = false;
  }
</script>

<div>
  {#if label}
    <div class="px-1 pb-1 text-[11px] font-bold text-[var(--text-muted)]">{label}</div>
  {/if}
  <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
    <button
      type="button"
      data-wallet-picker-toggle
      onclick={() => {
        if (!open) onOpen?.();
        open = !open;
      }}
      class="w-full flex items-center justify-between px-4 py-3.5"
    >
      <div class="flex min-w-0 items-center gap-3">
        {#if chosen}
          <WalletBadge account={chosen} size="sm" />
          <span class="min-w-0 truncate font-semibold text-[var(--text-primary)]">
            {displayName(chosen)}{chosenPocketLabel ? ` · ${chosenPocketLabel}` : ""}
          </span>
        {:else}
          <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            <Icon name="wallet" class="size-4" />
          </span>
          <span class="truncate font-semibold {includeNone ? 'text-[var(--text-primary)]' : 'text-[var(--brand-text)]'}">
            {#if includeNone}
              {noneLabel ?? t(lang, "other")}
            {:else}
              {t(lang, "selectWallet")}
            {/if}
          </span>
        {/if}
      </div>
      <Icon
        name="chevron-down"
        class="size-4 shrink-0 text-[var(--text-muted)] transition-transform {open ? 'rotate-180' : ''}"
      />
    </button>

    {#if open}
      {#if chosen && pockets.length > 0}
        <div class="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-3 py-2.5">
          <button
            type="button"
            data-wallet-pocket="main"
            onclick={() => choosePocket(null)}
            class="rounded-full px-3 py-1 text-[11px] font-bold transition-colors {pocketId === null
              ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
          >
            {t(lang, "main")}
          </button>
          {#each pockets as pocket (pocket.id)}
            {@const look = pocketLook(pocket, chosen)}
            <button
              type="button"
              data-wallet-pocket={pocket.id}
              onclick={() => choosePocket(pocket.id)}
              class="flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition-colors {pocketId === pocket.id
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
            >
              <span
                class="shrink-0"
                style="color: {pocketId === pocket.id ? 'inherit' : look.color};"
              >
                <Icon name={categoryIcon(look.icon)} class="size-3.5" />
              </span>
              <span>{pocketLabel(pocket.name, pocketNumbers.get(pocket.id), lang)}</span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="grid grid-cols-4 gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)] p-3">
        {#each ordered as account (account.id)}
          <button
            type="button"
            data-wallet-option={account.id}
            onclick={() => choose(account)}
            class="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-colors {accountId === account.id
              ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
              : 'hover:bg-black/5'}"
          >
            <WalletBadge {account} size="sm" />
            <span class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]">
              {displayName(account)}
            </span>
          </button>
        {/each}
        {#if includeNone}
          <button
            type="button"
            data-wallet-option="none"
            onclick={chooseNone}
            class="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-colors {accountId === null
              ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
              : 'hover:bg-black/5'}"
          >
            <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              <Icon name="wallet" class="size-4" />
            </span>
            <span class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]">
              {noneLabel ?? t(lang, "other")}
            </span>
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>
