<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import Numpad from "./Numpad.svelte";
  import { api } from "$lib/api";
  import { applyReconcileKey } from "$lib/amountInput";
  import { padKeyTouches, reconcilePadValue } from "$lib/reconcilePad";
  import { evalCalcExpression, formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { HoldingItem } from "$lib/types";

  let {
    lang,
    holding,
    walletName,
    position,
    total,
    backHandler,
    onSaved,
    onSkip,
    onBack,
    onQuit,
    onUnits,
    onGone,
  }: {
    lang: "en" | "th";
    holding: HoldingItem;
    walletName: string;
    position: number;
    total: number;
    /** Android's Back closes the open pad first; the session's Back chain then goes on (ADR 0021). */
    backHandler: { current: (() => boolean) | null };
    onSaved: (outcome: "updated" | "checked") => void;
    onSkip: () => void;
    onBack: (() => void) | null;
    onQuit: () => void;
    /** Opens the holding sheet, where the units change (a sale, or a correction). */
    onUnits: () => void;
    /** The holding is no longer on the wallets: the session reloads and marks it gone. */
    onGone: () => void;
  } = $props();

  // The old value opens selected, so the first digit replaces it; an untouched pad follows
  // the live value (the same rule as ReconcileSheet, ADR 0021).
  const startValue = untrack(() => holding.valueSatang);
  let expr = $state<string>(startValue === null ? "" : String(startValue / 100));
  let replacing = $state<boolean>(startValue !== null);
  let touched = $state<boolean>(false);
  let padOpen = $state<boolean>(true);
  let saving = $state<boolean>(false);
  let submitError = $state<string | null>(null);

  $effect(() => {
    const next = reconcilePadValue(untrack(() => expr), touched, holding.valueSatang);
    if (next === untrack(() => expr)) return;
    expr = next;
    replacing = true;
  });

  $effect(() => {
    backHandler.current = () => {
      if (!padOpen) return false;
      padOpen = false;
      return true;
    };
    return () => {
      backHandler.current = null;
    };
  });

  const fieldSatang = $derived(Math.round((evalCalcExpression(expr) ?? 0) * 100));
  const canSave = $derived(!saving && fieldSatang > 0);

  const sourceLine = $derived.by(() => {
    if (holding.priceSource === "feed") return t(lang, "valueFromFeed");
    if (holding.priceSource === "buy") return t(lang, "valueFromBuy");
    if (holding.priceSource === "check" && holding.valueAsOf !== null) {
      return t(lang, "valueFromCheck").replace("{date}", formatShortDate(holding.valueAsOf.slice(0, 10), lang));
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

  function closePad() {
    padOpen = false;
  }

  /** Opening the pad on an untouched old value selects it again, so the next digit replaces it. */
  function togglePad() {
    if (!padOpen && !touched) replacing = true;
    padOpen = !padOpen;
  }

  function openUnits() {
    padOpen = false;
    onUnits();
  }

  function messageFor(cause: unknown): string {
    const code = String(cause);
    if (code.includes("units_invalid")) return t(lang, "unitsInvalid");
    if (code.includes("amount_invalid")) return t(lang, "amountInvalid");
    if (code.includes("unknown_holding")) return t(lang, "unknownHolding");
    return t(lang, "error");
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
      submitError = messageFor(error);
      saving = false;
      if (String(error).includes("unknown_holding")) onGone();
    }
  }
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain">
  <header
    class="text-white px-3 pb-0 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    {#if onBack !== null}
      <button type="button" data-session-back onclick={onBack} disabled={saving} class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15 disabled:opacity-40">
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
      <button type="button" data-session-skip onclick={onSkip} disabled={saving} class="h-10 rounded-full px-2 text-sm font-bold active:bg-black/15 disabled:opacity-40">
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
    <div class="rounded-2xl border-2 bg-[var(--bg-input)] p-4 {padOpen ? 'border-[var(--brand)]' : 'border-[var(--border-strong)]'}">
      <button type="button" data-session-value onclick={togglePad} class="block w-full text-left">
        <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "valueNow")}</div>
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
      </button>
      <div class="mt-1 flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
        <span>{holding.units} {holding.symbol}</span>
        <button type="button" data-session-units onclick={openUnits} class="font-bold text-[var(--brand-text)] underline">
          {t(lang, "unitsChanged")}
        </button>
      </div>
    </div>
    {#if submitError}
      <p class="px-1 text-sm font-semibold text-rose-500" role="status">{submitError}</p>
    {/if}
  </div>

  {#if padOpen}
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
      onDone={closePad}
      onSubmit={save}
    />
  {:else}
    <div class="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0" style="padding-bottom: max(env(safe-area-inset-bottom), 24px);">
      <button
        type="button"
        data-session-save
        onclick={save}
        disabled={!canSave}
        class="w-full rounded-full bg-[var(--brand)] py-3.5 text-base font-bold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)] disabled:opacity-40"
      >
        {t(lang, "save")}
      </button>
    </div>
  {/if}
</div>
