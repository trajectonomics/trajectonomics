<script lang="ts">
  // Home's ask to share the slips a person moved from the wallet OpenJot detected to another
  // one. The backend decides whether to ask: only after a later launch, so a change made a moment
  // ago never turns into a question in the same session. INTAKE_LIVE is true since the Worker
  // deployed (2026-12-05), so "Send" opens the donation sheet; the local answer is still
  // stored, and this never claims the slips were sent.
  import { onDestroy, onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { api } from "$lib/api";
  import { INTAKE_LIVE } from "$lib/intake";
  import { t } from "$lib/i18n";
  import type { SlipFeedbackPrompt } from "$lib/types";

  let {
    lang,
    hidden = false,
    shown = $bindable(false),
    onShare,
  }: {
    lang: "en" | "th";
    hidden?: boolean;
    /** True while this draws a card, so Home's carousel counts the slide and its dot. */
    shown?: boolean;
    onShare?: () => void;
  } = $props();

  const THANKS_MS = 4000;

  let prompt = $state<SlipFeedbackPrompt | null>(null);
  let answered = $state(false);
  let thanks = $state(false);
  let busy = $state(false);
  let thanksTimer: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    void api
      .slipFeedbackPrompt()
      .then((next) => {
        if (!answered) prompt = next;
      })
      .catch((error) => console.error("slip feedback prompt", error));
  });

  onDestroy(() => {
    if (thanksTimer) clearTimeout(thanksTimer);
  });

  const show = $derived(!hidden && !answered && prompt?.show === true);
  const count = $derived(prompt?.count ?? 0);

  $effect(() => {
    shown = show || thanks;
  });

  async function answer(choice: "send" | "dismiss") {
    if (busy) return;
    busy = true;
    try {
      await api.slipFeedbackAnswer(choice);
      answered = true;
      prompt = null;
      if (choice === "send") {
        if (INTAKE_LIVE) {
          onShare?.();
        } else {
          thanks = true;
          thanksTimer = setTimeout(() => {
            thanks = false;
          }, THANKS_MS);
        }
      }
    } catch (error) {
      console.error("slip feedback answer", error);
    } finally {
      busy = false;
    }
  }
</script>

{#if show}
  <div
    data-slip-feedback
    class="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="shield-check" class="size-4" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-xs font-bold leading-snug text-[var(--text-primary)]">
        {t(lang, "slipFeedbackTitle")}
      </p>
      <p class="text-xs leading-snug text-[var(--text-muted)]">
        {t(lang, count === 1 ? "slipFeedbackBodyOne" : "slipFeedbackBody").replace(
          "{n}",
          String(count),
        )}
      </p>
      <div class="mt-1.5 flex items-center gap-3">
        <button
          type="button"
          data-slip-feedback-send
          onclick={() => answer("send")}
          disabled={busy}
          class="rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)] disabled:opacity-60"
        >
          {t(lang, "slipFeedbackAction")}
        </button>
        <button
          type="button"
          data-slip-feedback-dismiss
          onclick={() => answer("dismiss")}
          disabled={busy}
          class="text-xs font-bold text-[var(--text-muted)] active:opacity-75 disabled:opacity-60"
        >
          {t(lang, "slipFeedbackDismiss")}
        </button>
      </div>
    </div>
  </div>
{/if}

{#if thanks}
  <div
    data-slip-feedback-thanks
    role="status"
    class="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs"
  >
    <span class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon name="check" class="size-4" />
    </span>
    <p class="min-w-0 flex-1 text-xs font-bold leading-snug text-[var(--text-primary)]">
      {t(lang, "slipFeedbackThanks")}
    </p>
  </div>
{/if}
