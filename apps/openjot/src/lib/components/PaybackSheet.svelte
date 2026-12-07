<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import WalletPicker from "./WalletPicker.svelte";
  import { api } from "$lib/api";
  import { track } from "$lib/analytics";
  import { messageFor } from "$lib/debtErrors";
  import { formatBaht, todayYmd } from "$lib/format";
  import { pocketLabel, pocketOrdinals } from "$lib/pocketName";
  import { enabledSlot, lastPaybackSlot, rememberPaybackSlot, usableSlot } from "$lib/rememberedSlots";
  import { t } from "$lib/i18n";
  import type { Account, DebtDirection, DebtItem, WalletsPayload } from "$lib/types";

  let {
    lang,
    accounts,
    person,
    debts,
    direction = "owedToYou",
    close,
    onClose,
    onPaid,
    onForgiven,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    person: { id: string; name: string; photoPath?: string | null };
    /** One debt, or every open debt of the person. */
    debts: DebtItem[];
    /** Which way the money moves: a payback in (owed to you) or a repayment out (you owe). */
    direction?: DebtDirection;
    close?: { current: (() => void) | null };
    onClose: () => void;
    onPaid: (result: { amountSatang: number; walletLabel: string }) => void;
    onForgiven: (debtId: string) => void;
  } = $props();

  const initialDebts = untrack(() => debts);
  const single = initialDebts.length === 1;
  const owedSatang = initialDebts.reduce((sum, debt) => sum + debt.outstandingSatang, 0);
  // The direction is fixed when the sheet opens, like the debts it lists.
  const payingBack = untrack(() => direction) === "youOwe";

  // The newest debt decides the default wallet for "all"; one debt uses its own slot.
  const newest = [...initialDebts].sort(
    (a, b) =>
      b.record.localDate.localeCompare(a.record.localDate) ||
      b.createdAt.localeCompare(a.createdAt),
  )[0];

  let wallets = $state<WalletsPayload | null>(null);
  let expr = $state<string>(bahtText(owedSatang));
  // The wallet this person was last paid back into, while it is still enabled; else the newest debt's.
  const startSlot = untrack(
    () =>
      enabledSlot(lastPaybackSlot(person.id), accounts) ?? {
        accountId: newest?.record.accountId ?? null,
        pocketId: newest?.record.pocketId ?? null,
      },
  );
  let accountId = $state<string | null>(startSlot.accountId);
  let pocketId = $state<string | null>(startSlot.pocketId);
  let localDate = $state<string>(todayYmd());
  let saving = $state<boolean>(false);
  let error = $state<string | null>(null);

  $effect(() => {
    let cancelled = false;
    api
      .getWallets()
      .then((payload) => {
        if (cancelled) return;
        wallets = payload;
        // A remembered pocket that is gone or archived falls back to the wallet's main slot.
        const pockets = payload.wallets.flatMap((wallet) =>
          wallet.pockets.map((pocket) => ({
            id: pocket.id,
            accountId: wallet.account.id,
            archived: pocket.archived,
          })),
        );
        const usable = usableSlot({ accountId, pocketId }, accounts, pockets);
        if (usable !== null) pocketId = usable.pocketId;
      })
      .catch(() => {
        // The picker still lists the accounts it was given.
      });
    return () => {
      cancelled = true;
    };
  });

  /** An amount of satang as the baht text the input starts with. */
  function bahtText(satang: number): string {
    const baht = satang / 100;
    return Number.isInteger(baht) ? String(baht) : baht.toFixed(2);
  }

  function setAll() {
    expr = bahtText(owedSatang);
  }

  function setHalf() {
    expr = bahtText(Math.floor(owedSatang / 2));
  }

  function parseBaht(value: string): number {
    const cleaned = value.replace(/,/g, "").trim();
    if (cleaned === "") return 0;
    const number = Number(cleaned);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.round(number * 100));
  }

  const amountSatang = $derived(parseBaht(expr));
  const overpaid = $derived(Math.max(0, amountSatang - owedSatang));
  const pocketNumbers = $derived(pocketOrdinals(wallets?.wallets.flatMap((wallet) => wallet.pockets) ?? []));

  const walletLabel = $derived.by(() => {
    if (accountId === null) return t(lang, "outsideWallets");
    const account = accounts.find((candidate) => candidate.id === accountId) ?? null;
    const name = account === null ? "" : lang === "th" ? account.nameTh : account.nameEn;
    const pocket =
      wallets?.wallets
        .find((wallet) => wallet.account.id === accountId)
        ?.pockets.find((candidate) => candidate.id === pocketId) ?? null;
    return pocket === null
      ? name
      : `${name} · ${pocketLabel(pocket.name, pocketNumbers.get(pocket.id), lang)}`;
  });

  /** Keep at most two decimals, and let only digits and one dot through. */
  function onAmountInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    let next = input.value.replace(/[^0-9.]/g, "");
    const dot = next.indexOf(".");
    if (dot !== -1) {
      next = next.slice(0, dot + 1) + next.slice(dot + 1).replace(/\./g, "").slice(0, 2);
    }
    expr = next;
    input.value = next;
  }

  async function submit() {
    if (saving || amountSatang <= 0) return;
    saving = true;
    error = null;
    try {
      await api.payBack({
        personId: person.id,
        debtIds: single ? [initialDebts[0].id] : null,
        amountSatang,
        accountId,
        pocketId,
        localDate,
        ...(payingBack ? { direction } : {}),
      });
      rememberPaybackSlot(person.id, { accountId, pocketId });
      track("debt_paid_back", { via: "debts", partial: amountSatang < owedSatang });
      onPaid({ amountSatang, walletLabel });
    } catch (caught) {
      error = messageFor(caught, lang, person.name);
    } finally {
      saving = false;
    }
  }

  async function letItGo() {
    if (saving || !single) return;
    saving = true;
    error = null;
    try {
      await api.setDebtForgiven(initialDebts[0].id, true);
      onForgiven(initialDebts[0].id);
    } catch (caught) {
      error = messageFor(caught, lang, person.name);
    } finally {
      saving = false;
    }
  }
