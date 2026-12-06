<script lang="ts">
  // One Person at a glance (ADR 0015): photo, phone and note, what they owe in each
  // direction, their open debts in both directions and what is already settled.
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import { api } from "$lib/api";
  import { messageFor } from "$lib/debtErrors";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import { photoSrc } from "$lib/photos";
  import type { Category, DebtDirection, DebtItem, PersonItem } from "$lib/types";

  let {
    lang,
    person,
    debts,
    categories,
    refreshToken = 0,
    onBack,
    onEdit,
    onOpenRecord,
    onPayback,
    onOpenPhoto,
    onToast,
  }: {
    lang: "en" | "th";
    person: PersonItem;
    /** This person's open debts, both directions. */
    debts: DebtItem[];
    categories: Category[];
    /** Bumped by DebtsView after every reload, so the history follows a payment. */
    refreshToken?: number;
    onBack: () => void;
    onEdit: () => void;
    onOpenRecord: (recordId: string) => void;
    onPayback: (person: PersonItem, debts: DebtItem[], direction: DebtDirection) => void;
    /** Opens the full-screen viewer for a debt's photo. */
    onOpenPhoto: (src: string, alt: string) => void;
    onToast: (text: string) => void;
  } = $props();

  let history = $state<DebtItem[]>([]);
  let historyLoading = $state(true);
  let seenToken = -1;

  const newestFirst = (a: DebtItem, b: DebtItem) =>
    b.record.localDate.localeCompare(a.record.localDate) || b.createdAt.localeCompare(a.createdAt);

  const owed = $derived(
    debts.filter((debt) => debt.direction === "owedToYou").slice().sort(newestFirst),
  );
  const youOwe = $derived(
    debts.filter((debt) => debt.direction === "youOwe").slice().sort(newestFirst),
  );
  const owedTotal = $derived(owed.reduce((sum, debt) => sum + debt.outstandingSatang, 0));
  const youOweTotal = $derived(youOwe.reduce((sum, debt) => sum + debt.outstandingSatang, 0));
  const groups = $derived(
    [
      { direction: "owedToYou" as const, debts: owed, total: owedTotal },
      { direction: "youOwe" as const, debts: youOwe, total: youOweTotal },
    ].filter((group) => group.debts.length > 0),
  );

  async function loadHistory() {
    const id = person.id;
    historyLoading = true;
    try {
      const all = await api.listDebts("all");
      if (person.id !== id) return;
      history = all
        .filter((debt) => debt.personId === id && debt.status !== "open")
        .sort(newestFirst);
    } catch (caught) {
      if (person.id === id) onToast(messageFor(caught, lang));
    } finally {
      if (person.id === id) historyLoading = false;
    }
  }

  $effect(() => {
    const token = refreshToken;
    if (token === seenToken) return;
    seenToken = token;
    untrack(() => void loadHistory());
  });

  function categoryOf(record: DebtItem["record"]): Category | null {
    return categories.find((candidate) => candidate.id === record.categoryId) ?? null;
  }

  function recordLabel(debt: DebtItem): string {
    const record = debt.record;
    if (record.payeeRaw) return record.payeeRaw;
    if (record.note) return record.note;
    const category = categoryOf(record);
    if (category) return lang === "th" ? category.nameTh : category.nameEn;
    return t(lang, debt.kind === "borrowed" ? "income" : "spending");
  }

  function photoAlt(debt: DebtItem): string {
    return t(lang, "photoAlt")
      .replace("{name}", person.name)
      .replace("{debt}", recordLabel(debt));
  }

  async function copyPhone() {
    if (person.phone === null) return;
    try {
      await navigator.clipboard.writeText(person.phone);
      onToast(t(lang, "copied"));
    } catch {
      // A WebView without the Clipboard API still copies through a selected field.
      try {
        const field = document.createElement("textarea");
        field.value = person.phone;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        onToast(t(lang, copied ? "copied" : "error"));
      } catch {
        onToast(t(lang, "error"));
      }
    }
  }
</script>

