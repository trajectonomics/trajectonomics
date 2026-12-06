<script lang="ts">
  // A picked photo at full screen: a person's avatar or a debt's bill (ADR 0015).
  // Closes on Escape and its labelled close button; Replace and Remove appear only
  // when the screen that opened it passes them.
  import Icon from "./Icon.svelte";
  import { registerBackClaim } from "$lib/backClaims";
  import { t } from "$lib/i18n";

  let {
    src,
    alt,
    lang,
    onClose,
    onReplace,
    onRemove,
  }: {
    /** The image as a data URL, from `photoSrc`. */
    src: string;
    /** The person and the payee, for a screen reader. */
    alt: string;
    lang: "en" | "th";
    onClose: () => void;
    onReplace?: () => void;
    onRemove?: () => void;
  } = $props();

  // Android Back closes the viewer before the sheet or screen under it, the same order
  // the number pad uses.
  $effect(() => registerBackClaim(onClose));

  $effect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
</script>

<div
  class="fixed inset-0 z-[70] flex flex-col bg-black/95 text-white overscroll-contain"
  data-photo-viewer
  role="dialog"
  aria-modal="true"
>
  <header
    class="flex items-center gap-3 px-4 pb-3 bg-black/90 border-b border-white/10 shrink-0"
    style="padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <h2 class="min-w-0 flex-1 truncate text-base font-semibold text-white">{alt}</h2>
    <button
      type="button"
      data-photo-close
      onclick={onClose}
      class="flex size-11 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
      aria-label={t(lang, "close")}
    >
      <Icon name="x" class="size-6" />
    </button>
  </header>

  <div
    class="min-h-0 flex-1 overflow-auto overscroll-contain flex items-center justify-center px-3"
    style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
  >
    <img {src} {alt} class="h-full w-full object-contain select-none" />
  </div>

  {#if onReplace || onRemove}
    <div
      class="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/90 px-4 pt-3"
      style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
    >
      {#if onReplace}
        <button
          type="button"
          data-photo-replace
          onclick={onReplace}
          class="flex min-h-11 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-bold text-white active:bg-white/20"
        >
          <Icon name="image-plus" class="size-4" />
          {t(lang, "replacePhoto")}
        </button>
      {/if}
      {#if onRemove}
        <button
          type="button"
          data-photo-remove
          onclick={onRemove}
          class="flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-rose-300 active:bg-white/10"
        >
          <Icon name="trash" class="size-4" />
          {t(lang, "removePhoto")}
        </button>
      {/if}
    </div>
  {/if}
</div>
