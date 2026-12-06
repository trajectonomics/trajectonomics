<script module lang="ts">
  // Slips the Worker accepted without this phone saving the receipt, for the whole
  // app session: closing and reopening the sheet must not offer them again.
  const unsavedRecordIds = new Set<string>();
</script>

<script lang="ts">
  // Sharing the slips a person moved to another wallet (#1195): one slip at a time,
  // the exact masked text the Worker would receive, and a picture that is off unless
  // they turn it on. INTAKE_LIVE is true since the Worker deployed (2026-12-05); the
  // card in SlipFeedbackCard only opens this sheet when the Worker is live.
  import { onDestroy, onMount, tick } from "svelte";
  import Icon from "./Icon.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { androidVersionFromUserAgent } from "$lib/feedback";
  import { blobToBase64, blurDonationImage } from "$lib/donationImage";
  import { t } from "$lib/i18n";
  import { walletBadgeLabel } from "$lib/walletBadge";
  import type { DonationCandidate } from "$lib/types";

  let {
    lang,
    close,
    onClose,
  }: {
    lang: "en" | "th";
    close?: { current: (() => void) | null };
    onClose: () => void;
  } = $props();

  const ADVANCE_MS = 1600;
  const UNSAVED_PREFIX = "donation_receipt_unsaved:";

  let candidates = $state<DonationCandidate[]>([]);
  let index = $state(0);
  let loaded = $state(false);
  let loadFailed = $state(false);
  let sending = $state(false);
  let note = $state<string | null>(null);
  // The expiry the Worker answered with; null means it arrived but this phone
  // could not keep the receipt, so there is no date to show.
  let sent = $state<{ expiresOn: string | null } | null>(null);
  let picture = $state(false);
  let preparing = $state(false);
  let prepared = $state<{ url: string; blob: Blob } | null>(null);
  let advanceTimer: ReturnType<typeof setTimeout> | null = null;
  let platform: string | null = null;
  let progressElement = $state<HTMLElement | null>(null);
  let emptyElement = $state<HTMLElement | null>(null);
  // One number per picture request, so work that finishes after Skip or after a
  // newer toggle changes nothing.
  let pictureSequence = 0;

  const current = $derived(candidates[index] ?? null);
  const total = $derived(candidates.length);
  const progress = $derived(
    t(lang, "donationProgress")
      .replace("{n}", String(Math.min(index + 1, total)))
      .replace("{total}", String(total)),
  );

  onMount(() => {
    const android = androidVersionFromUserAgent(navigator.userAgent);
    platform = android === null ? null : `Android ${android}`;
    void api
      .donationCandidates(lang, platform)
      .then((next) => {
        candidates = next.items.filter((item) => !unsavedRecordIds.has(item.recordId));
        loaded = true;
      })
      .catch((error) => {
        console.error("donation candidates", error);
        loadFailed = true;
        loaded = true;
      });
  });

  onDestroy(() => {
    if (advanceTimer) clearTimeout(advanceTimer);
    // Any picture still being prepared belongs to a sheet that is gone.
    pictureSequence += 1;
    releasePicture();
  });

  function releasePicture() {
    if (prepared !== null) {
      URL.revokeObjectURL(prepared.url);
      prepared = null;
    }
  }

  function resetPicture() {
    pictureSequence += 1;
    releasePicture();
    picture = false;
    preparing = false;
  }

  function resetCandidate() {
    resetPicture();
    note = null;
  }

  async function advance(focusNext = false) {
    resetCandidate();
    index += 1;
    if (focusNext) {
      await tick();
      const target = current === null || loadFailed ? emptyElement : progressElement;
      target?.focus();
    }
  }

  function skip() {
    if (sending || sent !== null) return;
    void advance();
  }

  function bankLabel(id: string): string {
    return walletBadgeLabel(id) ?? id;
  }

  /** One line for the code the Rust command refused with. */
  function failureText(code: string): string {
    if (code === "donation_changed") return t(lang, "donationErrorChanged");
    if (code === "donation_already_sent") return t(lang, "donationErrorAlreadySent");
    if (code === "donation_in_flight") return t(lang, "donationErrorInFlight");
    if (code === "donation_bad_image" || code === "donation_no_image") {
      return t(lang, "donationErrorBadImage");
    }
    if (code === "donation_refused") return t(lang, "donationErrorRefused");
    if (code.startsWith("intake_offline")) return t(lang, "donationErrorOffline");
    if (code.startsWith("intake_rate_limited")) return t(lang, "donationErrorRateLimited");
    if (code.startsWith("intake_busy")) return t(lang, "donationErrorBusy");
    return t(lang, "donationErrorFailed");
  }

  /** Reloads the queue after the slip changed and shows the same record again. */
  async function reloadCandidates(recordId: string) {
    try {
      const next = await api.donationCandidates(lang, platform);
      // The picture belonged to the old preview, so it must be chosen again.
      resetPicture();
      candidates = next.items.filter((item) => !unsavedRecordIds.has(item.recordId));
      loaded = true;
      const found = candidates.findIndex((item) => item.recordId === recordId);
      if (found >= 0) {
        index = found;
      } else if (index >= candidates.length) {
        index = Math.max(0, candidates.length - 1);
      }
    } catch (error) {
      console.error("donation candidates", error);
    }
  }

  async function togglePicture() {
    const candidate = current;
    if (candidate === null || sending || sent !== null) return;
    note = null;
    if (picture) {
      resetPicture();
      return;
    }
    picture = true;
    if (!candidate.hasImage) return;

    const recordId = candidate.recordId;
    const sequence = ++pictureSequence;
    preparing = true;
    try {
      const base64 = await api.donationImage(recordId);
      const result = await blurDonationImage(base64);
      if (sequence !== pictureSequence) {
        // Skip or a newer toggle already moved on; this result is stale.
        if (result !== null) URL.revokeObjectURL(result.url);
        return;
      }
      if (result === null) throw new Error("donation_bad_image");
      releasePicture();
      prepared = result;
    } catch {
      if (sequence !== pictureSequence) return;
      picture = false;
      note = t(lang, "donationErrorBadImage");
    } finally {
      if (sequence === pictureSequence) preparing = false;
    }
  }

  function scheduleAdvance() {
    advanceTimer = setTimeout(() => {
      sent = null;
      void advance(true);
    }, ADVANCE_MS);
  }

  async function send() {
    const candidate = current;
    if (candidate === null || sending || sent !== null) return;
    if (picture && prepared === null) return;
    sending = true;
    note = null;
    try {
      const imageBase64 = picture && prepared !== null ? await blobToBase64(prepared.blob) : null;
      const result = await api.sendDonation(
        candidate.recordId,
        lang,
        platform,
        candidate.meta,
        imageBase64,
      );
      sent = { expiresOn: result.expiresOn };
      scheduleAdvance();
    } catch (caught) {
      const code =
        typeof caught === "string"
          ? caught
          : caught instanceof Error
            ? caught.message
            : String(caught);
      if (code.startsWith(UNSAVED_PREFIX)) {
        // The Worker has it. This phone just cannot delete it later, so never
        // offer it again and say what happens instead.
        unsavedRecordIds.add(candidate.recordId);
        sent = { expiresOn: null };
        scheduleAdvance();
      } else {
        if (code === "donation_changed") await reloadCandidates(candidate.recordId);
        note = failureText(code);
      }
    } finally {
      sending = false;
    }
  }