<div data-person-page={person.id}>
  <header
    class="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 pb-2 text-white"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <button
      type="button"
      data-person-back
      onclick={onBack}
      class="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "back")}
    >
      <Icon name="chevron-left" class="size-6" />
    </button>
    <h1 class="min-w-0 flex-1 truncate text-center text-base font-extrabold">{person.name}</h1>
    <button
      type="button"
      data-person-edit
      onclick={onEdit}
      class="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "editPerson")}
    >
      <Icon name="pen-line" class="size-5" />
    </button>
  </header>

  <div class="flex flex-col items-center gap-2 px-5 pt-5 text-center">
    <PersonAvatar name={person.name} id={person.id} photoPath={person.photoPath} size={88} />
    <h2 class="text-xl font-extrabold text-[var(--text-primary)]" data-person-name>{person.name}</h2>
    {#if person.phone !== null}
      <div
        class="flex max-w-full items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 shadow-xs"
        data-person-phone
      >
        <Icon name="smartphone" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="min-w-0 truncate text-sm font-semibold text-[var(--text-primary)]">
          {person.phone}
        </span>
        <button
          type="button"
          data-person-copy
          onclick={copyPhone}
          class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
          aria-label={t(lang, "copy")}
        >
          <Icon name="copy" class="size-4" />
        </button>
      </div>
    {/if}
  </div>

  {#if person.note !== null}
    <p
      class="mx-4 mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm leading-relaxed text-[var(--text-secondary)] shadow-xs"
      data-person-note
    >
      {person.note}
    </p>
  {/if}

  <div class="mx-4 mt-3 grid grid-cols-2 gap-2" data-person-figures>
    {#if owedTotal > 0}
      <div class="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 shadow-xs">
        <div class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "owesYouFigure")}</div>
        <div class="text-lg font-extrabold leading-tight text-emerald-600" data-person-owed>
          {formatBaht(owedTotal, true)}
        </div>
      </div>
    {/if}
    {#if youOweTotal > 0}
      <div class="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 shadow-xs">
        <div class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "youOweFigure")}</div>
        <div class="text-lg font-extrabold leading-tight text-[var(--brand-text)]" data-person-owe>
          {formatBaht(youOweTotal, true)}
        </div>
      </div>
    {/if}
    {#if owedTotal === 0 && youOweTotal === 0}
      <div
        class="col-span-2 flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm font-bold text-[var(--text-muted)] shadow-xs"
        data-person-settled
      >
        <Icon name="circle-check" class="size-4" />
        {t(lang, "settled")}
      </div>
    {/if}
  </div>

  <section
    class="mx-4 mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
    data-person-open
  >
    {#if groups.length === 0}
      <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "settled")}</p>
    {:else}
      {#each groups as group (group.direction)}
        {#if groups.length > 1}
          <div class="px-4 pt-3 text-[11px] font-extrabold text-[var(--text-muted)]">
            {t(lang, group.direction === "youOwe" ? "debtsTabYouOwe" : "debtsTabOwed")}
          </div>
        {/if}
        <div class="flex justify-end px-2">
          <button
            type="button"
            data-person-pay-all={group.direction}
            onclick={() => onPayback(person, group.debts, group.direction)}
            class="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--brand-border)] bg-[var(--bg-card)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
          >
            <Icon name="circle-check" class="size-4" />
            {t(lang, "markAllPaid")}
          </button>
        </div>
        <div class="divide-y divide-[var(--border-subtle)]">
          {#each group.debts as debt (debt.id)}
            {@const photo = photoSrc(debt.photoPath)}
            <div class="flex items-center gap-2 px-3 py-2" data-person-debt-row={debt.id}>
              {#if photo !== null}
                <button
                  type="button"
                  data-person-debt-photo={debt.id}
                  aria-label={photoAlt(debt)}
                  onclick={() => onOpenPhoto(photo, photoAlt(debt))}
                  class="flex size-11 shrink-0 items-center justify-center rounded-full"
                >
                  <img src={photo} alt="" class="size-8 rounded-full object-cover" />
                </button>
              {:else}
                <span
                  class="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                >
                  <Icon
                    name={debt.kind === "lent"
                      ? "hand-coins"
                      : debt.kind === "borrowed"
                        ? "arrow-down"
                        : "briefcase"}
                    class="size-4"
                  />
                </span>
              {/if}
              <button
                type="button"
                onclick={() => onOpenRecord(debt.record.id)}
                class="min-w-0 flex-1 py-1 text-left"
              >
                <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">
                  {recordLabel(debt)}
                </span>
                <span class="block text-[11px] text-[var(--text-muted)]">
                  {formatShortDate(debt.record.localDate, lang)}
                </span>
              </button>
              <div class="shrink-0 text-right">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {formatBaht(debt.outstandingSatang, true)}
                </div>
                {#if debt.paidSatang > 0}
                  <div class="text-[11px] text-[var(--text-muted)]">
                    {t(lang, "partlyPaid")
                      .replace("{paid}", formatBaht(debt.paidSatang, true))
                      .replace("{amount}", formatBaht(debt.amountSatang, true))}
                  </div>
                {/if}
              </div>
              <button
                type="button"
                data-person-debt-done={debt.id}
                onclick={() => onPayback(person, [debt], debt.direction)}
                class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] active:bg-[var(--brand-border)]"
                aria-label={`${t(lang, debt.direction === "youOwe" ? "paidBack" : "done")}: ${
                  debt.personName
                } ${formatBaht(debt.outstandingSatang, true)}`}
              >
                <Icon name="check" class="size-5" />
              </button>
            </div>
          {/each}
        </div>
      {/each}
    {/if}
  </section>

  <section
    class="mx-4 mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
    data-person-history
  >
    <h2 class="px-4 pt-3 text-xs font-bold text-[var(--text-primary)]">
      {t(lang, "historyPaidBack")}
    </h2>
    {#if historyLoading}
      <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "loading")}</p>
    {:else if history.length === 0}
      <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "empty")}</p>
    {:else}
      <div class="mt-2 divide-y divide-[var(--border-subtle)]">
        {#each history as debt (debt.id)}
          <div class="flex items-center gap-2 px-4 py-2.5 text-[var(--text-muted)]" data-person-history-row={debt.id}>
            {#if debt.status === "forgiven"}
              <span class="shrink-0 text-[11px] font-extrabold">
                {debt.direction === "youOwe" && debt.personName
                  ? t(lang, "nameLetItGo").replace("{name}", debt.personName)
                  : t(lang, "letGo")}
              </span>
            {:else}
              <Icon name="circle-check" class="size-4 shrink-0" label={t(lang, "paidBack")} />
            {/if}
            <div class="min-w-0 flex-1">
              <div class="truncate text-xs font-semibold text-[var(--text-secondary)]">
                {recordLabel(debt)}
              </div>
              <div class="truncate text-[11px]">{formatShortDate(debt.record.localDate, lang)}</div>
            </div>
            <span class="shrink-0 text-xs font-bold">{formatBaht(debt.amountSatang, true)}</span>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>
