<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import Numpad from "./Numpad.svelte";
  import { api } from "$lib/api";
  import { applyReconcileKey } from "$lib/amountInput";
  import { padKeyTouches, reconcilePadValue } from "$lib/reconcilePad";
  import { evalCalcExpression, formatBaht } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { HoldingItem } from "$lib/types";

  let {
    lang,
    holding,
    walletName,
    position,
    total,
    onSaved,
    onSkip,
    onBack,
    onQuit,
    onUnits,
  }: {
    lang: "en" | "th";
    holding: HoldingItem;
    walletName: string;
    position: number;
    total: number;
    onSaved: (outcome: "updated" | "checked") => void;
    onSkip: () => void;
    onBack: (() => void) | null;
    onQuit: () => void;
    /** Opens the holding sheet, where the units change (a sale, or a correction). */
    onUnits: () => void;
  } = $props();

  // The old value opens selected, so the first digit replaces it; an untouched pad follows
  // the live value (the same rule as ReconcileSheet, ADR 0021).
  const startValue = untrack(() => holding.valueSatang);
  let expr = $state<string>(startValue === null ? "" : String(startValue / 100));
  let replacing = $state<boolean>(startValue !== null);
  let touched = $state<boolean>(false);
  let saving = $state<boolean>(false);
  let submitError = $state<string | null>(null);

  $effect(() => {
    const next = reconcilePadValue(untrack(() => expr), touched, holding.valueSatang);
    if (next === untrack(() => expr)) return;
    expr = next;
    replacing = true;
  });

  const fieldSatang = $derived(Math.round((evalCalcExpression(expr) ?? 0) * 100));
  const canSave = $derived(!saving && fieldSatang > 0);

  const sourceLine = $derived.by(() => {
    if (holding.priceSource === "feed") return t(lang, "valueFromFeed");
    if (holding.priceSource === "buy") return t(lang, "valueFromBuy");
    if (holding.priceSource === "check" && holding.valueAsOf !== null) {
      return t(lang, "valueFromCheck").replace("{date}", holding.valueAsOf.slice(0, 10));
    }
    return t(lang, "sessionValueNow");
  });

  function tapKey(key: string) {
    if (key === "=") {
      const value = evalCalcExpression(expr);
      if (value !== null) expr = String(value);
      replacing = false;
      return;
    }
    const next = applyReconcileKey(expr, key, replacing);
    expr = next.expr;
    replacing = next.replacing;
  }

  async function save() {
    if (!canSave) return;
    saving = true;
    submitError = null;
    // Equal to the value on screen is a check that keeps the value deriving (HoldingSheet's rule).
    const equal = holding.valueSatang !== null && fieldSatang === holding.valueSatang;
    try {
      await api.updateHolding({
        holdingId: holding.id,
        name: holding.name,
        units: holding.units,
        valueSatang: equal ? null : fieldSatang,
        costSatang: holding.costSatang,
      });
      onSaved(equal ? "checked" : "updated");
    } catch (error) {
      submitError = String(error);
      saving = false;
    }
  }
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain">
  <header
    class="text-white px-3 pb-0 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    {#if onBack !== null}
      <button type="button" data-session-back onclick={onBack} class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15">
        ‹ {t(lang, "back")}
      </button>
    {:else}
      <div class="size-10"></div>
    {/if}
    <div class="min-w-0 text-center">
      <div class="truncate text-sm font-extrabold">{holding.name}</div>
      <div class="truncate text-[11px] font-semibold text-white/85">{walletName}</div>
      <div class="mx-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-white/30">
        <div class="h-full rounded-full bg-white" style="width: {(position / total) * 100}%"></div>
      </div>
      <div class="text-[11px] font-semibold text-white/85">
        {t(lang, "sessionStepOf").replace("{n}", String(position)).replace("{total}", String(total))}
      </div>
    </div>
    <div class="flex items-center gap-1">
      <button type="button" data-session-skip onclick={onSkip} class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15">
        {t(lang, "skip")}
      </button>
      <button
        type="button"
        data-session-quit
        onclick={onQuit}
        class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
        aria-label={t(lang, "close")}
      >
        <Icon name="x" class="size-6" />
      </button>
    </div>
  </header>

  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
    <div class="rounded-2xl border-2 border-[var(--border-strong)] bg-[var(--bg-input)] p-4">
      <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "actualBalance")}</div>
      <div class="mt-1 flex items-center gap-1.5">
        <span
          data-reconcile-selected={replacing ? "" : undefined}
          class="rounded-lg text-4xl font-extrabold tracking-tight {replacing ? 'bg-[var(--brand-border)] px-1' : ''}"
        >
          {expr === "" ? t(lang, "sessionValueNow") : formatBaht(fieldSatang)}
        </span>
        <span class="text-2xl font-bold text-[var(--text-muted)]">฿</span>
      </div>
      <div class="mt-1 text-xs text-[var(--text-muted)]">{sourceLine}</div>
      <div class="mt-1 flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
        <span>{holding.units} {holding.symbol}</span>
        <button type="button" data-session-units onclick={onUnits} class="font-bold text-[var(--brand-text)] underline">
          {t(lang, "unitsChanged")}
        </button>
      </div>
    </div>
    {#if submitError}
      <p class="px-1 text-sm font-semibold text-rose-500" role="status">{submitError}</p>
    {/if}
  </div>

  <Numpad
    {lang}
    satangValue={fieldSatang}
    {saving}
    submitDisabled={!canSave}
    onKey={(key) => {
      if (padKeyTouches(key)) touched = true;
      tapKey(key);
    }}
    onInput={(value) => {
      touched = true;
      expr = value;
      replacing = false;
    }}
    onDone={() => {}}
    onSubmit={save}
  />
</div>
