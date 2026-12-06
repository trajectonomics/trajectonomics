<script lang="ts">
  import CategoryIcon from "./CategoryIcon.svelte";
  import Icon from "./Icon.svelte";
  import SwipeRecordRow from "./SwipeRecordRow.svelte";
  import TransferRoute from "./TransferRoute.svelte";
  import {
    categoryRecordAmount,
    filterCategoryRecords,
    type CategoryRecordsFilter,
  } from "$lib/categoryRecords";
  import { formatBaht, todayYmd } from "$lib/format";
  import { dayLabel } from "$lib/dayLabel";
  import { t } from "$lib/i18n";
  import type { AppTheme } from "$lib/theme";
  import type {
    Account,
    Category,
    PeriodRange,
    PocketItem,
    RecordItem,
  } from "$lib/types";

  let {
    lang,
    filter,
    title,
    icon,
    color,
    period,
    periodLabel,
    records,
    categories,
    accounts,
    pockets = [],
    theme,
    onBack,
    onOpenRecord,
    onSwipeDelete,
  }: {
    lang: "en" | "th";
    filter: CategoryRecordsFilter;
    title: string;
    icon: string;
    color: string;
    period: PeriodRange;
    periodLabel: string;
    records: RecordItem[];
    categories: Category[];
    accounts: Account[];
    /** The pockets behind transfer rows' icon discs; empty is fine. */
    pockets?: PocketItem[];
    theme: AppTheme;
    onBack: () => void;
    onOpenRecord: (record: RecordItem) => void;
    onSwipeDelete: (record: RecordItem) => void;
  } = $props();

  let openSwipeId = $state<string | null>(null);

  // The list is read once when the page opens; the clock only names today.
  const today = todayYmd();
  const result = $derived(filterCategoryRecords(records, filter, period, today));

  const totalLine = $derived(
    (result.count === 1
      ? t(lang, "categoryRecordsSummaryOne")
      : t(lang, "categoryRecordsSummary")
    )
      .replace("{total}", formatBaht(result.totalSatang, true))
      .replace("{count}", String(result.count))
  );

  const dayKindLabel = $derived(
    filter.type === "all-spending" || (filter.type === "non-budget" && filter.key !== "payback")
      ? `↑ ${t(lang, "spending")}`
      : filter.type === "non-budget"
        ? `↓ ${t(lang, "income")}`
      : filter.kind === "income"
        ? `↓ ${t(lang, "income")}`
        : filter.kind === "transfer"
          ? t(lang, "transfers")
          : `↑ ${t(lang, "spending")}`
  );

  function categoryMeta(id: string | null) {
    return categories.find((category) => category.id === id) ?? null;
  }

  function accountMeta(id: string | null) {
    return accounts.find((account) => account.id === id) ?? null;
  }

  function transferColor(): string {
    return theme === "pink-white" ? "#FF4D94" : "#FF6B1A";
  }
</script>

<div
  class="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-[var(--bg-canvas)] text-[var(--text-primary)]"
  data-category-records
