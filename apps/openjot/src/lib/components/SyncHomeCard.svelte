<script lang="ts">
  // Home's card for a Sync that needs the person: a hold to decide, or a phone restored from a copy.
  // A dot on Info alone is not enough, because a hold nobody notices leaves two phones different.
  // It renders nothing in every other state, so Home is unchanged for a person who never turns Sync on.
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import Icon from "./Icon.svelte";
  import { t, type Lang } from "$lib/i18n";
  import type { SyncController, SyncState } from "$lib/syncController.ts";

  let {
    lang,
    controller,
    onOpen,
  }: {
    lang: Lang;
    controller: SyncController;
    /** Opens the Sync sub-page on the Settings tab. */
    onOpen: () => void;
  } = $props();

  let current = $state<SyncState>(untrack(() => get(controller)));
  $effect(() => controller.subscribe((next) => (current = next)));

  const shown = $derived(current.status.state);
</script>

{#if shown === "held" || shown === "needs-setup"}
  <div
    data-sync-home-card
    class="mt-4 mx-4 flex items-center gap-3 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand-border)] p-3.5"
  >
    <span class="grid size-9 shrink-0 place-items-center rounded-2xl bg-[var(--bg-card)] text-[var(--brand)]" aria-hidden="true">
      <Icon name="repeat" class="size-4" />
    </span>
    <p class="min-w-0 flex-1 text-sm font-bold text-[var(--text-primary)]">
      {t(lang, shown === "held" ? "syncHomeHeld" : "syncHomeRestored")}
    </p>
    <button
      type="button"
      onclick={onOpen}
      class="min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold text-[var(--brand-text)] underline underline-offset-2 active:opacity-75"
    >
      {t(lang, "syncHomeOpen")}
    </button>
  </div>
{/if}
