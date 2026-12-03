<script lang="ts">
  // Sharing the slips a person moved to another wallet (#1195): one slip at a time,
  // the exact masked text the Worker would receive, and a picture that is off unless
  // they turn it on. Nothing is sent while INTAKE_LIVE is false; the card in
  // SlipFeedbackCard only opens this sheet when the Worker is live.
  import { onDestroy, onMount } from "svelte";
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

  let candidates = $state<DonationCandidate[]>([]);
  let index = $state(0);
  let loaded = $state(false);
  let loadFailed = $state(false);
  let sending = $state(false);
  let note = $state<string | null>(null);
  let sent = $state<string | null>(null);
  let picture = $state(false);
  let preparing = $state(false);
  let prepared = $state<{ url: string; blob: Blob } | null>(null);
  let advanceTimer: ReturnType<typeof setTimeout> | null = null;
  let platform: string | null = null;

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
        candidates = next.items;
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
    releasePicture();
  });

  function releasePicture() {
    if (prepared !== null) {
      URL.revokeObjectURL(prepared.url);
      prepared = null;
    }
  }

  function resetCandidate() {
    releasePicture();
    picture = false;
    preparing = false;
    note = null;
  }

  function advance() {
    resetCandidate();
    index += 1;
  }

  function skip() {
    if (sending || sent !== null) return;
    advance();
  }

  function bankLabel(id: string): string {
    return walletBadgeLabel(id) ?? id;
  }

  /** One line for the code the Rust command refused with. */
  function failureText(code: string): string {
    if (code === "donation_changed") return t(lang, "donationErrorChanged");
    if (code === "donation_bad_image" || code === "donation_no_image") {
      return t(lang, "donationErrorBadImage");
    }
    if (code === "donation_refused") return t(lang, "donationErrorRefused");
    if (code.startsWith("intake_offline")) return t(lang, "donationErrorOffline");
    if (code.startsWith("intake_rate_limited")) return t(lang, "donationErrorRateLimited");
    if (code.startsWith("intake_busy")) return t(lang, "donationErrorBusy");
    return t(lang, "donationErrorFailed");
  }

  async function togglePicture() {
    const candidate = current;
    if (candidate === null || sending || sent !== null) return;
    note = null;
    if (picture) {
      picture = false;
      releasePicture();
      return;
    }
    picture = true;
    if (!candidate.hasImage) return;

    const recordId = candidate.recordId;
    preparing = true;
    try {
      const base64 = await api.donationImage(recordId);
      const result = await blurDonationImage(base64);
      if (result === null) throw new Error("donation_bad_image");
      // The person may have moved on while the picture was being prepared.
      if (current?.recordId !== recordId || !picture) {
        URL.revokeObjectURL(result.url);
        return;
      }
      releasePicture();
      prepared = result;
    } catch {
      if (current?.recordId === recordId) {
        picture = false;
        note = t(lang, "donationErrorBadImage");
      }
    } finally {
      preparing = false;
    }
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
      sent = result.expiresOn;
      advanceTimer = setTimeout(() => {
        sent = null;
        advance();
      }, ADVANCE_MS);
    } catch (caught) {
      const code =
        typeof caught === "string"
          ? caught
          : caught instanceof Error
            ? caught.message
            : String(caught);
      note = failureText(code);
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
          {t(lang, "donationShared").replace("{date}", sent)}
        </p>
      </div>
    {:else if loaded && (current === null || loadFailed)}
      <div class="flex flex-col items-center gap-2 py-10 text-center" data-donation-empty>
        <span
          class="flex size-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
        >
          <Icon name="check" class="size-6" />
        </span>
        <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "donationEmpty")}</p>
      </div>
    {:else if current === null}
      <p class="py-10 text-center text-sm text-[var(--text-muted)]">{t(lang, "loading")}</p>
    {:else}
      <p class="text-[11px] font-bold text-[var(--text-muted)]" data-donation-progress>
        {progress}
      </p>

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
