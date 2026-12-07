<script lang="ts">
  // The full-screen search: a query runs over payees, notes, categories, slip references
  // and amounts (src/lib/searchAmount.ts), and each result reads like a Home row so the
  // answer (when, what, how much) is on one line.
  import CategoryIcon from "./CategoryIcon.svelte";
  import Icon from "./Icon.svelte";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t, type Lang } from "$lib/i18n";
  import type { Category, RecordItem } from "$lib/types";

  let {
    lang,
    query,
    results,
    categories,
    onQuery,
    onBack,
    onOpen,
  }: {
    lang: Lang;
    query: string;
    results: RecordItem[];
    categories: Category[];
    onQuery: (query: string) => void;
    onBack: () => void;
    onOpen: (record: RecordItem) => void;
  } = $props();

  let searchInput = $state<HTMLInputElement | null>(null);

  function categoryMeta(id: string | null) {
    return categories.find((c) => c.id === id) ?? null;
  }

  $effect(() => {
    searchInput?.focus();
  });
</script>

<div class="fixed inset-0 z-50 bg-[var(--bg-canvas)] flex flex-col overscroll-contain">
  <div
    class="bg-[var(--brand)] px-3 pb-3 flex items-center gap-2 shrink-0"
    style="padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <button
      type="button"
      onclick={onBack}
      class="size-9 rounded-full flex items-center justify-center text-white active:bg-black/15"
      aria-label={t(lang, "back")}
    >
      <Icon name="chevron-left" class="size-6" />
    </button>
    <input
      bind:this={searchInput}
      type="text"
      value={query}
      oninput={(e) => onQuery(e.currentTarget.value)}
      placeholder={t(lang, "searchPlaceholder")}
      class="flex-1 rounded-full bg-white text-[#18181b] placeholder:text-zinc-500 px-4 py-2 text-sm outline-none"
      data-search-input
    />
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-2" data-search-results>
    {#if query.trim() && results.length === 0}
      <p class="text-center text-sm text-[var(--text-muted)] py-10">{t(lang, "noResults")}</p>
    {:else}
      {#each results as rec (rec.id)}
        {@const cat = categoryMeta(rec.categoryId)}
        {@const categoryName = rec.kind === "transfer"
          ? t(lang, "transfer")
          : cat
            ? lang === "th"
              ? cat.nameTh
              : cat.nameEn
            : null}
        {@const title = rec.payeeRaw ||
          rec.note ||
          categoryName ||
          t(lang, rec.kind === "income" ? "income" : "spending")}
        {@const when = formatShortDate(rec.localDate, lang)}
        <button
          type="button"
          onclick={() => onOpen(rec)}
          data-search-row={rec.id}
          class="w-full flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 text-left"
        >
          <div class="flex items-center gap-3 min-w-0">
            <CategoryIcon icon={cat?.icon ?? "leaf"} color={cat?.color ?? "#71717a"} size="sm" />
            <div class="min-w-0">
              <div class="text-sm font-semibold text-[var(--text-primary)] truncate">{title}</div>
              <div class="text-xs text-[var(--text-muted)] truncate">
                {categoryName === null || categoryName === title ? when : `${when} · ${categoryName}`}
              </div>
            </div>
          </div>
          <div
            class="shrink-0 text-sm font-bold {rec.kind === 'income'
              ? 'text-emerald-500'
              : 'text-[var(--text-primary)]'}"
          >
            {formatBaht(rec.amountSatang, true)}
          </div>
        </button>
      {/each}
    {/if}
  </div>
</div>
