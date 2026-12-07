<script lang="ts">
  // A buy's "Buy" row: the person's holdings, grouped by their Wallet, or a new holding
  // described the way HoldingSheet's add form takes it (ADR 0017). It emits an existing
  // holding or a complete new one, and nothing while the new holding is still unfinished,
  // so the sheet's Save stays disabled until there is something to buy.
  import { untrack } from "svelte";
  import AssetClassIcon from "./AssetClassIcon.svelte";
  import HoldingAvatar from "./HoldingAvatar.svelte";
  import Icon from "./Icon.svelte";
  import SymbolSuggest from "./SymbolSuggest.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import { ASSET_CLASSES } from "$lib/holdings";
  import { investAppClasses, INVEST_APPS } from "$lib/investApps";
  import { t } from "$lib/i18n";
  import type {
    Account,
    AssetClass,
    HoldingItem,
    HoldingPick,
    WalletsPayload,
  } from "$lib/types";

  let {
    lang,
    accounts,
    wallets,
    value,
    label = null,
    onChange,
    onOpen,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    wallets: WalletsPayload | null;
    value: HoldingPick | null;
    label?: string | null;
    onChange: (pick: HoldingPick | null) => void;
    /** Called as the panel opens, so the host can put its numpad away first. */
    onOpen?: () => void;
  } = $props();

  const CLASS_LABEL: Readonly<
    Record<AssetClass, "assetFund" | "assetStock" | "assetCrypto" | "assetGold">
  > = Object.freeze({
    fund: "assetFund",
    stock: "assetStock",
    crypto: "assetCrypto",
    gold: "assetGold",
  });
  const MARKETS = ["th", "us"] as const;

  const initial = untrack(() => value);
  const initialNew = initial !== null && "newHolding" in initial ? initial.newHolding : null;

  let open = $state(false);
  let mode = $state<"list" | "new">(initialNew !== null ? "new" : "list");
  let draftAccountId = $state<string | null>(initialNew?.accountId ?? null);
  let draftClass = $state<AssetClass>(initialNew?.assetClass ?? "fund");
  let draftMarket = $state<"th" | "us">(initialNew?.market === "us" ? "us" : "th");
  let draftName = $state<string>(initialNew?.name ?? "");
  let search = $state<string>("");

  const walletsList = $derived(wallets?.wallets ?? []);
  const accountsById = $derived.by(() => {
    const map = new Map<string, Account>();
    for (const wallet of walletsList) map.set(wallet.account.id, wallet.account);
    for (const account of accounts) map.set(account.id, account);
    return map;
  });
  const displayName = (account: Account) => (lang === "th" ? account.nameTh : account.nameEn);

  const groups = $derived(walletsList.filter((wallet) => wallet.holdings.length > 0));
  const ownNames = $derived(
    walletsList.flatMap((wallet) => wallet.holdings.map((holding) => holding.name))
  );
  const chosen = $derived.by(() => {
    if (value === null || !("holdingId" in value)) return null;
    for (const wallet of walletsList) {
      const holding = wallet.holdings.find((item) => item.id === value.holdingId);
      if (holding !== undefined) return { holding, account: wallet.account };
    }
    return null;
  });
  const chosenNew = $derived(value !== null && "newHolding" in value ? value.newHolding : null);
  const chosenNewAccount = $derived(
    chosenNew === null ? null : (accountsById.get(chosenNew.accountId) ?? null),
  );

  // A new holding can go into any Wallet the app lists that is not cash or a credit card (a
  // card holds no investments, ADR 0020 section 2), plus every investment app, even one the
  // person has not enabled yet (its first holding does).
  const newWalletOptions = $derived.by(() => {
    const rows: Account[] = [];
    const seen = new Set<string>();
    for (const wallet of walletsList) {
      if (wallet.account.kind === "cash" || wallet.account.kind === "card" || seen.has(wallet.account.id)) continue;
      rows.push(wallet.account);
      seen.add(wallet.account.id);
    }
    const apps = accounts
      .filter((account) => account.kind === "invest" && !seen.has(account.id))
      .sort(
        (left, right) =>
          INVEST_APPS.findIndex((app) => app.id === left.id) -
          INVEST_APPS.findIndex((app) => app.id === right.id),
      );
    for (const app of apps) {
      rows.push(app);
      seen.add(app.id);
    }
    return rows;
  });
  const filteredNewWallets = $derived.by(() => {
    const needle = search.trim().toLowerCase();
    if (needle === "") return newWalletOptions;
    return newWalletOptions.filter(
      (account) =>
        account.nameEn.toLowerCase().includes(needle) ||
        account.nameTh.toLowerCase().includes(needle),
    );
  });

  const namePlaceholder = $derived.by(() => {
    if (draftClass === "fund") return "K-USA-A(A)";
    if (draftClass === "stock") return draftMarket === "us" ? "AAPL" : "PTT";
    if (draftClass === "crypto") return "BTC";
    return t(lang, "goldPlaceholder");
  });

  function startClass(account: Account): AssetClass {
    if (account.kind === "invest") return investAppClasses(account.id)[0] ?? "fund";
    return account.id === "dime" ? "stock" : "fund";
  }

  function emitDraft() {
    const name = draftName.trim();
    if (draftAccountId === null || name === "" || [...name].length > 40) {
      onChange(null);
      return;
    }
    onChange({
      newHolding: {
        accountId: draftAccountId,
        assetClass: draftClass,
        market: draftClass === "stock" ? draftMarket : null,
        name,
      },
    });
  }

  function chooseExisting(holding: HoldingItem) {
    onChange({ holdingId: holding.id });
    open = false;
    mode = "list";
  }

  function startNew() {
    // A draft that is already the chosen new holding stays as it was typed; a fresh
    // start clears it so an old new holding cannot be saved by accident.
    if (chosenNew === null) {
      draftAccountId = null;
      draftClass = "fund";
      draftMarket = "th";
      draftName = "";
      onChange(null);
    }
    mode = "new";
    search = "";
    open = true;
  }

  function chooseDraftWallet(account: Account) {
    draftAccountId = account.id;
    draftClass = startClass(account);
    draftMarket = "th";
    emitDraft();
  }

  function chooseDraftClass(next: AssetClass) {
    draftClass = next;
    emitDraft();
  }

  function chooseDraftMarket(next: "th" | "us") {
    draftMarket = next;
    emitDraft();
  }