>
  <!-- The same top bar as Summary, with the category (or #tag) in place of the month. -->
  <header
    class="sticky top-0 z-30 flex items-center gap-2 px-3 pb-2 text-white"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <button
      type="button"
      data-category-back
      onclick={onBack}
      class="size-11 shrink-0 rounded-full flex items-center justify-center active:bg-black/15"
      aria-label={t(lang, "back")}
    >
      <Icon name="chevron-left" class="size-6" />
    </button>
    <div class="min-w-0 flex-1 text-center">
      <div class="flex min-w-0 items-center justify-center gap-2">
        <CategoryIcon {icon} {color} size="sm" />
        <span class="truncate text-sm font-extrabold" data-category-title>{title}</span>
      </div>
      <div class="truncate text-[11px] font-semibold text-white/85">{periodLabel}</div>
    </div>
    <span class="size-11 shrink-0" aria-hidden="true"></span>
  </header>

  <p class="mx-4 mt-4 text-sm font-semibold text-[var(--text-secondary)]" data-category-total>
    {totalLine}
  </p>

  {#if result.days.length === 0}
    <p class="mx-4 mt-6 text-sm text-[var(--text-muted)]" data-category-empty>
      {t(lang, "categoryRecordsEmpty")}
    </p>
  {:else}
    <div class="mt-4 space-y-3">
      {#each result.days as day (day.localDate)}
        <div class="flex items-stretch" data-category-day={day.localDate} data-day-group tabindex="-1">
          <!-- Left day gutter, as on Home. -->
          <div class="w-16 shrink-0 flex flex-col items-center pt-2 relative">
            <span
              class="absolute left-0 top-2 bottom-2 w-1 rounded-r-full {day.dayOfWeek === 'Today'
                ? 'bg-[var(--brand)]'
                : 'bg-[var(--border-strong)]'}"
            ></span>
            <span
              class="text-[11px] font-semibold {day.dayOfWeek === 'Today'
                ? 'text-[var(--brand-text)]'
                : 'text-[var(--text-muted)]'}"
            >
              {dayLabel(day.dayOfWeek, lang)}
            </span>
            <span class="text-lg font-extrabold text-[var(--text-primary)] leading-tight">
              {day.dayNumber}
            </span>
          </div>

          <div class="flex-1 mr-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
            <div class="px-4 py-2.5 bg-[var(--bg-card-sub)] flex items-baseline justify-between">
              <span class="text-[11px] text-[var(--text-muted)] font-medium"></span>
              <div class="text-right">
                <span class="text-[11px] text-[var(--text-muted)] mr-1.5">{dayKindLabel}</span>
                <span class="text-base font-extrabold text-[var(--text-primary)]">
                  {formatBaht(day.totalSatang)}
                </span>
              </div>
            </div>

            <div class="divide-y divide-[var(--border-subtle)]">
              {#each day.records as rec (rec.id)}
                {@const cat = categoryMeta(rec.categoryId)}
                {@const acc = accountMeta(rec.accountId)}
                {@const shownSatang = categoryRecordAmount(rec, filter) ?? rec.amountSatang}
                <div class="relative" data-record-row={rec.id}>
                  <SwipeRecordRow
                    open={openSwipeId === rec.id}
                    deleteLabel={t(lang, "delete")}
                    onOpen={() => (openSwipeId = rec.id)}
                    onClose={() => {
                      if (openSwipeId === rec.id) openSwipeId = null;
                    }}
                    onDelete={() => {
                      openSwipeId = null;
                      onSwipeDelete(rec);
                    }}
                    onActivate={() => onOpenRecord(rec)}
                  >
                    {#if !rec.isReviewed}
                      <span
                        class="absolute top-0 left-0 size-0 border-t-[12px] border-t-[var(--brand)] border-r-[12px] border-r-transparent"
                      ></span>
                    {/if}

                    <div class="flex items-center gap-3 min-w-0">
                      <CategoryIcon
                        icon={rec.kind === "transfer" ? "transfer" : cat?.icon ?? "leaf"}
                        color={rec.kind === "transfer" ? transferColor() : cat?.color ?? "#71717a"}
                        size="sm"
                      />
                      <div class="min-w-0">
                        <div class="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {#if rec.kind === "transfer"}
                            {t(lang, "transfer")}
                          {:else if cat}
                            {lang === "th" ? cat.nameTh : cat.nameEn}
                          {:else}
                            {t(lang, rec.kind === "income" ? "income" : "spending")}
                          {/if}
                        </div>
                        {#if rec.kind === "transfer"}
                          <TransferRoute {lang} record={rec} {accounts} {pockets} />
                        {:else}
                          <div
                            class="text-xs truncate {rec.parseStatus !== 'ok'
                              ? 'text-[var(--brand-text)] font-medium'
                              : 'text-[var(--text-muted)]'}"
                          >
                            {rec.payeeRaw || rec.note || (acc ? (lang === "th" ? acc.nameTh : acc.nameEn) : "")}
                          </div>
                        {/if}
                      </div>
                    </div>

                    <div class="flex items-center gap-2 shrink-0">
                      {#if rec.parseStatus !== "ok"}
                        <Icon name="pen-line" class="size-4 text-[var(--brand)]" />
                      {/if}
                      {#if rec.source === "recurring"}
                        <Icon name="repeat" class="size-3.5 text-[var(--text-muted)]" label={t(lang, "recurring")} />
                      {/if}
                      <div class="flex flex-col items-end">
                        <span
                          class="text-sm font-bold {rec.kind === 'income'
                            ? 'text-emerald-500'
                            : rec.kind === 'transfer'
                              ? 'text-[var(--brand-text)]'
                              : 'text-[var(--text-primary)]'}"
                        >
                          {rec.kind === "income" ? "+" : ""}{formatBaht(shownSatang)}
                        </span>
                        {#if shownSatang !== rec.amountSatang}
                          <span class="text-[11px] text-[var(--text-muted)]" data-record-of>
                            {t(lang, "ofAmount").replace("{amount}", formatBaht(rec.amountSatang))}
                          </span>
                        {/if}
                      </div>
                    </div>
                  </SwipeRecordRow>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <div style="height: calc(max(env(safe-area-inset-bottom), 24px) + 24px);" aria-hidden="true"></div>
</div>
