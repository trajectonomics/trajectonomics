<script lang="ts">
  // Home's offer to re-read slips saved by an older parser. It appears only when the backend
  // finds at least one record the new parser would improve, and the person has not dismissed it.
  // The offer opens a review sheet listing every change: the planner cannot tell a cut-off name
  // from one a person shortened by hand, so the person ticks what may change instead.
  // The dismissal is stored under `moojot_slip_reread_dismissed`, the same way the release-news
  // banner stores `moojot_whats_new_banner_hidden` in $lib/whatsNew.ts.
  import { onDestroy, onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import ThumbSheet from "$lib/components/ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { registerBackClaim } from "$lib/backClaims";
  import { countLabel } from "$lib/countLabel";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { SlipRereadItem } from "$lib/types";

  let {
    lang,
    hidden = false,
    shown = $bindable(false),
    onApplied,
  }: {
    lang: "en" | "th";
    hidden?: boolean;
    /** True while this draws a card, so Home's carousel counts the slide and its dot. */
    shown?: boolean;
    /** Reloads the records Home shows, after a re-read changed them. */
    onApplied?: () => Promise<void>;
  } = $props();

  const DISMISS_KEY = "moojot_slip_reread_dismissed";
  const CONFIRM_MS = 4000;

  function loadDismissed(): boolean {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  }

  function saveDismissed(): void {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage restrictions
    }
  }

  let dismissed = $state(false);
  let items = $state<SlipRereadItem[]>([]);
  let ticked = $state<string[]>([]);
  let sheetOpen = $state(false);
  const sheet = { current: null as (() => void) | null };
  let updated = $state<number | null>(null);
  let busy = $state(false);
  let confirmTimer: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    if (loadDismissed()) {
      dismissed = true;
      return;
    }
    void api
      .slipRereadPreview()
      .then((next) => {
        if (!dismissed) items = next;
      })
      .catch((error) => console.error("slip re-read preview", error));
  });

  onDestroy(() => {
    if (confirmTimer) clearTimeout(confirmTimer);
  });

  const show = $derived(!hidden && !dismissed && items.length > 0);
  const showUpdated = $derived(!hidden && updated !== null);
  const tickedCount = $derived(items.filter((item) => ticked.includes(item.recordId)).length);

  $effect(() => {
    shown = show || showUpdated;
  });

  function openReview() {
    if (busy) return;
    ticked = items.map((item) => item.recordId);
    sheetOpen = true;
  }

  function closeReview() {
    sheetOpen = false;
  }

  /** Slides the sheet down like its other close paths; dismissing only if it is already gone. */
  function cancelReview() {
    if (sheet.current) sheet.current();
    else closeReview();
  }

  // Android's Back closes the sheet before Home hears it.
  $effect(() => {
    if (!sheetOpen) return;
    return registerBackClaim(closeReview);
  });

  function toggle(recordId: string) {
    ticked = ticked.includes(recordId)
      ? ticked.filter((id) => id !== recordId)
      : [...ticked, recordId];
  }

  async function applyTicked() {
    if (busy || tickedCount === 0) return;
    busy = true;
    try {
      const changed = await api.slipRereadApply([...ticked]);
      closeReview();
      // The offer is spent whether or not every row was ticked: an unticked change is
      // still one the person chose to keep as it is.
      dismissed = true;
      saveDismissed();
      items = [];
      ticked = [];
      updated = changed;
      await onApplied?.();
      confirmTimer = setTimeout(() => {
        updated = null;
      }, CONFIRM_MS);
    } catch (error) {
      console.error("slip re-read", error);
    } finally {
      busy = false;
    }
  }

  function dismiss() {
    dismissed = true;
    saveDismissed();
  }
</script>

{#if show}
  <div
    data-slip-reread-notice
    class="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="sparkles" class="size-4" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-xs font-bold leading-snug text-[var(--text-primary)]">
        {t(lang, "slipRereadTitle")}
      </p>
      <p class="text-xs leading-snug text-[var(--text-muted)]">
        {countLabel(items.length, lang, "slipRereadBodyOne", "slipRereadBody")}
      </p>
      <button
        type="button"
        data-slip-reread-apply
        onclick={openReview}
        disabled={busy}
        class="mt-1.5 rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)] disabled:opacity-60"
      >
        {t(lang, "slipRereadAction")}
      </button>
    </div>
    <button
      type="button"
      data-slip-reread-dismiss
      onclick={dismiss}
      aria-label={t(lang, "slipRereadDismiss")}
      class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:opacity-75"
    >
      <Icon name="x" class="size-4" />
    </button>
  </div>
{/if}

{#if showUpdated && updated !== null}
  <div
    data-slip-reread-done
    role="status"
    class="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="check" class="size-4" />
    </span>
    <p class="min-w-0 flex-1 text-xs font-bold leading-snug text-[var(--text-primary)]">
      {countLabel(updated, lang, "slipRereadDoneOne", "slipRereadDone")}
    </p>
  </div>
{/if}

{#snippet footer()}
  <div class="flex gap-2 pb-3">
    <button
      type="button"
      data-slip-reread-cancel
      onclick={cancelReview}
      class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-secondary)]"
    >
      {t(lang, "slipRereadCancel")}
    </button>
    <button
      type="button"
      data-slip-reread-update
      onclick={applyTicked}
      disabled={busy || tickedCount === 0}
      class="flex-1 rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-60"
    >
      {t(lang, "slipRereadUpdate").replace("{n}", String(tickedCount))}
    </button>
  </div>
{/snippet}

{#if sheetOpen}
  <ThumbSheet
    title={t(lang, "slipRereadSheetTitle")}
    labelId="slip-reread-sheet-title"
    closeLabel={t(lang, "slipRereadCancel")}
    close={sheet}
    onClose={closeReview}
    {footer}
  >
    <ul class="space-y-2">
      {#each items as item (item.recordId)}
        {@const checked = ticked.includes(item.recordId)}
        <li>
          <label
            data-slip-reread-row={item.recordId}
            class="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-3 py-2.5"
          >
            <input
              type="checkbox"
              class="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
              checked={checked}
              onchange={() => toggle(item.recordId)}
            />
            <span class="min-w-0 flex-1">
              <span class="block text-xs text-[var(--text-muted)]">
                {formatShortDate(item.localDate, lang)} · {formatBaht(item.amountSatang, true)}
              </span>
              <span class="mt-0.5 block text-sm leading-snug">
                {#if item.newPayee !== null}
                  <span class="text-[var(--text-muted)] line-through">{item.oldPayee ?? ""}</span>
                  <span class="mx-1 text-[var(--text-muted)]">→</span>
                  <span class="font-bold text-[var(--text-primary)]">{item.newPayee}</span>
                {:else}
                  <span class="text-[var(--text-primary)]">{item.oldPayee ?? ""}</span>
                {/if}
              </span>
              {#if item.newNote !== null}
                <span class="mt-1 block text-xs leading-snug text-[var(--text-secondary)]">
                  {t(lang, "slipRereadNote").replace("{note}", item.newNote)}
                </span>
              {/if}
            </span>
          </label>
        </li>
      {/each}
    </ul>
  </ThumbSheet>
{/if}
