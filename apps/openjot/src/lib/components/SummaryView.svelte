<script lang="ts">
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import CategoryRecordsView from "./CategoryRecordsView.svelte";
  import PeekRobot from "./PeekRobot.svelte";
  import SplitActionButton from "./SplitActionButton.svelte";
  import { untrack } from "svelte";
  import { asset } from "$lib/assets";
  import type { CategoryRecordsFilter, NonBudgetKey } from "$lib/categoryRecords";
  import { applyGroupedDecimalInput } from "$lib/decimalInput";
  import { includesNonBudget as viewIncludesNonBudget, type BudgetView } from "$lib/budgetView";
  import { formatBaht } from "$lib/format";
  import { t } from "$lib/i18n";
  import { prefersReducedMotion } from "$lib/mascotTricks";
  import { peekHeightAt, sidePeekHeight } from "$lib/peek";
  import {
    BUDGET_ROBOT_HOP_MS,
    BUDGET_ROBOT_WIDTH,
    compareSide,
  } from "$lib/summaryRobot";
  import { squarify } from "$lib/treemap";
  import type { AppTheme, HandMode } from "$lib/theme";
  import type {
    Account,
    BudgetItem,
    Category,
    ComparePayload,
    PeriodRange,
    PocketItem,
    RecordItem,
    RecordKind,
    SummaryPayload,
  } from "$lib/types";

  let {
    lang,
    summary,
    compare,
    budgets,
    categories,
    records,
    accounts,
    pockets,
    theme,
    activeKind,
    periodLabel,
    hand,
    drilldownBack,
    budgetView,
    onChangeKind,
    onToggleBudgetView,
    onPrevPeriod,
    onNextPeriod,
    onBack,
    onOpenMonthPicker,
    onAddBudget,
    onDeleteBudget,
    onOpenRecord,
    onSwipeDelete,
    onAddRecord,
    initialView = "overview",
  }: {
    lang: "en" | "th";
    summary: SummaryPayload | null;
    compare: ComparePayload | null;
    budgets: BudgetItem[];
    categories: Category[];
    records: RecordItem[];
    accounts: Account[];
    /** The pockets behind transfer rows' icon discs; empty is fine. */
    pockets?: PocketItem[];
    theme: AppTheme;
    activeKind: RecordKind;
    periodLabel: string;
    hand: HandMode;
    drilldownBack: { current: (() => boolean) | null };
    /** The shared budget switch (#1490): Budget view leaves money outside the
        budget out of the totals; All spending counts it (ADR 0013). */
    budgetView: BudgetView;
    onChangeKind: (k: RecordKind) => void;
    onToggleBudgetView: () => void;
    onPrevPeriod: () => void;
    onNextPeriod: () => void;
    onBack: () => void;
    onOpenMonthPicker: () => void;
    onAddBudget: (input: {
      scopeType: string;
      scopeId: string | null;
      limitSatang: number;
    }) => Promise<void>;
    onDeleteBudget: (id: string) => Promise<void>;
    onOpenRecord: (record: RecordItem) => void;
    onSwipeDelete: (record: RecordItem) => void;
    onAddRecord: () => void;
    initialView?: "overview" | "budgets";
  } = $props();

  /** The backend calls and the category/tag lists count non-budget amounts in All spending. */
  const includeNonBudget = $derived(viewIncludesNonBudget(budgetView));

  let subView = $state<"overview" | "compare" | "budgets">(untrack(() => initialView));
  let groupTab = $state<"category" | "tag">("category");
  let showBudgetForm = $state(false);
  let budgetScopeType = $state<"total" | "category">("total");
  let budgetCategoryId = $state<string>("cat_food");
  let budgetLimitInput = $state<string>("");
  let showFabMenu = $state(false);

  // One category, tag or all-spending list stacked over this page. Summary stays mounted
  // underneath, so closing the list returns to the same sub-view at the same scroll position.
  type Drilldown = {
    filter: CategoryRecordsFilter;
    title: string;
    icon: string;
    color: string;
  };
  let drilldown = $state<Drilldown | null>(null);
  const drilldownPeriod = $derived<PeriodRange | null>(summary?.period ?? null);

  $effect(() => {
    drilldownBack.current = () => {
      if (drilldown === null) return false;
      drilldown = null;
      return true;
    };
    return () => {
      drilldownBack.current = null;
    };
  });

  // The Budgets robot sits on the Add budget button, so it only exists in that sub-view.
  // The clip window is the peek's height above the button's top edge; it holds the body
  // as the robot hops down behind the button when the FAB menu opens.
  const budgetRobotWindow = Math.ceil(peekHeightAt("info", BUDGET_ROBOT_WIDTH)) + 4;

  // The decorative robots. Overview's stands behind the treemap's top edge, Budgets' sits
  // on the Add budget button, and Compare's leans in from the side opposite the main hand.

  // Compare: the robot leans in from the side opposite the main hand, in its own strip below
  // the list, and slides in when the view opens.
  let sideIn = $state(false);
  let sidePose = $state<"wave" | "curious">("wave");
  const side = $derived(compareSide(hand));
  const sideSrc = $derived(
    asset(sidePose === "wave" ? "/mascot/robot/side-wave.webp" : "/mascot/robot/side-curious.webp")
  );
  // The strip reserves the picture's full height, so the robot is not cropped.
  const sideStripHeight = sidePeekHeight();

  $effect(() => {
    if (subView !== "compare") {
      sideIn = false;
      sidePose = "wave";
      return;
    }
    if (prefersReducedMotion()) {
      sideIn = true;
      return;
    }
    const frame = requestAnimationFrame(() => (sideIn = true));
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (subView !== "compare" || prefersReducedMotion()) return;
    const timer = setInterval(() => {
      sidePose = sidePose === "wave" ? "curious" : "wave";
    }, 4000);
    return () => clearInterval(timer);
  });

  // The treemap is drawn from the measured container width, at a fixed height.
  const TREEMAP_HEIGHT = 208;
  let treemapWidth = $state(0);

  const activeTotal = $derived(
    !summary
      ? 0
      : activeKind === "income"
        ? summary.incomeSatang
        : activeKind === "transfer"
          ? summary.transferSatang
          : summary.spendingSatang
  );

  // The tabs under the card: Summary, Compare and, for spending only, Budgets.
  const viewTabs = $derived.by<
    { id: "overview" | "compare" | "budgets"; key: "summary" | "compare" | "budgets" }[]
  >(() => {
    const tabs = [
      { id: "overview", key: "summary" },
      { id: "compare", key: "compare" },
    ] as { id: "overview" | "compare" | "budgets"; key: "summary" | "compare" | "budgets" }[];
    if (activeKind === "spending") tabs.push({ id: "budgets", key: "budgets" });
    return tabs;
  });

  type TreemapRow = {
    categoryId: string | null;
    label: string;
    icon: string;
    color: string;
    amountSatang: number;
    /** The part of the tile that is outside the budget (ADR 0019). */
    nonBudgetSatang: number;
    percentage: number;
    nonBudget: boolean;
  };

  // The treemap always shows categories: they split the total exactly, so each tile's area
  // matches its percentage. Tags can overlap or leave records out, so they stay in the list.
  const treemapRows = $derived.by<TreemapRow[]>(() => {
    if (!summary) return [];
    return summary.byCategory.map((row) => ({
      categoryId: row.categoryId,
      label: lang === "th" ? row.nameTh : row.nameEn,
      icon: row.icon,
      color: row.color,
      amountSatang: row.amountSatang,
      nonBudgetSatang: row.nonBudgetSatang ?? 0,
      percentage: row.percentage,
      nonBudget: row.nonBudget === true,
    }));
  });

  // White or near-black label, whichever contrasts more with the tile (WCAG relative luminance).
  // When the tile is mostly outside-budget, blend with the 28% dark overlay so the label stays readable.
  function labelColor(hex: string, darkOverlay = false): string {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return "#ffffff";
    const n = Number.parseInt(m[1], 16);
    const blend = (c: number, target: number) => (darkOverlay ? c * 0.72 + target * 0.28 : c);
    const r = blend((n >> 16) & 255, 15);
    const g = blend((n >> 8) & 255, 23);
    const b = blend(n & 255, 42);
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const onWhite = 1.05 / (l + 0.05);
    const onDark = (l + 0.05) / (0.0098 + 0.05);
    return onDark > onWhite ? "#18181b" : "#ffffff";
  }

  const treemapRects = $derived(
    treemapWidth > 0
      ? squarify(
          treemapRows.map((row) => ({
            value: row.amountSatang,
            item: row,
          })),
          treemapWidth,
          TREEMAP_HEIGHT
        )
      : []
  );

  // Budgets are spending only: leaving Spending while Budgets is open falls
  // back to the overview. The Add budget / Add record button only exists in
  // Budgets, so its menu never stays open behind another view.
  $effect(() => {
    if (activeKind !== "spending" && subView === "budgets") {
      subView = "overview";
    }
    if (subView !== "budgets") {
      showFabMenu = false;
    }
  });

  const maxBarSatang = $derived.by(() => {
    if (!compare || compare.bars.length === 0) return 100;
    const m = Math.max(
      compare.averageSatang,
      ...compare.bars.map((b) => b.amountSatang)
    );
    return Math.max(m, 100);
  });

  const avgPct = $derived(
    compare ? Math.min(95, (compare.averageSatang / maxBarSatang) * 100) : 0
  );

  async function submitBudget() {
    const num = Number.parseFloat(budgetLimitInput.replace(/,/g, ""));
    if (!Number.isFinite(num) || num <= 0) return;
    await onAddBudget({
      scopeType: budgetScopeType,
      scopeId: budgetScopeType === "category" ? budgetCategoryId : null,
      limitSatang: Math.round(num * 100),
    });
    budgetLimitInput = "";
    showBudgetForm = false;
  }

  // The Summary FAB's main action: Budgets is spending only, so switch the kind first.
  function openBudgetForm() {
    showFabMenu = false;
    if (activeKind !== "spending") onChangeKind("spending");
    subView = "budgets";
    showBudgetForm = true;
  }

  /** The non-budget key behind a computed `nonbudget:*` entry, or null for a category. */
  function nonBudgetKeyOf(categoryId: string | null): NonBudgetKey | null {
    const prefix = "nonbudget:";
    if (categoryId === null || !categoryId.startsWith(prefix)) return null;
    return categoryId.slice(prefix.length) as NonBudgetKey;
  }

  /** Opens the list of one category's records for the period Summary is showing. */
  function openCategoryRecords(
    categoryId: string | null,
    name: string,
    categoryIcon: string,
    categoryColor: string
  ) {
    const nonBudgetKey = nonBudgetKeyOf(categoryId);
    drilldown = {
      filter: nonBudgetKey
        ? { type: "non-budget", key: nonBudgetKey }
        : {
            type: "category",
            categoryId,
            kind: activeKind,
            // In All spending the row counts full amounts, so its list does too (ADR 0019).
            includeNonBudget,
          },
      title: name,
      icon: categoryIcon,
      color: categoryColor,
    };
  }

  function openTagRecords(tagId: string, name: string, tagColor: string) {
    drilldown = {
      // In All spending, a tag row counts full amounts and paybacks, so its list does too.
      filter: { type: "tag", tagId, kind: activeKind, includeNonBudget },
      title: `#${name}`,
      icon: "hash",
      color: tagColor,
    };
  }

  // A budget is spending only: a category budget opens that category, a tag budget its tag,
  // and the total budget every spending record of the period.
  function openBudgetRecords(b: BudgetItem) {
    if (b.scopeType === "tag" && b.scopeId) {
      drilldown = {
        filter: { type: "tag", tagId: b.scopeId, kind: "spending" },
        title: b.scopeLabel,
        icon: b.scopeIcon ?? "hash",
        color: b.scopeColor,
      };
      return;
    }
    if (b.scopeType === "category" && b.scopeId) {
      drilldown = {
        filter: { type: "category", categoryId: b.scopeId, kind: "spending" },
        title: b.scopeLabel,
        icon: b.scopeIcon ?? "leaf",
        color: b.scopeColor,
      };
      return;
    }
    drilldown = {
      filter: { type: "all-spending" },
      title: t(lang, "spending"),
      icon: b.scopeIcon ?? "wallet",
      color: b.scopeColor,
    };
  }