</script>

<ThumbSheet
  title={t(lang, "donationSheetTitle")}
  labelId="donation-sheet-title"
  closeLabel={t(lang, "close")}
  {close}
  {onClose}
>
  <div class="space-y-3" data-donation-sheet>
    {#if sent !== null}
      <div class="flex flex-col items-center gap-2 py-10 text-center" role="status">
        <span
          class="flex size-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
        >
          <Icon name="check" class="size-6" />
        </span>
        <p class="text-sm font-bold text-[var(--text-primary)]" data-donation-shared>
          {sent.expiresOn === null
            ? t(lang, "donationSharedUnsaved")
            : t(lang, "donationShared").replace("{date}", sent.expiresOn)}
        </p>
      </div>
    {:else if loaded && (current === null || loadFailed)}
      <div class="flex flex-col items-center gap-2 py-10 text-center" data-donation-empty>
        <span
          class="flex size-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
        >
          <Icon name="check" class="size-6" />
        </span>
        <p
          class="text-sm font-bold text-[var(--text-primary)] outline-none"
          tabindex="-1"
          bind:this={emptyElement}
        >
          {t(lang, "donationEmpty")}
        </p>
      </div>
    {:else if current === null}
      <p class="py-10 text-center text-sm text-[var(--text-muted)]">{t(lang, "loading")}</p>
    {:else}
      <h2
        class="text-[11px] font-bold text-[var(--text-muted)] outline-none"
        tabindex="-1"
        bind:this={progressElement}
        data-donation-progress
      >
        {progress}
      </h2>

      <div
        class="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-4 py-3"
      >
        <p class="text-[11px] font-bold text-[var(--text-muted)]">
          {t(lang, "donationMaskedLabel")}
        </p>
        <pre
          class="mt-1.5 max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]"
          data-donation-text>{current.meta.maskedText}</pre>
      </div>

      <div
        class="rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
        data-donation-what-we-send
      >
        <p class="text-[11px] font-bold text-[var(--text-muted)]">
          {t(lang, "donationWhatWeSend")}
        </p>
        <dl class="mt-1.5 space-y-1 text-xs">
          {#if current.meta.albumName !== null}
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-[var(--text-muted)]">{t(lang, "donationAlbumRow")}</dt>
              <dd class="min-w-0 truncate text-right text-[var(--text-primary)]">
                {current.meta.albumName}
              </dd>
            </div>
          {/if}
          {#if current.meta.qrBankCode !== null}
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-[var(--text-muted)]">{t(lang, "donationQrRow")}</dt>
              <dd class="text-right text-[var(--text-primary)]">{current.meta.qrBankCode}</dd>
            </div>
          {/if}
          <div class="flex items-baseline justify-between gap-3">
            <dt class="shrink-0 text-[var(--text-muted)]">{t(lang, "donationBankRow")}</dt>
            <dd class="min-w-0 truncate text-right text-[var(--text-primary)]">
              {bankLabel(current.meta.guessedBank)} → {bankLabel(current.meta.chosenBank)}
            </dd>
          </div>
        </dl>
        <p class="mt-2 text-[11px] leading-snug text-[var(--text-muted)]" data-donation-also-sent>
          {t(lang, "donationAlsoSent")}:
          {current.meta.app}
          {current.meta.appVersion} ·
          {current.meta.platform ?? t(lang, "donationUnknown")} ·
          {current.meta.lang} ·
          {t(lang, "donationMaskVersion").replace("{n}", String(current.meta.maskVersion))}
        </p>
      </div>

      {#if current.hasImage}
        <div class="rounded-2xl border border-[var(--border-subtle)] px-4 py-3">
          <button
            type="button"
            role="switch"
            aria-checked={picture}
            data-donation-picture
            onclick={togglePicture}
            disabled={preparing || sending}
            class="flex w-full items-center justify-between gap-3 text-left disabled:opacity-60"
          >
            <span class="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
              <Icon name="image" class="size-4 text-[var(--text-muted)]" />
              {t(lang, "donationPictureLabel")}
            </span>
            <span
              class="relative h-6 w-10 shrink-0 rounded-full transition-colors {picture
                ? 'bg-[var(--brand)]'
                : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)]'}"
            >
              <span
                class="absolute top-0.5 size-5 rounded-full bg-white shadow transition-all {picture
                  ? 'left-4.5'
                  : 'left-0.5'}"
              ></span>
            </span>
          </button>
          <p class="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
            {t(lang, "donationPictureHint")}
          </p>
          {#if picture && prepared !== null}
            <img
              src={prepared.url}
              alt=""
              data-donation-preview
              class="mx-auto mt-2 max-h-44 max-w-full rounded-xl border border-[var(--border-subtle)] object-contain"
            />
          {:else if preparing}
            <p class="mt-2 text-[11px] text-[var(--text-muted)]">{t(lang, "loading")}</p>
          {/if}
        </div>
      {/if}

      {#if note !== null}
        <p class="px-1 text-xs font-semibold text-rose-500" role="alert" data-donation-error>
          {note}
        </p>
      {/if}
    {/if}
  </div>

  {#snippet footer()}
    {#if sent === null && current !== null && !loadFailed}
      <div class="flex gap-2 pb-1">
        <button
          type="button"
          data-donation-skip
          onclick={skip}
          disabled={sending}
          class="w-1/3 rounded-full border border-[var(--border-strong)] py-3 text-sm font-bold text-[var(--text-secondary)] active:opacity-75 disabled:opacity-40"
        >
          {t(lang, "donationSkip")}
        </button>
        <button
          type="button"
          data-donation-send
          onclick={send}
          disabled={sending || (picture && prepared === null)}
          class="flex-1 rounded-full bg-[var(--brand)] py-3 text-sm font-extrabold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)] disabled:opacity-40"
        >
          {sending ? t(lang, "donationSending") : t(lang, "donationSendThis")}
        </button>
      </div>
    {/if}
  {/snippet}
</ThumbSheet>