</script>

<ThumbSheet
  title={payingBack
    ? t(lang, "payBackTitle").replace("{name}", person.name)
    : t(lang, "paidBackBy").replace("{name}", person.name)}
  labelId="payback-sheet-title"
  closeLabel={t(lang, "close")}
  {close}
  {onClose}
>
  <div class="space-y-3" data-payback-sheet>
    <div class="flex items-center gap-2.5">
      <PersonAvatar name={person.name} id={person.id} photoPath={person.photoPath ?? null} size={36} />
      <div class="min-w-0 flex-1">
        <div class="truncate text-sm font-bold text-[var(--text-primary)]">{person.name}</div>
        <div class="text-[11px] text-[var(--text-muted)]">
          {payingBack
            ? t(lang, "youOweShort").replace("{amount}", formatBaht(owedSatang, true))
            : `${t(lang, "owedToYou")} ${formatBaht(owedSatang, true)}`}
        </div>
      </div>
    </div>

    <div class="flex gap-1.5">
      <button
        type="button"
        data-payback-all
        onclick={setAll}
        class="min-h-11 rounded-full bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] active:opacity-75"
      >
        {t(lang, "all")}
      </button>
      <button
        type="button"
        data-payback-half
        onclick={setHalf}
        class="min-h-11 rounded-full bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] active:opacity-75"
      >
        {t(lang, "half")}
      </button>
    </div>

    <label class="block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-4 py-3">
      <span class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "amount")}</span>
      <div class="mt-1 flex items-baseline gap-2">
        {#if payingBack}
          <span class="text-2xl font-extrabold text-[var(--brand)]">↑</span>
        {:else}
          <span class="text-2xl font-extrabold text-emerald-500">↓</span>
        {/if}
        <input
          data-payback-amount
          type="text"
          inputmode="decimal"
          value={expr}
          oninput={onAmountInput}
          onfocus={(event) => event.currentTarget.select()}
          class="min-w-0 flex-1 bg-transparent text-3xl font-extrabold tracking-tight text-[var(--text-primary)] outline-none"
        />
        <span class="text-lg text-[var(--text-muted)]">฿</span>
      </div>
    </label>

    {#if overpaid > 0}
      <p class="px-1 text-xs font-semibold text-[var(--text-muted)]" data-payback-overpaid>
        {t(lang, payingBack ? "overpaidYouOwe" : "overpaid")
          .replace("{amount}", formatBaht(overpaid, true))
          .replace("{name}", person.name)}
      </p>
    {/if}

    <WalletPicker
      {lang}
      {accounts}
      {wallets}
      {accountId}
      {pocketId}
      label={t(lang, "wallet")}
      includeNone
      noneLabel={t(lang, "outsideWallets")}
      onChange={(nextAccountId, nextPocketId) => {
        accountId = nextAccountId;
        pocketId = nextPocketId;
      }}
    />

    <label class="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-[var(--text-muted)]">
      <Icon name="calendar" class="size-4 text-[var(--brand)]" />
      <input
        type="date"
        bind:value={localDate}
        class="bg-transparent font-semibold text-[var(--text-primary)] outline-none"
      />
    </label>

    {#if error !== null}
      <p class="px-1 text-xs font-semibold text-rose-500" role="alert" data-payback-error>
        {error}
      </p>
    {/if}
  </div>

  {#snippet footer()}
    <div class="space-y-1 pb-1">
      <button
        type="button"
        data-payback-submit
        onclick={submit}
        disabled={amountSatang <= 0 || saving}
        class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-extrabold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)] disabled:opacity-40"
      >
        {saving ? t(lang, "loading") : t(lang, "paidBack")}
      </button>
      {#if single}
        <button
          type="button"
          data-payback-let-go
          onclick={letItGo}
          disabled={saving}
          class="min-h-11 w-full rounded-full py-2.5 text-xs font-extrabold text-[var(--text-muted)] active:bg-[var(--bg-elevated)]"
        >
          {payingBack
            ? t(lang, "nameLetItGo").replace("{name}", person.name)
            : t(lang, "letItGo")}
        </button>
      {/if}
    </div>
  {/snippet}
</ThumbSheet>