</script>

<div
  class="bg-[var(--bg-canvas)] min-h-screen"
  style="padding-bottom: calc(max(env(safe-area-inset-bottom), 24px) + {subView === 'budgets'
    ? 140
    : 88}px);"
>
  <!-- Sticky top bar: back to Home, with a compact month selector in the centre and the
       non-budget pill on the right, because it changes the headline card (ADR 0013). -->
  <header
    class="sticky top-0 z-30 text-white px-3 pb-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <button
      type="button"
      data-summary-back
      onclick={onBack}
      class="justify-self-start size-11 shrink-0 rounded-full flex items-center justify-center active:bg-black/15"
      aria-label={lang === "th" ? "กลับ" : "Back"}
    >
      <Icon name="chevron-left" class="size-6" />
    </button>
    <div class="flex min-w-0 items-center rounded-full bg-black/15 px-0.5">
      <button
        type="button"
        onclick={onPrevPeriod}
        class="size-8 shrink-0 rounded-full flex items-center justify-center active:bg-black/15"
        aria-label="Previous"
      >
        <Icon name="chevron-left" class="size-4" />
      </button>
      <button
        type="button"
        onclick={onOpenMonthPicker}
        class="max-w-40 truncate rounded-full px-1.5 py-1 text-sm font-extrabold tracking-tight active:bg-black/15"
      >
        {summary ? periodLabel : "..."}
      </button>
      <button
        type="button"
        onclick={onNextPeriod}
        class="size-8 shrink-0 rounded-full flex items-center justify-center active:bg-black/15"
        aria-label="Next"
      >
        <Icon name="chevron-right" class="size-4" />
      </button>
    </div>
    <button
      type="button"
      data-non-budget-toggle
      aria-pressed={budgetView === "budget" ? "true" : "false"}
      aria-label={budgetView === "budget" ? t(lang, "budgetView") : t(lang, "allSpending")}
      onclick={() => onToggleBudgetView()}
      class="justify-self-end inline-flex min-h-11 items-center"
    >
      <span
        class="h-8 rounded-full px-1.5 inline-flex items-center gap-0.5 text-[11px] font-bold whitespace-nowrap {budgetView === 'budget'
          ? 'bg-white text-zinc-900 border border-white'
          : 'bg-black/30 border border-white/60 text-white'}"
      >
        {#if budgetView === "budget"}
          <Icon name="circle-check" class="size-3.5 shrink-0" />
        {:else}
          <span class="size-3.5 shrink-0 rounded-full border-2 border-current" aria-hidden="true"></span>
        {/if}
        <span>{budgetView === "budget" ? t(lang, "budgetView") : t(lang, "allSpending")}</span>
      </span>
    </button>
  </header>

  <!-- Income / Spending / Left over card -->
  {#if summary}
    <div class="bg-white text-[#18181b] px-5 pt-4 pb-0 rounded-b-3xl shadow-sm border-b border-[var(--border-subtle)]">
      <div class="grid grid-cols-2 gap-4 text-center">
        <div>
          <div class="ds-meta text-xs text-zinc-500 font-medium">↓ {t(lang, "income")}</div>
          <div class="text-lg font-extrabold text-emerald-600">
            {formatBaht(summary.incomeSatang)}
          </div>
        </div>
        <div class="border-l border-zinc-200">
          <div class="ds-meta text-xs text-zinc-500 font-medium">↑ {t(lang, "spending")}</div>
          <div class="text-lg font-extrabold text-[#18181b]">
            {formatBaht(summary.spendingSatang)}
          </div>
        </div>
      </div>
      <div class="text-center text-xs text-zinc-600 mt-1.5 mb-3">
        {t(lang, "leftOver")}:
        <span class="font-bold text-[#18181b]">
          {formatBaht(summary.remainingSatang, true)}
        </span>
      </div>

      <!-- 3-way pill tabs -->
      <div class="flex justify-center">
        <div class="inline-flex bg-zinc-100 rounded-t-2xl overflow-hidden text-xs font-bold">
          {#each (["spending", "income", "transfer"] as const) as k}
            <button
              type="button"
              data-summary-tab={k}
              onclick={() => onChangeKind(k)}
              class="px-5 py-2.5 transition-colors {activeKind === k ? 'rounded-t-2xl' : 'text-zinc-600'}"
              style={activeKind === k
                ? "background-color: var(--summary-tab-active-bg); color: var(--summary-tab-active-text);"
                : ""}
            >
              {t(lang, k === "transfer" ? "transfers" : k)}
            </button>
          {/each}
        </div>
      </div>
    </div>
  {/if}

  <!-- The view tabs under the card: Summary, Compare and, for spending, Budgets. Always
       rendered so switching or opening straight into Budgets never shifts the layout. -->
  <div
    data-summary-view-tabs
    class="mx-4 mt-4 flex items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1"
  >
    {#each viewTabs as tab (tab.id)}
      <button
        type="button"
        data-summary-view={tab.id}
        aria-pressed={subView === tab.id ? "true" : "false"}
        onclick={() => (subView = tab.id)}
        class="min-h-10 flex-1 rounded-xl px-3 text-sm font-bold transition-colors {subView ===
        tab.id
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xs'
          : 'text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)]'}"
      >
        {t(lang, tab.key)}
      </button>
    {/each}
  </div>

  {#if subView === "overview" && summary}
    <!-- The period total, then the treemap. The row stops short of the right edge, clearing
         the robot that peeks above the treemap. -->
    <div class="pl-4 pr-[100px] mt-4 min-h-11 flex items-center">
      <div class="text-xl font-extrabold text-[var(--text-primary)]">
        {formatBaht(activeTotal, true)}
      </div>
    </div>
    <!-- Treemap: one tile per category, sized by amount. The robot rises behind its
         top-right edge, and the solid card hides its lower body. -->
    <div class="relative mx-4 mt-3">
      {#if treemapRows.length === 0 || activeTotal <= 0}
        <div class="relative z-10 h-52 rounded-2xl border border-dashed border-[var(--border-strong)] flex items-center justify-center">
          <p class="text-center text-sm text-[var(--text-muted)] px-6">
            {t(lang, "noRecords")}
          </p>
        </div>
      {:else}
        <div
          data-summary-treemap
          class="relative z-10 h-52 rounded-2xl overflow-hidden bg-[var(--bg-card)]"
          bind:clientWidth={treemapWidth}
        >
          {#each treemapRects as rect}
            {@const label = rect.item.label}
            {@const pct = rect.item.percentage.toFixed(0)}
            {@const nb = rect.item.nonBudgetSatang}
            {@const nbRatio = rect.item.amountSatang > 0
              ? Math.min(1, Math.max(0, nb / rect.item.amountSatang))
              : 0}
            {@const normalRatio = 1 - nbRatio}
            {@const nbEdge = normalRatio > 0
              ? rect.w >= rect.h
                ? " border-left: 1px solid rgba(255, 255, 255, 0.45);"
                : " border-top: 1px solid rgba(255, 255, 255, 0.45);"
              : ""}
            {@const nbGeometry = rect.w >= rect.h
              ? `right: 0; top: 0; bottom: 0; width: ${nbRatio * 100}%;${nbEdge}`
              : `left: 0; right: 0; bottom: 0; height: ${nbRatio * 100}%;${nbEdge}`}
            {@const description = `${label}, ${formatBaht(rect.item.amountSatang, true)}, ${pct}%${
              nb > 0
                ? ` · ${t(lang, "nonBudgetPart").replace("{amount}", formatBaht(nb, true))}`
                : ""
            }`}
            <button
              type="button"
              data-treemap-category={rect.item.categoryId ?? "uncategorized"}
              class="absolute overflow-hidden rounded-md text-left active:opacity-75"
              style="left: {rect.x}px; top: {rect.y}px; width: {rect.w}px; height: {rect.h}px; background-color: {rect.item.color};"
              title={description}
              aria-label={description}
              onclick={() =>
                openCategoryRecords(rect.item.categoryId, label, rect.item.icon, rect.item.color)}
            >
              {#if nbRatio > 0}
                <!-- The outside-budget part of this category, drawn along the tile's longer
                     axis so the normal part keeps its own colour. -->
                <span
                  data-treemap-nonbudget
                  class="pointer-events-none absolute"
                  style="{nbGeometry} background-color: rgba(15, 23, 42, 0.28); background-image: repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.35) 0 5px, transparent 5px 10px);"
                ></span>
              {/if}
              {#if rect.w >= 56 && rect.h >= 36}
                <div
                  class="absolute inset-x-1.5 top-1 z-10 leading-tight"
                  style="color: {labelColor(rect.item.color, nbRatio >= 0.85)};"
                >
                  {#if rect.w >= 88 && rect.h >= 44}
                    <div class="text-[11px] font-bold truncate">{label}</div>
                  {/if}
                  <div class="text-[10px] font-semibold opacity-90">{pct}%</div>
                </div>
              {/if}
            </button>
          {/each}
        </div>
        <PeekRobot variant="info" placement="top" side="right" width={80} />
      {/if}
    </div>

    <!-- By Category / By Tag tabs -->
    <div class="grid grid-cols-2 border-b border-[var(--border-subtle)] mx-4 mt-4 text-sm font-bold">
      <button
        type="button"
        onclick={() => (groupTab = "category")}
        class="py-2.5 border-b-2 transition-colors {groupTab === 'category'
          ? 'border-[var(--brand)] text-[var(--text-primary)]'
          : 'border-transparent text-[var(--text-muted)]'}"
      >
        {t(lang, "byCategory")}
      </button>
      <button
        type="button"
        onclick={() => (groupTab = "tag")}
        class="py-2.5 border-b-2 transition-colors {groupTab === 'tag'
          ? 'border-[var(--brand)] text-[var(--text-primary)]'
          : 'border-transparent text-[var(--text-muted)]'}"
      >
        # {t(lang, "byTag")}
      </button>
    </div>

    <div class="px-4 mt-3 space-y-2">
      {#if groupTab === "category"}
        {#if summary.byCategory.length > 0}
          {#each summary.byCategory as row}
            <button
              type="button"
              data-category-row={row.categoryId ?? "uncategorized"}
              onclick={() =>
                openCategoryRecords(
                  row.categoryId,
                  lang === "th" ? row.nameTh : row.nameEn,
                  row.icon,
                  row.color
                )}
              class="w-full flex items-center justify-between rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 text-left shadow-xs active:bg-[var(--bg-card-sub)]"
            >
              <div class="flex items-center gap-3">
                <CategoryIcon icon={row.icon} color={row.color} size="sm" />
                <div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-sm font-semibold text-[var(--text-primary)]">
                      {lang === "th" ? row.nameTh : row.nameEn}
                    </span>
                    {#if (row.nonBudgetSatang ?? 0) > 0}
                      <span
                        data-non-budget-chip
                        class="shrink-0 rounded-full border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]"
                      >
                        {t(lang, "nonBudgetPart").replace(
                          "{amount}",
                          formatBaht(row.nonBudgetSatang ?? 0, true)
                        )}
                      </span>
                    {:else if row.nonBudget}
                      <span
                        data-non-budget-chip
                        class="shrink-0 rounded-full border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]"
                      >
                        {t(lang, "notInBudget")}
                      </span>
                    {/if}
                  </div>
                  <div class="text-xs text-[var(--text-muted)]">
                    {row.percentage.toFixed(1)}% · {row.count}
                  </div>
                </div>
              </div>
              <div class="text-sm font-bold text-[var(--text-primary)]">
                {formatBaht(row.amountSatang, true)}
              </div>
            </button>
          {/each}
        {/if}
      {:else if summary.byTag.length > 0}
        {#each summary.byTag as row}
          <button
            type="button"
            data-tag-row={row.tagId}
            onclick={() => openTagRecords(row.tagId, row.name, row.color)}
            class="w-full flex items-center justify-between rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 text-left shadow-xs active:bg-[var(--bg-card-sub)]"
          >
            <div class="flex items-center gap-3">
              <CategoryIcon icon="hash" color={row.color} size="sm" />
              <div>
                <div class="text-sm font-semibold text-[var(--text-primary)]">#{row.name}</div>
                <div class="text-xs text-[var(--text-muted)]">
                  {row.percentage.toFixed(1)}% · {row.count}
                </div>
              </div>
            </div>
            <div class="text-sm font-bold text-[var(--text-primary)]">
              {formatBaht(row.amountSatang, true)}
            </div>
          </button>
        {/each}
      {/if}
    </div>
  {:else if subView === "compare" && compare}
    <div class="mx-4 mt-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-4 shadow-xs">
      <div class="flex items-center justify-between">
        <div>
          <div class="text-xs text-[var(--text-muted)]">{t(lang, "average")}</div>
          <div class="text-base font-bold text-[var(--brand-text)]">
            {formatBaht(compare.averageSatang, true)}
          </div>
        </div>
        <div class="text-right">
          <div class="text-xs text-[var(--text-muted)]">{t(lang, "versusAverage")}</div>
          <div
            class="text-sm font-bold {compare.deltaVsAverageSatang > 0
              ? 'text-rose-500'
              : 'text-emerald-500'}"
          >
            {compare.deltaVsAverageSatang >= 0 ? "▲" : "▼"}
            {formatBaht(Math.abs(compare.deltaVsAverageSatang), true)}
          </div>
        </div>
      </div>

      <div class="relative h-48 pt-6 flex items-end justify-between gap-2">
        <div
          class="absolute left-0 right-0 border-t border-dashed border-[var(--brand)] pointer-events-none opacity-75"
          style="bottom: calc({avgPct}% * 0.78 + 24px);"
        ></div>

        {#each compare.bars as bar}
          {@const hPct = Math.max(4, (bar.amountSatang / maxBarSatang) * 100)}
          <div class="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
            <span class="text-[10px] text-[var(--text-secondary)] font-medium">
              {bar.amountSatang > 0 ? formatBaht(bar.amountSatang) : ""}
            </span>
            <div class="w-full flex items-end justify-center h-32">
              <div
                class="w-7 rounded-t-lg transition-all"
                style="height: {hPct}%; background-color: {bar.isCurrent ? 'var(--brand)' : 'var(--bar-inactive)'};"
              ></div>
            </div>
            <span
              class="text-[11px] {bar.isCurrent
                ? 'text-[var(--brand-text)] font-bold'
                : 'text-[var(--text-muted)]'}"
            >
              {bar.label.split(" ")[0]}
            </span>
          </div>
        {/each}
      </div>
    </div>

    <!-- The current month's total, below the chart. -->
    <div class="relative mx-4 mt-7">
      <div
        data-compare-current
        class="relative z-10 min-h-14 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 shadow-xs flex items-center justify-between"
      >
        <span class="text-xs font-semibold text-[var(--text-muted)]">{t(lang, "current")}</span>
        <span class="text-base font-bold text-[var(--text-primary)]">
          {formatBaht(compare.currentSatang, true)}
        </span>
      </div>
    </div>

    <!-- The robot leans in from the screen edge opposite the main hand, in its own strip below
         the current month's total, so it never covers the chart or a row, and the page's bottom
         padding keeps it above the FAB. It slides in from the edge when Compare opens. The
         strip is the side art's full height, so the whole robot shows; only the slide-in is
         clipped, across the strip's width. -->
    <div
      class="pointer-events-none relative mt-4 overflow-x-clip"
      style="height: {sideStripHeight}px;"
      aria-hidden="true"
    >
      <div
        data-compare-side
        class="absolute top-0 w-[104px] transition-transform duration-500 ease-out motion-reduce:transition-none"
        style="{side}: 0; transform: translateX({sideIn ? 0 : side === 'left' ? '-110%' : '110%'});"
      >
        <img
          src={sideSrc}
          alt=""
          draggable="false"
          class="block h-auto w-full"
          style={side === "right" ? "transform: scaleX(-1);" : ""}
        />
      </div>
    </div>
  {:else if subView === "budgets"}
    <div class="px-4 mt-5 space-y-4">
      {#if showBudgetForm}
        <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--brand-border)] p-4 space-y-3 shadow-xs">
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => (budgetScopeType = "total")}
              class="py-2 rounded-xl text-xs font-bold {budgetScopeType === 'total'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
            >
              {t(lang, "totalSpending")}
            </button>
            <button
              type="button"
              onclick={() => (budgetScopeType = "category")}
              class="py-2 rounded-xl text-xs font-bold {budgetScopeType === 'category'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
            >
              {t(lang, "byCategory")}
            </button>
          </div>

          {#if budgetScopeType === "category"}
            <select
              bind:value={budgetCategoryId}
              class="w-full rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
            >
              {#each categories.filter((c) => c.kind === "spending") as c}
                <option value={c.id}>{lang === "th" ? c.nameTh : c.nameEn}</option>
              {/each}
            </select>
          {/if}

          <input
            type="text"
            inputmode="decimal"
            autocomplete="off"
            value={budgetLimitInput}
            oninput={(event) => {
              budgetLimitInput = applyGroupedDecimalInput(event.currentTarget, 2);
            }}
            onfocus={(event) => event.currentTarget.select()}
            placeholder="5000"
            class="w-full rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
          />

          <button
            type="button"
            onclick={submitBudget}
            class="w-full py-2.5 rounded-xl font-bold text-sm"
            style="background-color: var(--btn-contrast-bg); color: var(--btn-contrast-text);"
          >
            {t(lang, "save")}
          </button>
        </div>
      {/if}

      {#if budgets.length > 0}
        {#each budgets as b (b.id)}
          {@render budgetCard(b)}
        {/each}
      {/if}

      {#if budgets.length === 0}
        <div
          data-empty-budgets
          class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-5 py-10 text-center shadow-xs"
        >
          <p class="text-sm text-[var(--text-muted)]">
            {lang === "th"
              ? "ตั้งงบประมาณรายเดือนฟรี ไม่จำกัดหมวดหมู่"
              : "Create free monthly budgets with daily pace alerts."}
          </p>
        </div>
      {/if}
    </div>
  {/if}

  <!-- Add budget | Add record, the same split FAB Home uses, floating above the page.
       Budgets only (#1288): on the overview and Compare nothing floats over the last row. -->
  {#if subView === "budgets"}
    {#if showFabMenu}
      <button
        type="button"
        onclick={() => (showFabMenu = false)}
        class="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs"
        aria-label={t(lang, "close")}
      ></button>
      <div class="fixed right-4 bottom-36 z-40 flex flex-col items-end gap-3">
        <button
          type="button"
          onclick={() => {
            showFabMenu = false;
            onAddRecord();
          }}
          class="flex items-center gap-3 text-sm font-bold text-white"
        >
          <span>{t(lang, "addRecord")}</span>
          <span class="size-11 rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] flex items-center justify-center shadow-lg">
            <Icon name="pen-line" class="size-5" />
          </span>
        </button>
      </div>
    {/if}
    <div
      data-summary-fab
      class="fixed right-4 {showFabMenu ? 'z-30' : 'z-40'}"
      style="bottom: calc(max(env(safe-area-inset-bottom), 20px) + 64px);"
    >
      <div class="relative">
        <!-- The Budgets robot sits on the button's top edge. The window clips it at that
             edge, so when the FAB menu opens the robot slides down out of sight behind
             the button and the options above it stay clear. Decorative only. -->
        <div
          data-budget-robot
          class="pointer-events-none absolute bottom-full right-0 w-[76px] overflow-hidden"
          style="height: {budgetRobotWindow}px;"
          aria-hidden="true"
        >
          <div
            class="absolute inset-0 transition-transform ease-in motion-reduce:transition-none"
            style="transition-duration: {BUDGET_ROBOT_HOP_MS}ms; transform: translateY({showFabMenu
              ? 100
              : 0}%);"
          >
            <PeekRobot
              variant="info"
              placement="hero"
              side="right"
              edgeOffset={0}
              width={BUDGET_ROBOT_WIDTH}
              enter="pop"
            />
          </div>
        </div>
        <div class="relative z-10">
          <SplitActionButton
            label={t(lang, "addBudget")}
            icon="plus"
            menuOpen={showFabMenu}
            onPrimary={openBudgetForm}
            onToggleMenu={() => (showFabMenu = !showFabMenu)}
          />
        </div>
      </div>
    </div>
  {/if}

  {#snippet budgetCard(b: BudgetItem)}
    {@const clampedPct = Math.min(100, b.spentPct)}
    {@const arcLen = Math.PI * 76}
    {@const dashFilled = (clampedPct / 100) * arcLen}
    {@const paceAngle = Math.PI - (b.todayPacePct / 100) * Math.PI}
    {@const paceX = 100 + 76 * Math.cos(paceAngle)}
    {@const paceY = 100 - 76 * Math.sin(paceAngle)}
    {@const over = b.spentSatang > b.limitSatang}
    {@const near = b.spentPct >= b.alertThresholdPct}

    <div data-budget-card class="relative z-10">
      <!-- The whole card opens the budget's records; the delete button sits above it. -->
      <button
        type="button"
        data-budget-open={b.id}
        onclick={() => openBudgetRecords(b)}
        class="w-full rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 text-left shadow-xs active:bg-[var(--bg-card-sub)]"
      >
        <div class="flex items-center justify-between pr-11">
          <div class="flex items-center gap-2.5">
            <CategoryIcon
              icon={b.scopeIcon ?? "wallet"}
              color={b.scopeColor}
              size="sm"
            />
            <span class="font-semibold text-[var(--text-primary)] text-sm">{b.scopeLabel}</span>
          </div>
        </div>

        <div class="flex flex-col items-center">
          <svg viewBox="0 0 200 118" class="w-56">
            <path
              d="M 24 100 A 76 76 0 0 1 176 100"
              fill="none"
              stroke="var(--track-muted)"
              stroke-width="16"
              stroke-linecap="round"
            />
            <path
              d="M 24 100 A 76 76 0 0 1 176 100"
              fill="none"
              stroke={over ? "#f43f5e" : near ? "var(--brand)" : "#22c55e"}
              stroke-width="16"
              stroke-linecap="round"
              stroke-dasharray="{dashFilled} {arcLen}"
            />
            <circle cx={paceX} cy={paceY} r="5" fill="#ffffff" stroke="var(--text-primary)" stroke-width="2" />
          </svg>
          <div class="-mt-12 text-center">
            <div class="text-xs text-[var(--text-muted)]">{t(lang, "spent")}</div>
            <div class="text-2xl font-extrabold text-[var(--text-primary)]">
              {formatBaht(b.spentSatang, true)}
            </div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">
              {t(lang, "remaining")} {formatBaht(b.remainingSatang)} / {formatBaht(b.limitSatang)}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-center">
          <div>
            <div class="text-[11px] text-[var(--text-muted)]">
              {lang === "th" ? "เฉลี่ยใช้/วัน" : "Avg. daily spent"}
            </div>
            <div class="text-sm font-bold text-[var(--text-primary)]">
              {formatBaht(b.avgDailySpentSatang, true)}
            </div>
          </div>
          <div class="border-l border-[var(--border-subtle)]">
            <div class="text-[11px] text-[var(--text-muted)]">
              {lang === "th" ? "ใช้ได้/วัน" : "Avg. daily left"}
            </div>
            <div class="text-sm font-bold text-emerald-500">
              {formatBaht(b.avgDailyRemainingSatang, true)}
            </div>
          </div>
        </div>
      </button>

      <button
        type="button"
        onclick={() => onDeleteBudget(b.id)}
        class="absolute right-2.5 top-2.5 z-10 flex size-11 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-black/5 hover:text-rose-500"
        aria-label={t(lang, "delete")}
      >
        <Icon name="trash" class="size-4" />
      </button>
    </div>
  {/snippet}

  {#if drilldown && drilldownPeriod}
    <CategoryRecordsView
      {lang}
      filter={drilldown.filter}
      title={drilldown.title}
      icon={drilldown.icon}
      color={drilldown.color}
      period={drilldownPeriod}
      {periodLabel}
      {records}
      {categories}
      {accounts}
      {pockets}
      {theme}
      onBack={() => (drilldown = null)}
      {onOpenRecord}
      {onSwipeDelete}
    />
  {/if}
</div>
