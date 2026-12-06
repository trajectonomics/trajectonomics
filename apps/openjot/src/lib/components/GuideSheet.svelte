<script lang="ts">
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import { asset } from "$lib/assets";
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";

  let {
    guideId,
    title,
    points,
    picture,
    icon,
    dontShowLabel,
    primaryLabel,
    secondaryLabel = undefined,
    timeLabel = undefined,
    manualSteps = undefined,
    notice = undefined,
    closeLabel,
    closer = undefined,
    onPrimary,
    onSecondary = undefined,
    onClose,
  }: {
    guideId: string;
    title: string;
    points: readonly { icon: IconName; text: string }[];
    picture: "icon" | "widget";
    icon: IconName;
    /** Shown as a quiet button under the primary one; omitted when the guide is a replay. */
    dontShowLabel?: string;
    primaryLabel: string;
    secondaryLabel?: string;
    /** The reminder prompt's time, already written as a sentence. */
    timeLabel?: string;
    /** Shown instead of the pin button when the launcher cannot pin the widget. */
    manualSteps?: string;
    notice?: string;
    closeLabel: string;
    /** Android's Back and Escape close the sheet the same way as the backdrop. */
    closer?: { current: (() => void) | null };
    onPrimary: (dontShowAgain: boolean) => void;
    onSecondary?: (dontShowAgain: boolean) => void;
    onClose: (dontShowAgain: boolean) => void;
  } = $props();

  let dialogEl = $state<HTMLDivElement | null>(null);
  const titleId = "guide-sheet-title";

  $effect(() => {
    if (closer) closer.current = () => onClose(false);
    return () => {
      if (closer) closer.current = null;
    };
  });

  onMount(() => {
    const root = dialogEl;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () =>
      root
        ? [...root.querySelectorAll<HTMLElement>("button, input, [href], [tabindex]:not([tabindex='-1'])")].filter(
            (el) => !el.hasAttribute("disabled"),
          )
        : [];
    focusable().find((el) => el.hasAttribute("data-guide-primary"))?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose(false);
        return;
      }
      if (event.key !== "Tab" || !root) return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  });
</script>

<button
  type="button"
  class="fixed inset-0 z-50 bg-black/50"
  aria-label={closeLabel}
  onclick={() => onClose(false)}
></button>
<div
  bind:this={dialogEl}
  role="dialog"
  aria-modal="true"
  aria-labelledby={titleId}
  tabindex="-1"
  data-guide-sheet
  data-guide-id={guideId}
  class="fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] flex-col rounded-t-3xl bg-[var(--bg-card)] shadow-xl outline-none"
  style="padding-bottom: max(env(safe-area-inset-bottom), 16px);"
>
  <div class="shrink-0 px-5 pt-3">
    <div class="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--border-strong)]"></div>
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2">
    <div class="flex justify-center">
      {#if picture === "widget"}
        <!-- A mock of the home-screen widget: its 2:1 tile framing the robot art, with the
             streak in the picture's empty top-left corner. Decorative, no new words. -->
        <div
          class="relative aspect-[2/1] w-full max-w-[17rem] overflow-hidden rounded-3xl border border-black/10 shadow-md"
          aria-hidden="true"
        >
          <img
            src={asset("/guides/widget.webp")}
            alt=""
            class="absolute inset-0 size-full object-cover object-bottom"
          />
          <span
            class="absolute left-3.5 top-2.5 flex items-center gap-1.5 text-2xl font-extrabold leading-none text-white"
          >
            5
            <Icon name="sparkles" class="size-4 text-white/90" />
          </span>
        </div>
      {:else}
        <span
          class="flex size-20 items-center justify-center rounded-[28px] bg-[var(--brand-soft)] text-[var(--brand)]"
          aria-hidden="true"
        >
          <Icon name={icon} class="size-10" />
        </span>
      {/if}
    </div>
    <h2 id={titleId} class="mt-4 text-center text-lg font-extrabold text-[var(--text-primary)]">{title}</h2>
    {#if timeLabel}
      <p class="mt-1 text-center text-sm font-bold text-[var(--text-secondary)]">{timeLabel}</p>
    {/if}
    <ul class="mt-4 space-y-2.5">
      {#each points as point, index (index)}
        <li class="flex items-center gap-3">
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]"
            aria-hidden="true"
          >
            <Icon name={point.icon} class="size-4" />
          </span>
          <span class="text-sm font-semibold text-[var(--text-primary)]">{point.text}</span>
        </li>
      {/each}
    </ul>
    {#if manualSteps}
      <p class="mt-3 rounded-2xl bg-[var(--bg-card-sub)] px-3 py-2.5 text-xs font-semibold leading-snug text-[var(--text-secondary)]">
        {manualSteps}
      </p>
    {/if}
    {#if notice}
      <p class="mt-3 text-xs font-semibold text-[var(--brand)]" role="status">{notice}</p>
    {/if}
  </div>
  <div class="shrink-0 space-y-3 px-5 pt-3">
    <button
      type="button"
      data-guide-primary
      onclick={() => onPrimary(false)}
      class="w-full rounded-full bg-[var(--brand)] py-3.5 text-base font-bold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)]"
    >
      {primaryLabel}
    </button>
    {#if secondaryLabel}
      <button
        type="button"
        data-guide-secondary
        onclick={() => onSecondary?.(false)}
        class="w-full rounded-full py-2.5 text-sm font-bold text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)]"
      >
        {secondaryLabel}
      </button>
    {/if}
    {#if dontShowLabel}
      <button
        type="button"
        data-guide-dismiss
        onclick={() => onClose(true)}
        class="w-full min-h-11 text-xs font-semibold text-[var(--text-muted)] underline-offset-2"
      >
        {dontShowLabel}
      </button>
    {/if}
  </div>
</div>
