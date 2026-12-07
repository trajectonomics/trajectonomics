<script lang="ts">
  // Add or update one holding: what it is, how many units, what it is worth and what it cost.
  // A check of what the app shows is the only writer of a holding's value (ADR 0014), so the
  // update form starts at the value it has now, and an unchanged save re-sends it.
  import { onMount, untrack } from "svelte";
  import AssetClassIcon from "./AssetClassIcon.svelte";
  import HoldingAvatar from "./HoldingAvatar.svelte";
  import SymbolSuggest from "./SymbolSuggest.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import { api } from "$lib/api";
  import { sanitizeDecimalInput } from "$lib/decimalInput";
  import { ASSET_CLASSES, parseBahtInput, parseUnitsInput } from "$lib/holdings";
  import { investAppClasses } from "$lib/investApps";
  import { t } from "$lib/i18n";
  import type { Account, AssetClass, HoldingItem, WalletsPayload } from "$lib/types";

  let {
    lang,
    account,
    holding,
    onClose,
    onSaved,
    onRecordBuy,
    confirmOpen = $bindable(false),
  }: {
    lang: "en" | "th";
    account: Account;
    /** The holding to update, or `null` to add a new one. */
    holding: HoldingItem | null;
    onClose: () => void;
    onSaved: (payload: WalletsPayload) => void;
    /** Opens Add record's Invest tab with this holding chosen (ADR 0017). */
    onRecordBuy?: (holding: HoldingItem) => void;
    /** The remove confirm, bound so Android's Back closes it before the sheet. */
    confirmOpen?: boolean;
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

  const startClass = untrack((): AssetClass => {
    if (holding !== null) return holding.assetClass;
    const first = account.kind === "invest" ? investAppClasses(account.id)[0] : undefined;
    if (first) return first;
    return account.id === "dime" ? "stock" : "fund";
  });
  const startMarket = untrack((): "th" | "us" => (holding?.market === "us" ? "us" : "th"));

  let assetClass = $state<AssetClass>(startClass);
  let market = $state<"th" | "us">(startMarket);
  let name = $state<string>(untrack(() => holding?.name ?? ""));
  let units = $state<string>(untrack(() => holding?.units ?? ""));
  // The edit form shows the value the holding has now. Saving it untouched sends no value,
  // so a value derived from the buy, a price or units keeps deriving (holdings.rs skips a
  // check with no value) instead of being frozen into a fresh check.
  const startValueText = untrack(() =>
    holding?.valueSatang == null ? "" : (holding.valueSatang / 100).toFixed(2)
  );
  let valueText = $state<string>(startValueText);
  let costText = $state<string>(
    untrack(() => (holding?.costSatang == null ? "" : (holding.costSatang / 100).toFixed(2)))
  );
  let busy = $state<boolean>(false);
  let error = $state<string | null>(null);
  let confirmError = $state<string | null>(null);
  let removing = $state<boolean>(false);

  // The Wallets' holding names give the suggestions a "yours" row across every Wallet.
  let ownNames = $state<string[]>([]);
  onMount(() => {
    api
      .getWallets()
      .then((payload) => {
        ownNames = payload.wallets.flatMap((wallet) => wallet.holdings.map((item) => item.name));
      })
      .catch(() => {
        // Own markers are optional; the catalogue still answers.
      });
  });
  const suggestionClasses = $derived(
    account.kind === "invest" ? investAppClasses(account.id) : undefined
  );

  const sheet = { current: null as (() => void) | null };

  const namePlaceholder = $derived.by(() => {
    if (assetClass === "fund") return "K-USA-A(A)";
    if (assetClass === "stock") return market === "us" ? "AAPL" : "PTT";
    if (assetClass === "crypto") return "BTC";
    return t(lang, "goldPlaceholder");
  });

  const unitsLabel = $derived.by(() => {
    if (assetClass === "stock") return t(lang, "unitsStock");
    if (assetClass === "crypto") return t(lang, "unitsCrypto");
    if (assetClass === "gold") return t(lang, "unitsGold");
    return t(lang, "unitsFund");
  });

  const classLabel = $derived(t(lang, CLASS_LABEL[assetClass]));
  const marketLabel = $derived(
    t(lang, market === "us" ? "marketUs" : "marketTh")
  );

  function messageFor(cause: unknown): string {
    const code = String(cause);
    if (code.includes("units_invalid")) return t(lang, "unitsInvalid");
    if (code.includes("amount_invalid")) return t(lang, "amountInvalid");
    if (code.includes("holding_name_invalid")) return t(lang, "holdingNameInvalid");
    if (code.includes("holding_taken")) return t(lang, "holdingTaken");
    if (code.includes("card_no_holdings")) return t(lang, "cardNoHoldings");
    return t(lang, "error");
  }

  /** An empty amount is "not given"; anything else must be baht the backend accepts. */
  function amountOrInvalid(text: string): { ok: true; satang: number | null } | { ok: false } {
    const trimmed = text.trim();
    if (trimmed === "") return { ok: true, satang: null };
    const satang = parseBahtInput(trimmed);
    return satang === null ? { ok: false } : { ok: true, satang };
  }

  async function submit() {
    if (busy) return;
    const trimmed = name.trim();
    const length = [...trimmed].length;
    if (length < 1 || length > 40) {
      error = t(lang, "holdingNameInvalid");
      return;
    }
    const parsedUnits = parseUnitsInput(units);
    if (parsedUnits === null) {
      error = t(lang, "unitsInvalid");
      return;
    }
    const value = amountOrInvalid(valueText);
    const cost = amountOrInvalid(costText);
    if (!value.ok || !cost.ok) {
      error = t(lang, "amountInvalid");
      return;
    }
    busy = true;
    error = null;
    try {
      const next =
        holding === null
          ? await api.addHolding({
              accountId: account.id,
              assetClass,
              market: assetClass === "stock" ? market : null,
              name: trimmed,
              units: parsedUnits,
              valueSatang: value.satang,
              costSatang: cost.satang,
            })
          : await api.updateHolding({
              holdingId: holding.id,
              name: trimmed,
              units: parsedUnits,
              valueSatang: valueText === startValueText ? null : value.satang,
              costSatang: cost.satang,
            });
      onSaved(next);
    } catch (cause) {
      error = messageFor(cause);
    } finally {
      busy = false;
    }
  }

  async function runRemove() {
    if (holding === null || removing) return;
    removing = true;
    confirmError = null;
    try {
      const next = await api.removeHolding(holding.id);
      confirmOpen = false;
      onSaved(next);
    } catch (cause) {
      confirmError = messageFor(cause);
    } finally {
      removing = false;
    }
  }
</script>

<div data-holding-sheet>
  <ThumbSheet
    title={holding?.name ?? t(lang, "addHolding")}
    labelId="holding-sheet-title"
    closeLabel={t(lang, "close")}
    close={sheet}
    {onClose}
  >
    {#if holding === null}
      <!-- The Wallet the holding goes into, so a form opened from Add wallet names its app. -->
      <div class="mb-3 flex items-center gap-2" data-holding-wallet={account.id}>
        <WalletBadge {account} size="xs" />
        <span class="truncate text-sm font-semibold text-[var(--text-muted)]">
          {lang === "th" ? account.nameTh : account.nameEn}
        </span>
      </div>
      <div class="flex gap-2" role="radiogroup" aria-label={t(lang, "holdingType")}>
        {#each ASSET_CLASSES as cls (cls)}
          <button
            type="button"
            role="radio"
            aria-checked={assetClass === cls}
            data-asset-class={cls}
            onclick={() => (assetClass = cls)}
            class="flex flex-1 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-semibold transition-colors {assetClass ===
            cls
              ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)]'}"
          >
            <AssetClassIcon assetClass={cls} />
            <span>{t(lang, CLASS_LABEL[cls])}</span>
          </button>
        {/each}
      </div>

      {#if assetClass === "stock"}
        <div class="mt-2 flex gap-2" role="radiogroup" aria-label={t(lang, "holdingMarket")}>
          {#each MARKETS as option (option)}
            <button
              type="button"
              role="radio"
              aria-checked={market === option}
              data-market={option}
              onclick={() => (market = option)}
              class="flex-1 rounded-full border py-1.5 text-xs font-bold transition-colors {market ===
              option
                ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)]'}"
            >
              {t(lang, option === "us" ? "marketUs" : "marketTh")}
            </button>
          {/each}
        </div>
      {/if}
    {:else}
      <div class="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
        <AssetClassIcon assetClass={assetClass} />
        <span>
          {classLabel}{#if assetClass === "stock"} · {marketLabel}{/if}
        </span>
      </div>
    {/if}

    <form
      class="mt-3 space-y-3"
      onsubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div class="space-y-1">
        <label class="block text-xs font-bold text-[var(--text-primary)]" for="holding-name">
          {t(lang, "holdingName")}
        </label>
        <SymbolSuggest
          {lang}
          id="holding-name"
          value={name}
          onValue={(next) => (name = next)}
          maxlength={40}
          placeholder={namePlaceholder}
          own={ownNames}
          assetClasses={suggestionClasses}
          inputClass={holding === null
            ? "w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            : "w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"}
        >
          {#snippet prefix()}
            {#if holding === null}
              <!-- The picture will be this holding's once saved: it follows the class and the name. -->
              <HoldingAvatar {assetClass} symbol={name} {name} />
            {/if}
          {/snippet}
        </SymbolSuggest>
      </div>

      <div class="space-y-1">
        <label class="block text-xs font-bold text-[var(--text-primary)]" for="holding-units">
          {unitsLabel}
        </label>
        <input
          id="holding-units"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          onfocus={(event) => event.currentTarget.select()}
          value={units}
          oninput={(event) => {
            const next = sanitizeDecimalInput(event.currentTarget.value);
            event.currentTarget.value = next;
            units = next;
          }}
          class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
        />
      </div>

      <div class="space-y-1">
        <label class="block text-xs font-bold text-[var(--text-primary)]" for="holding-value">
          {t(lang, "valueNow")}
        </label>
        <div class="relative">
          <input
            id="holding-value"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            onfocus={(event) => event.currentTarget.select()}
            value={valueText}
            oninput={(event) => {
              const next = sanitizeDecimalInput(event.currentTarget.value);
              event.currentTarget.value = next;
              valueText = next;
            }}
            placeholder=""
            class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 pr-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
          <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[var(--text-muted)]">฿</span>
        </div>
      </div>

      <div class="space-y-1">
        <label
          class="flex items-baseline justify-between gap-2 text-xs font-bold text-[var(--text-primary)]"
          for="holding-cost"
        >
          <span>{t(lang, "costTotal")}</span>
          <span class="font-normal text-[var(--text-muted)]">{t(lang, "optional")}</span>
        </label>
        <div class="relative">
          <input
            id="holding-cost"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            onfocus={(event) => event.currentTarget.select()}
            value={costText}
            oninput={(event) => {
              const next = sanitizeDecimalInput(event.currentTarget.value);
              event.currentTarget.value = next;
              costText = next;
            }}
            class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 pr-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
          <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[var(--text-muted)]">฿</span>
        </div>
      </div>

      {#if error}
        <p class="text-xs font-semibold text-rose-500" role="status">{error}</p>
      {/if}

      <button
        type="submit"
        data-holding-save
        disabled={busy}
        class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-bold text-[var(--brand-contrast)] shadow-lg disabled:opacity-60 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "save")}
      </button>
    </form>

    {#if holding}
      {#if onRecordBuy}
        <button
          type="button"
          data-holding-buy
          onclick={() => onRecordBuy(holding)}
          class="mt-4 w-full rounded-full border border-[var(--border-strong)] py-2.5 text-sm font-bold text-[var(--brand-text)] active:bg-[var(--bg-card-sub)]"
        >
          {t(lang, "recordBuy")}
        </button>
      {/if}
      <button
        type="button"
        data-holding-remove
        onclick={() => {
          confirmError = null;
          confirmOpen = true;
        }}
        class="mt-2 w-full rounded-xl py-2 text-sm font-bold text-rose-500 active:bg-[var(--bg-card-sub)]"
      >
        {t(lang, "removeHolding")}
      </button>
    {/if}
  </ThumbSheet>

  {#if confirmOpen && holding}
    <div
      class="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 px-4 pb-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="holding-remove-title"
      data-holding-remove-confirm
    >
      <div class="w-full max-w-md rounded-3xl bg-[var(--bg-card)] p-5 shadow-2xl">
        <p id="holding-remove-title" class="text-base font-extrabold text-[var(--text-primary)]">
          {t(lang, "removeHolding")}
        </p>
        <p class="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {t(lang, "removeHoldingConfirm")}
        </p>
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
            data-holding-remove-confirm-button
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
</div>
