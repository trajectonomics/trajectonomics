<script lang="ts">
  // The in-app feedback form (#1195): one message, an optional reply email, and a clear
  // list of what leaves the phone. It posts to the intake Worker, live since 2026-12-05.
  import { onDestroy, onMount } from "svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import Icon from "./Icon.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { registerBackClaim } from "$lib/backClaims";
  import { countLabel } from "$lib/countLabel";
  import { androidVersionFromUserAgent } from "$lib/feedback";
  import { FEEDBACK_MAX_CHARS, feedbackProblem } from "$lib/intake";
  import { t } from "$lib/i18n";

  let {
    lang,
    close,
    onClose,
    onSent,
  }: {
    lang: "en" | "th";
    close?: { current: (() => void) | null };
    onClose: () => void;
    onSent?: () => void;
  } = $props();

  // The sheet owns its Back: the page's handler runs registered claims before it decides
  // which screen Back is on, so Back closes the form and leaves Info on Info.
  const fallbackCloser = { current: null as (() => void) | null };
  const closer = $derived(close ?? fallbackCloser);
  $effect(() => registerBackClaim(() => (closer.current ? closer.current() : onClose())));

  let message = $state("");
  let replyEmail = $state("");
  let version = $state("");
  let androidVersion = $state<string | null>(null);
  let sending = $state(false);
  let sent = $state(false);
  let note = $state<string | null>(null);
  let sentTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    androidVersion = androidVersionFromUserAgent(navigator.userAgent);
    getVersion()
      .then((value) => (version = value))
      .catch(() => {
        // A dev build or a plain browser has no app version; the body still carries it.
      });
  });

  onDestroy(() => clearTimeout(sentTimer));

  const count = $derived(message.length);
  const empty = $derived(message.trim().length === 0);
  const emailShown = $derived(replyEmail.trim() === "" ? null : replyEmail.trim());

  function problemText(problem: NonNullable<ReturnType<typeof feedbackProblem>>): string {
    switch (problem) {
      case "empty":
        return t(lang, "feedbackProblemEmpty");
      case "too_long":
        return t(lang, "feedbackProblemTooLong");
      case "bad_email":
        return t(lang, "feedbackProblemBadEmail");
    }
  }

  /** One line for the code the Rust command refused with. */
  function failureText(code: string): string {
    if (code === "feedback_empty") return t(lang, "feedbackProblemEmpty");
    if (code === "feedback_too_long") return t(lang, "feedbackProblemTooLong");
    if (code === "feedback_bad_email") return t(lang, "feedbackProblemBadEmail");
    if (code.startsWith("intake_offline")) return t(lang, "feedbackErrorOffline");
    if (code.startsWith("intake_rate_limited")) return t(lang, "feedbackErrorRateLimited");
    if (code.startsWith("intake_busy")) return t(lang, "feedbackErrorBusy");
    if (code === "intake_rejected:too_large") return t(lang, "feedbackProblemTooLong");
    return t(lang, "feedbackErrorFailed");
  }

  async function submit() {
    if (sending || sent) return;
    const problem = feedbackProblem(message, emailShown);
    if (problem !== null) {
      note = problemText(problem);
      return;
    }
    sending = true;
    note = null;
    try {
      await api.sendFeedback({
        message: message.trim(),
        replyEmail: emailShown,
        lang,
        platform: androidVersion === null ? null : `Android ${androidVersion}`,
      });
      sent = true;
      onSent?.();
      sentTimer = setTimeout(onClose, 1600);
    } catch (caught) {
      const code =
        typeof caught === "string"
          ? caught
          : caught instanceof Error
            ? caught.message
            : String(caught);
      // The text stays as typed so a retry costs nothing.
      note = failureText(code);
    } finally {
      sending = false;
    }
  }
</script>

<ThumbSheet
  title={t(lang, "feedbackSheetTitle")}
  labelId="feedback-sheet-title"
  closeLabel={t(lang, "close")}
  close={closer}
  {onClose}
>
  <div class="space-y-3" data-feedback-sheet>
    {#if sent}
      <div class="flex flex-col items-center gap-2 py-10 text-center">
        <span
          class="flex size-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
        >
          <Icon name="check" class="size-6" />
        </span>
        <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "feedbackSent")}</p>
      </div>
    {:else}
      <label
        class="block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-4 py-3"
      >
        <span class="text-[11px] font-bold text-[var(--text-muted)]">
          {t(lang, "feedbackMessageLabel")}
        </span>
        <textarea
          data-feedback-message
          bind:value={message}
          maxlength={FEEDBACK_MAX_CHARS}
          rows="5"
          class="mt-1 block w-full resize-none bg-transparent text-sm text-[var(--text-primary)] outline-none"
        ></textarea>
        <span class="block text-right text-[11px] text-[var(--text-muted)]">
          {count} / {FEEDBACK_MAX_CHARS}
        </span>
      </label>

      <label
        class="block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-4 py-3"
      >
        <span class="text-[11px] font-bold text-[var(--text-muted)]">
          {t(lang, "feedbackReplyEmailLabel")}
        </span>
        <input
          data-feedback-email
          type="email"
          inputmode="email"
          autocapitalize="off"
          autocomplete="email"
          spellcheck="false"
          bind:value={replyEmail}
          class="mt-1 block w-full bg-transparent text-sm text-[var(--text-primary)] outline-none"
        />
      </label>

      <div
        class="rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
        data-feedback-what-we-send
      >
        <p class="text-[11px] font-bold text-[var(--text-muted)]">
          {t(lang, "feedbackWhatWeSend")}
        </p>
        <dl class="mt-1.5 space-y-1 text-xs">
          <div class="flex items-baseline justify-between gap-3">
            <dt class="shrink-0 text-[var(--text-muted)]">{t(lang, "feedbackMessageRow")}</dt>
            <dd class="text-right text-[var(--text-primary)]">
              {countLabel(count, lang, "feedbackCharactersOne", "feedbackCharacters")}
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-3">
            <dt class="shrink-0 text-[var(--text-muted)]">{t(lang, "feedbackReplyEmailRow")}</dt>
            <dd class="min-w-0 truncate text-right text-[var(--text-primary)]">
              {emailShown ?? t(lang, "feedbackNoReplyEmail")}
            </dd>
          </div>
          <div class="text-[11px] text-[var(--text-muted)]" data-feedback-footer-line>
            OpenJot{version ? ` ${version}` : ""}{androidVersion ? ` · Android ${androidVersion}` : ""} · {lang}
          </div>
        </dl>
      </div>

      <p class="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
        {t(lang, "feedbackPrivacyLine")}
      </p>

      {#if note !== null}
        <p class="px-1 text-xs font-semibold text-rose-500" role="alert" data-feedback-error>
          {note}
        </p>
      {/if}
    {/if}
  </div>

  {#snippet footer()}
    {#if !sent}
      <div class="pb-1">
        <button
          type="button"
          data-feedback-send
          onclick={submit}
          disabled={empty || sending}
          class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-extrabold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)] disabled:opacity-40"
        >
          {sending ? t(lang, "feedbackSending") : t(lang, "feedbackSend")}
        </button>
      </div>
    {/if}
  {/snippet}
</ThumbSheet>
