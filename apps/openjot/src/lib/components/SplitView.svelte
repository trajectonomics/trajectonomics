<script lang="ts">
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import { splitParts } from "$lib/split";
  import type { Account, Category, RecordItem } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    record,
    onClose,
    onOpenSettings,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    record: RecordItem;
    onClose: () => void;
    onOpenSettings: () => void;
  } = $props();

  const parts = $derived(splitParts(record));
  const categoryOf = (id: string | null) => categories.find((candidate) => candidate.id === id) ?? null;
  const nameOf = (id: string | null) => {
    const category = categoryOf(id);
    if (category === null) return lang === "th" ? "ยังไม่จัดหมวด" : "Uncategorized";
    return lang === "th" ? category.nameTh : category.nameEn;
  };
  const colourOf = (id: string | null) => categoryOf(id)?.color ?? "#94a3b8";
  const account = $derived(accounts.find((candidate) => candidate.id === record.accountId) ?? null);
  const income = $derived(record.kind === "income");
  const total = $derived(record.amountSatang);
  const barLabel = $derived(
    `${t(lang, "parts")}: ${parts.map((part) => `${nameOf(part.categoryId)} ${formatBaht(part.satang, true)}`).join(", ")}`,
  );
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain" data-split-view>
  <header
    class="text-white px-3 pb-3 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <button
      type="button"
      onclick={onClose}
      class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "close")}
    >
      <Icon name="x" class="size-6" />
    </button>
    <h2 class="min-w-0 flex-1 truncate text-center text-base font-bold" data-split-title>{nameOf(record.categoryId)}</h2>
    <span class="size-10" aria-hidden="true"></span>
  </header>

  <div class="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
    <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
      <div class="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>{formatShortDate(record.localDate, lang)}{account ? ` · ${lang === "th" ? account.nameTh : account.nameEn}` : ""}</span>
      </div>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-3xl font-bold {income ? 'text-emerald-500' : 'text-[var(--brand)]'}">{income ? "↓" : "↑"}</span>
        <span class="text-4xl font-extrabold tracking-tight text-[var(--text-primary)]" data-split-total>{formatBaht(total)}</span>
        <span class="text-xl text-[var(--text-muted)]">฿</span>
      </div>
      <div
        class="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
        role="img"
        aria-label={barLabel}
        data-split-bar
      >
        {#each parts as part, index (index)}
          <span
            class="h-full shrink-0"
            style="width: {total > 0 ? (part.satang / total) * 100 : 0}%; background: {colourOf(part.categoryId)};"
            data-split-segment={index}
          ></span>
        {/each}
      </div>
    </div>

    <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden shadow-xs">
      {#each parts as part, index (index)}
        <div class="flex items-center justify-between gap-3 px-4 py-3" data-split-part={index}>
          <div class="flex min-w-0 items-center gap-3">
            <CategoryIcon icon={categoryOf(part.categoryId)?.icon ?? "leaf"} color={colourOf(part.categoryId)} size="sm" />
            <span class="truncate text-sm font-semibold text-[var(--text-primary)]">
              {nameOf(part.categoryId)}{part.isRest ? ` · ${t(lang, "rest")}` : ""}
            </span>
          </div>
          <span class="shrink-0 text-sm font-bold text-[var(--text-primary)]">{formatBaht(part.satang, true)}</span>
        </div>
      {/each}
    </div>

    {#if record.payeeRaw || record.note}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-1 shadow-xs text-sm">
        {#if record.payeeRaw}
          <p class="font-semibold text-[var(--text-primary)]" data-split-payee>{record.payeeRaw}</p>
        {/if}
        {#if record.note}
          <p class="text-[var(--text-secondary)]" data-split-note>{record.note}</p>
        {/if}
      </div>
    {/if}
  </div>

  <div class="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0 p-4 space-y-3" style="padding-bottom: max(env(safe-area-inset-bottom), 24px);">
    <p class="text-xs text-[var(--text-muted)]" data-split-note-footer>{t(lang, "splitViewNote")}</p>
    <button
      type="button"
      data-split-open-settings
      onclick={onOpenSettings}
      class="w-full py-3.5 rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-base active:bg-[var(--brand-deep)]"
    >
      {t(lang, "openSettings")}
    </button>
  </div>
</div>