</script>

<div>
  {#if label}
    <div class="px-1 pb-1 text-[11px] font-bold text-[var(--text-muted)]">{label}</div>
  {/if}
  <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
    <button
      type="button"
      data-holding-picker-toggle
      aria-expanded={open}
      onclick={() => {
        if (!open) onOpen?.();
        open = !open;
      }}
      class="w-full flex items-center justify-between px-4 py-3.5"
    >
      <div class="flex min-w-0 items-center gap-3">
        {#if chosen}
          <HoldingAvatar
            assetClass={chosen.holding.assetClass}
            symbol={chosen.holding.symbol}
            name={chosen.holding.name}
          />
          <span class="min-w-0 truncate font-semibold text-[var(--text-primary)]">
            {chosen.holding.name}
          </span>
          <WalletBadge account={chosen.account} size="xs" />
        {:else if chosenNew}
          <HoldingAvatar
            assetClass={chosenNew.assetClass}
            symbol={chosenNew.name}
            name={chosenNew.name}
          />
          <span class="min-w-0 truncate font-semibold text-[var(--text-primary)]">
            {chosenNew.name}
          </span>
          {#if chosenNewAccount}
            <WalletBadge account={chosenNewAccount} size="xs" />
          {/if}
        {:else}
          <span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            <Icon name="chart-pie" class="size-3" />
          </span>
          <span class="truncate font-semibold text-[var(--brand-text)]">
            {t(lang, "chooseHolding")}
          </span>
        {/if}
      </div>
      <Icon
        name="chevron-down"
        class="size-4 shrink-0 text-[var(--text-muted)] transition-transform {open ? 'rotate-180' : ''}"
      />
    </button>

    {#if open}
      <div class="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)] p-3">
        {#each groups as group (group.account.id)}
          <div class="space-y-1" data-holding-group={group.account.id}>
            <div class="flex items-center gap-1.5 px-1 text-[11px] font-bold text-[var(--text-muted)]">
              <WalletBadge account={group.account} size="xs" />
              <span class="truncate">{displayName(group.account)}</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              {#each group.holdings as holding (holding.id)}
                {@const selected =
                  value !== null && "holdingId" in value && value.holdingId === holding.id}
                <button
                  type="button"
                  data-holding-option={holding.id}
                  aria-pressed={selected}
                  onclick={() => chooseExisting(holding)}
                  class="flex min-h-11 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition-colors {selected
                    ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'}"
                >
                  <HoldingAvatar
                    assetClass={holding.assetClass}
                    symbol={holding.symbol}
                    name={holding.name}
                  />
                  <span class="max-w-40 truncate">{holding.name}</span>
                </button>
              {/each}
            </div>
          </div>
        {/each}

        <button
          type="button"
          data-holding-option="new"
          onclick={startNew}
          class="min-h-11 w-full rounded-full border border-dashed border-[var(--border-strong)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
        >
          + {t(lang, "newHolding")}
        </button>

        {#if mode === "new"}
          <div class="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3" data-new-holding>
            <div class="space-y-1.5">
              <div class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "wallet")}</div>
              <input
                type="search"
                bind:value={search}
                placeholder={t(lang, "searchApps")}
                aria-label={t(lang, "searchApps")}
                data-new-holding-search
                class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
              />
              {#if filteredNewWallets.length > 0}
                <div class="grid grid-cols-4 gap-2">
                  {#each filteredNewWallets as account (account.id)}
                    <button
                      type="button"
                      data-new-holding-wallet={account.id}
                      aria-pressed={draftAccountId === account.id}
                      onclick={() => chooseDraftWallet(account)}
                      class="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-colors {draftAccountId === account.id
                        ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                        : 'hover:bg-black/5'}"
                    >
                      <WalletBadge {account} size="sm" />
                      <span class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]">
                        {displayName(account)}
                      </span>
                    </button>
                  {/each}
                </div>
              {:else}
                <p class="py-2 text-center text-xs text-[var(--text-muted)]">{t(lang, "noAppMatches")}</p>
              {/if}
            </div>

            <div class="flex gap-2" role="radiogroup" aria-label={t(lang, "holdingType")}>
              {#each ASSET_CLASSES as cls (cls)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={draftClass === cls}
                  data-asset-class={cls}
                  onclick={() => chooseDraftClass(cls)}
                  class="flex flex-1 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-semibold transition-colors {draftClass ===
                  cls
                    ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'}"
                >
                  <AssetClassIcon assetClass={cls} />
                  <span>{t(lang, CLASS_LABEL[cls])}</span>
                </button>
              {/each}
            </div>

            {#if draftClass === "stock"}
              <div class="flex gap-2" role="radiogroup" aria-label={t(lang, "holdingMarket")}>
                {#each MARKETS as option (option)}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draftMarket === option}
                    data-market={option}
                    onclick={() => chooseDraftMarket(option)}
                    class="flex-1 rounded-full border py-1.5 text-xs font-bold transition-colors {draftMarket ===
                    option
                      ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'}"
                  >
                    {t(lang, option === "us" ? "marketUs" : "marketTh")}
                  </button>
                {/each}
              </div>
            {/if}

            <div class="space-y-1">
              <label class="block text-[11px] font-bold text-[var(--text-muted)]" for="new-holding-name">
                {t(lang, "holdingName")}
              </label>
              <SymbolSuggest
                {lang}
                id="new-holding-name"
                value={draftName}
                onValue={(next) => {
                  draftName = next;
                  emitDraft();
                }}
                maxlength={40}
                placeholder={namePlaceholder}
                own={ownNames}
                assetClasses={draftAccountId === null ? undefined : investAppClasses(draftAccountId)}
                inputClass="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
              >
                {#snippet prefix()}
                  <HoldingAvatar assetClass={draftClass} symbol={draftName} name={draftName} />
                {/snippet}
              </SymbolSuggest>
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
