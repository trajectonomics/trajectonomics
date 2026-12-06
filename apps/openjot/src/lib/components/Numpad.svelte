<script lang="ts">
  import Icon from "./Icon.svelte";
  import { clampPastedAmount } from "$lib/amountInput";
  import { t } from "$lib/i18n";
  import { registerBackClaim } from "$lib/backClaims";

  let {
    lang,
    satangValue,
    saving = false,
    submitDisabled = false,
    single = false,
    allowZero = false,
    onKey,
    onInput,
    onDone,
    onSubmit,
  }: {
    lang: "en" | "th";
    satangValue: number;
    saving?: boolean;
    submitDisabled?: boolean;
    /**
     * The record sheet's pad (#1287): its top right hides the pad and its bottom right is
     * `=`. The check key and the word "Done" stay for the screens that still save from the
     * pad itself, such as ReconcileSheet.
     */
    single?: boolean;
    /**
     * Lets the check key save 0. A balance check reads a real 0 ฿ (an emptied wallet);
     * the record sheet keeps its own rule that an expense is above zero.
     */
    allowZero?: boolean;
    onKey: (key: string) => void;
    onInput: (value: string) => void;
    onDone: () => void;
    onSubmit?: () => void;
  } = $props();

  // Android's Back closes the pad through the same path as its Done button, before the
  // sheet behind it hears Back. The claim lives as long as the pad is on screen.
  $effect(() => registerBackClaim(onDone));

  async function pasteClipboard() {
    try {
      const cleaned = clampPastedAmount(await navigator.clipboard.readText());
      if (cleaned !== null) onInput(cleaned);
    } catch {
      // Clipboard may be restricted
    }
  }
</script>

<div
  class="bg-white text-[#18181b] border-zinc-200 px-3 pt-2 shadow-2xl border-t shrink-0"
  style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
>
  <div class="flex items-center justify-between pb-2 px-1">
    <button
      type="button"
      onclick={pasteClipboard}
      class="flex items-center gap-1.5 text-sm font-bold text-[var(--brand)] active:opacity-70"
    >
      <Icon name="clipboard-paste" class="size-4" />
      <span>{lang === "th" ? "วาง" : "Paste"}</span>
    </button>
    {#if single}
      <button
        type="button"
        data-numpad-hide
        onclick={onDone}
        aria-label={t(lang, "hideKeypad")}
        class="flex size-9 items-center justify-center rounded-full text-[#18181b] active:bg-zinc-200"
      >
        <Icon name="chevron-down" class="size-5" />
      </button>
    {:else}
      <button
        type="button"
        onclick={onDone}
        class="text-sm font-bold text-[#18181b] px-2 py-0.5"
      >
        {t(lang, "done")}
      </button>
    {/if}
  </div>
  <div class="grid grid-cols-4 gap-2 text-lg font-bold">
    <button data-numpad-key="AC" type="button" onclick={() => onKey("AC")} class="col-span-2 h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">AC</button>
    <button data-numpad-key="%" type="button" onclick={() => onKey("%")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">%</button>
    <button data-numpad-key="÷" type="button" onclick={() => onKey("÷")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">÷</button>

    {#each ["7", "8", "9"] as d}
      <button data-numpad-key={d} type="button" onclick={() => onKey(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="×" type="button" onclick={() => onKey("×")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">×</button>

    {#each ["4", "5", "6"] as d}
      <button data-numpad-key={d} type="button" onclick={() => onKey(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="-" type="button" onclick={() => onKey("-")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">−</button>

    {#each ["1", "2", "3"] as d}
      <button data-numpad-key={d} type="button" onclick={() => onKey(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="+" type="button" onclick={() => onKey("+")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">+</button>

    <button data-numpad-key="." type="button" onclick={() => onKey(".")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">.</button>
    <button data-numpad-key="0" type="button" onclick={() => onKey("0")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">0</button>
    <button data-numpad-key="BS" type="button" onclick={() => onKey("BS")} aria-label={t(lang, "backspace")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200 flex items-center justify-center">
      <Icon name="delete" class="size-5" />
    </button>
    {#if single}
      <button
        data-numpad-key="="
        type="button"
        onclick={() => onKey("=")}
        class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]"
      >
        =
      </button>
    {:else}
      <button
        type="button"
        onclick={() => onSubmit?.()}
        aria-label={t(lang, "save")}
        disabled={(allowZero ? satangValue < 0 : satangValue <= 0) || saving || submitDisabled}
        class="h-12 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xs flex items-center justify-center disabled:opacity-40 active:bg-[var(--brand-deep)]"
      >
        <Icon name="check" class="size-6" />
      </button>
    {/if}
  </div>
</div>
