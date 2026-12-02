<script lang="ts">
  // Home's offer to re-read slips saved by an older parser. It appears only when the backend
  // finds at least one record the new parser would improve, and the person has not dismissed it.
  // The dismissal is stored under `moojot_slip_reread_dismissed`, the same way the release-news
  // banner stores `moojot_whats_new_banner_hidden` in $lib/whatsNew.ts.
  import { onDestroy, onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { api } from "$lib/api";
  import { t } from "$lib/i18n";

  let {
    lang,
    hidden = false,
    onApplied,
  }: {
    lang: "en" | "th";
    hidden?: boolean;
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
  let count = $state(0);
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
      .then((n) => {
        if (!dismissed) count = n;
      })
      .catch((error) => console.error("slip re-read preview", error));
  });

  onDestroy(() => {
    if (confirmTimer) clearTimeout(confirmTimer);
  });

  const show = $derived(!hidden && !dismissed && count > 0);
  const showUpdated = $derived(!hidden && !dismissed && updated !== null);

  async function reread() {
    if (busy) return;
    busy = true;
    try {
      const changed = await api.slipRereadApply();
      count = 0;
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
    class="mx-4 mt-4 flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="sparkles" class="size-4" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-xs font-bold leading-snug text-[var(--text-primary)]">
        {t(lang, "slipRereadTitle")}
      </p>
      <p class="text-xs leading-snug text-[var(--text-muted)]">
        {t(lang, "slipRereadBody").replace("{n}", String(count))}
      </p>
      <button
        type="button"
        data-slip-reread-apply
        onclick={reread}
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

{#if showUpdated}
  <div
    data-slip-reread-done
    role="status"
    class="mx-4 mt-4 flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="check" class="size-4" />
    </span>
    <p class="min-w-0 flex-1 text-xs font-bold leading-snug text-[var(--text-primary)]">
      {t(lang, "slipRereadDone").replace("{n}", String(updated))}
    </p>
  </div>
{/if}
