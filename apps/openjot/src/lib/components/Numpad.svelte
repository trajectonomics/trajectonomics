<script lang="ts">
  import Icon from "./Icon.svelte";
  import { clampPastedAmount } from "$lib/amountInput";
  import { t } from "$lib/i18n";
  import { registerBackClaim } from "$lib/backClaims";
  import { formatBaht } from "$lib/format";
  import {
    appUnlocked,
    lastOfferedClipboard,
    offerFromClipboard,
    rememberOfferedClipboard,
  } from "$lib/clipboardOffer";

  let {
    lang,
    satangValue,
    saving = false,
    submitDisabled = false,
    single = false,
    allowZero = false,
    allowNegative = false,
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
    /**
     * Lets the check key save a negative value. Only a card's amount owed (ADR 0020 section 5)
     * is one, so every other pad keeps the sign test.
     */
    allowNegative?: boolean;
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
      if (cleaned !== null) {
        offer = null;
        onInput(cleaned);
      }
    } catch {
      // Clipboard may be restricted
    }
  }

  // The copied-amount chip (#1341): the clipboard is read only when the person returns to a
  // pad that is on screen, once per return, after the window has focus (Android 10+).
  let offer = $state<string | null>(null);

  function press(key: string) {
    offer = null;
    onKey(key);
  }

  function close() {
    offer = null;
    onDone();
  }

  function useOffer() {
    if (offer === null) return;
    onInput(offer);
    offer = null;
  }

  function waitForFocus(maxMs: number): Promise<void> {
    if (document.hasFocus()) return Promise.resolve();
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => {
        window.removeEventListener("focus", done);
        clearTimeout(timer);
        resolve();
      };
      timer = window.setTimeout(done, maxMs);
      window.addEventListener("focus", done);
    });
  }

  async function readClipboard(): Promise<string | null> {
    try {
      const bridge = window.MooJotAndroid;
      return bridge?.readClipboardText
        ? bridge.readClipboardText()
        : await navigator.clipboard.readText();
    } catch {
      return null;
    }
  }

  // One read per return: a second `visible` while the first waits for focus is ignored, a
  // return that lands on the app lock waits for the unlock, and a page hidden again during the
  // wait reads nothing.
  $effect(() => {
    let active = true;
    let reading = false;
    let pendingUnlock = false;
    let unlocked = true;

    const readOnce = async () => {
      if (reading) return;
      reading = true;
      try {
        await waitForFocus(1000);
        if (!active || document.visibilityState !== "visible") return;
        const text = await readClipboard();
        if (!active || text === null) return;
        // A new copy replaces an old offer, even when the new copy is not an amount.
        if (text !== "" && text !== lastOfferedClipboard()) offer = null;
        const cleaned = offerFromClipboard(text, {
          current: satangValue,
          lastSeen: lastOfferedClipboard(),
        });
        if (cleaned === null) return;
        rememberOfferedClipboard(text);
        offer = cleaned;
      } finally {
        reading = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      // The page decides on the same `visible` event whether the lock comes up; let it settle.
      queueMicrotask(() => {
        if (!unlocked) {
          pendingUnlock = true;
          return;
        }
        void readOnce();
      });
    };

    const stopLock = appUnlocked.subscribe((value) => {
      unlocked = value;
      if (value && pendingUnlock) {
        pendingUnlock = false;
        void readOnce();
      }
    });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      stopLock();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  });
</script>

<div
  class="bg-white text-[#18181b] border-zinc-200 px-3 pt-2 shadow-2xl border-t shrink-0"
  style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
>
  {#if offer !== null}
    <div class="flex pb-2 px-1">
      <button
        type="button"
        data-clipboard-offer
        onclick={useOffer}
        class="rounded-full bg-[var(--brand-soft)] px-3 py-1.5 text-sm font-bold text-[var(--brand-text)] active:opacity-70"
      >
        {t(lang, "useCopiedAmount").replace("{amount}", formatBaht(Math.round(Number(offer) * 100)))}
      </button>
    </div>
  {/if}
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
        onclick={close}
        aria-label={t(lang, "hideKeypad")}
        class="flex size-9 items-center justify-center rounded-full text-[#18181b] active:bg-zinc-200"
      >
        <Icon name="chevron-down" class="size-5" />
      </button>
    {:else}
      <button
        type="button"
        onclick={close}
        class="text-sm font-bold text-[#18181b] px-2 py-0.5"
      >
        {t(lang, "done")}
      </button>
    {/if}
  </div>
  <div class="grid grid-cols-4 gap-2 text-lg font-bold">
    <button data-numpad-key="AC" type="button" onclick={() => press("AC")} class="col-span-2 h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">AC</button>
    <button data-numpad-key="%" type="button" onclick={() => press("%")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">%</button>
    <button data-numpad-key="÷" type="button" onclick={() => press("÷")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">÷</button>

    {#each ["7", "8", "9"] as d}
      <button data-numpad-key={d} type="button" onclick={() => press(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="×" type="button" onclick={() => press("×")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">×</button>

    {#each ["4", "5", "6"] as d}
      <button data-numpad-key={d} type="button" onclick={() => press(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="-" type="button" onclick={() => press("-")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">−</button>

    {#each ["1", "2", "3"] as d}
      <button data-numpad-key={d} type="button" onclick={() => press(d)} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">{d}</button>
    {/each}
    <button data-numpad-key="+" type="button" onclick={() => press("+")} class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]">+</button>

    <button data-numpad-key="." type="button" onclick={() => press(".")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">.</button>
    <button data-numpad-key="0" type="button" onclick={() => press("0")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200">0</button>
    <button data-numpad-key="BS" type="button" onclick={() => press("BS")} aria-label={t(lang, "backspace")} class="h-12 rounded-xl bg-zinc-100 text-[#18181b] active:bg-zinc-200 flex items-center justify-center">
      <Icon name="delete" class="size-5" />
    </button>
    {#if single}
      <button
        data-numpad-key="="
        type="button"
        onclick={() => press("=")}
        class="h-12 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)]"
      >
        =
      </button>
    {:else}
      <button
        type="button"
        onclick={() => onSubmit?.()}
        aria-label={t(lang, "save")}
        disabled={(!allowNegative && (allowZero ? satangValue < 0 : satangValue <= 0)) || saving || submitDisabled}
        class="h-12 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xs flex items-center justify-center disabled:opacity-40 active:bg-[var(--brand-deep)]"
      >
        <Icon name="check" class="size-6" />
      </button>
    {/if}
  </div>
</div>
