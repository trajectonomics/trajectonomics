<script lang="ts">
  // The add-holding form's name input with symbol suggestions under it (ADR 0014). The input stays
  // free text: an unknown symbol is fine, and a failed catalogue fetch leaves a plain text field.
  //
  // ARIA combobox: the input owns the keyboard (Arrow keys move the active row, Enter picks,
  // Escape closes) and the rows are the listbox options, so screen readers follow the active row
  // without the focus leaving the field.
  import type { Snippet } from "svelte";
  import { loadCatalogue, mergeCatalogue, searchInstruments, type AssetClass, type Instrument } from "$lib/instrumentSearch";
  import { api } from "$lib/api";
  import { t } from "$lib/i18n";

  let {
    lang,
    id,
    value,
    onValue,
    placeholder = "",
    maxlength,
    inputClass,
    own = [],
    assetClasses,
    prefix,
  }: {
    lang: "en" | "th";
    id: string;
    value: string;
    onValue: (next: string) => void;
    placeholder?: string;
    maxlength?: number;
    /** The input's full class list, so each form keeps its own padding and background. */
    inputClass: string;
    /** The person's existing holding names, from any Wallet. */
    own?: readonly string[];
    /** The Wallet app's asset classes; when given, other catalogue classes are hidden. */
    assetClasses?: readonly AssetClass[];
    /** An optional leading decoration (the holding picture) inside the input. */
    prefix?: Snippet;
  } = $props();

  const CLASS_LABEL: Readonly<Record<AssetClass, "assetFund" | "assetStock" | "assetCrypto" | "assetGold">> =
    Object.freeze({
      fund: "assetFund",
      stock: "assetStock",
      crypto: "assetCrypto",
      gold: "assetGold",
    });

  let root = $state<HTMLDivElement | null>(null);
  let open = $state(false);
  let active = $state(-1);
  let catalogue = $state<readonly Instrument[]>([]);
  let loading = false;

  const listId = $derived(`${id}-symbol-list`);
  const optionId = (index: number) => `${id}-symbol-option-${index}`;
  const results = $derived(
    searchInstruments(value, { own, catalogue, assetClasses, limit: 6 }),
  );
  const showList = $derived(open && results.length > 0);

  /** The catalogue loads on the form's first focus/keystroke, never before. */
  async function ensureCatalogue() {
    if (loading || catalogue.length > 0) return;
    loading = true;
    try {
      const bundled = await loadCatalogue();
      let feed: Awaited<ReturnType<typeof api.priceFeedInstruments>> = [];
      try {
        feed = await api.priceFeedInstruments();
      } catch {
        // The stored price files only add suggestions; the bundled list stands alone.
      }
      catalogue = mergeCatalogue(bundled, feed);
    } finally {
      loading = false;
    }
  }

  function nameFor(instrument: Instrument): string {
    if (lang === "th") return instrument.nameTh ?? instrument.nameEn ?? "";
    return instrument.nameEn ?? instrument.nameTh ?? "";
  }

  function pick(instrument: Instrument) {
    value = instrument.symbol;
    onValue(instrument.symbol);
    open = false;
    active = -1;
  }

  function onInput(event: Event) {
    const next = (event.currentTarget as HTMLInputElement).value;
    value = next;
    onValue(next);
    active = -1;
    open = true;
    void ensureCatalogue();
  }

  function onFocus() {
    open = true;
    void ensureCatalogue();
  }

  function onBlur(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next instanceof Node && root?.contains(next)) return;
    open = false;
    active = -1;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (showList) {
        event.preventDefault();
        event.stopPropagation();
        open = false;
        active = -1;
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!showList) {
        open = true;
        return;
      }
      active = Math.min(active + 1, results.length - 1);
      return;
    }
    if (event.key === "ArrowUp") {
      if (!showList) return;
      event.preventDefault();
      active = Math.max(active - 1, 0);
      return;
    }
    if (event.key === "Enter" && showList && active >= 0) {
      const instrument = results[active];
      if (instrument !== undefined) {
        event.preventDefault();
        pick(instrument);
      }
      return;
    }
    if (event.key === "Tab") {
      open = false;
      active = -1;
    }
  }
</script>

<div bind:this={root}>
  <div class="relative">
    {#if prefix}
      <span class="pointer-events-none absolute inset-y-0 left-2 flex items-center">
        {@render prefix()}
      </span>
    {/if}
    <input
      {id}
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-haspopup="listbox"
      aria-expanded={showList}
      aria-controls={showList ? listId : undefined}
      aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
      autocomplete="off"
      {maxlength}
      {placeholder}
      {value}
      class={inputClass}
      oninput={onInput}
      onfocus={onFocus}
      onblur={onBlur}
      onkeydown={onKeydown}
    />
  </div>

  {#if showList}
    <ul
      id={listId}
      role="listbox"
      aria-label={t(lang, "holdingName")}
      data-symbol-suggest
      class="mt-1 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]"
    >
      {#each results as instrument, index (instrument.symbol)}
        {@const name = nameFor(instrument)}
        <li>
          <button
            type="button"
            id={optionId(index)}
            role="option"
            aria-selected={index === active}
            data-symbol-option={instrument.symbol}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => pick(instrument)}
            class="flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left {index ===
            active
              ? 'bg-[var(--bg-card-sub)]'
              : ''}"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-bold text-[var(--text-primary)]">
                {instrument.symbol}
              </span>
              {#if name}
                <span class="block truncate text-xs text-[var(--text-muted)]">{name}</span>
              {/if}
            </span>
            {#if instrument.own}
              <span
                class="shrink-0 rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand-text)]"
              >
                {t(lang, "symbolYours")}
              </span>
            {:else}
              <span
                class="shrink-0 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]"
              >
                {t(lang, CLASS_LABEL[instrument.assetClass])}
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
