<script lang="ts">
  // The Sync sub-page: the one screen the state calls for. The setup steps (SyncSetup) come first
  // while a flow is open or a recovery key still waits for its check; then Off, needs-setup,
  // locked, the held change, or the status. The store comes from the controller, and every button
  // calls one of its actions or the runner.
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import Icon from "./Icon.svelte";
  import SyncSetup from "./SyncSetup.svelte";
  import { countLabel } from "$lib/countLabel";
  import { t, type I18nKey, type Lang } from "$lib/i18n";
  import type { SyncController, SyncRunnerHandle, SyncState } from "$lib/syncController.ts";
  import {
    heldTotals,
    holdTap,
    lastRunLabel,
    shownState,
    syncFailureWord,
    type HoldArm,
    type HoldChoice,
    type SyncWord,
  } from "$lib/sync.ts";
  import { markSyncDeletedSeen, syncDeletedNoticePending } from "$lib/syncDeleted.ts";

  let {
    lang,
    controller,
    runner,
  }: {
    lang: Lang;
    controller: SyncController;
    runner: SyncRunnerHandle;
  } = $props();

  let sync = $state<SyncState>(untrack(() => get(controller)));
  $effect(() => controller.subscribe((next) => (sync = next)));

  /** A failure to show on a screen, with the code printed under the words when the words ask for it. */
  interface Notice {
    word: SyncWord;
    code: string | null;
  }

  /** The setup flow that is open: Turn on, or Add this phone. Null when none is. */
  let flow = $state<"turn-on" | "add" | null>(null);
  let offNotice = $state<Notice | null>(null);
  let confirmOff = $state(false);
  let offFailure = $state<Notice | null>(null);
  /** The held-change button that is armed: the first tap arms it, the second decides the hold (`holdTap`). */
  let holdArm = $state<HoldArm | null>(null);
  /** The one-time deleted notice, held for this viewing of the screen: opening the screen (or dismissing the
   * message) marks it seen, so the Info dot stops, but it stays on screen until the person leaves or dismisses it. */
  let deletedNoticeVisible = $state(false);

  const status = $derived(sync.status);
  const shown = $derived(shownState(status, sync.busy));
  const recoveryPending = $derived(sync.recoveryKey !== null);
  const setupOpen = $derived(flow !== null || recoveryPending);
  const totals = $derived(heldTotals(status.held));
  const lastLine = $derived(lastRunLabel(status.lastRunAt, Date.now(), lang, status.relayHost));
  const problemWord = $derived(syncFailureWord(status.problem ?? "unknown", "problem"));

  // An arm is for the hold on screen now. A run (it passes through `syncing`), a state that is not
  // `held`, or counts that have moved clears it, so the next tap on that button arms it again.
  $effect(() => {
    const holdShown = shown === "held";
    const { deleted, changed } = totals;
    untrack(() => {
      if (holdArm === null) return;
      if (!holdShown || holdArm.deleted !== deleted || holdArm.changed !== changed) holdArm = null;
    });
  });

  // Opening the Sync screen in the `deleted` state tells the person once: show the one-time notice for this
  // viewing, mark it seen (syncDeleted.ts), and re-publish the status (with nothing applied) so the screens
  // that read the seen mark for the Info dot recompute. A later viewing finds it seen and shows only the
  // stopped line, which is the state itself.
  $effect(() => {
    if (shown !== "deleted") return;
    // Already told in this viewing: a storage that cannot keep the mark must not loop on the re-publish below.
    if (untrack(() => deletedNoticeVisible)) return;
    const current = status;
    if (!syncDeletedNoticePending(current)) return;
    untrack(() => {
      deletedNoticeVisible = true;
      markSyncDeletedSeen(current);
    });
    controller.record({ ...current, applied: 0 });
  });

  function dismissDeletedNotice(): void {
    deletedNoticeVisible = false;
    markSyncDeletedSeen(status);
  }

  function text(notice: Notice): string {
    return t(lang, notice.word.key);
  }

  function codeOf(notice: Notice): string {
    return t(lang, "syncErrCode").replace("{code}", notice.code ?? "");
  }

  function startTurnOn(): void {
    offNotice = null;
    flow = "turn-on";
  }

  function startAdd(): void {
    offNotice = null;
    flow = "add";
  }

  /** The person left the flow: Off or the status screen shows, with the words for why, when there are any. */
  function leaveFlow(left?: SyncWord): void {
    flow = null;
    offNotice = left === undefined ? null : { word: left, code: null };
  }

  function finishFlow(): void {
    flow = null;
    offNotice = null;
  }

  async function turnOff(): Promise<void> {
    const result = await controller.turnOff();
    confirmOff = false;
    holdArm = null;
    offFailure = result.ok
      ? null
      : {
          word: syncFailureWord(result.code, "problem"),
          code: result.code,
        };
  }

  function syncNow(): void {
    runner.now(true);
  }

  function tryAgain(): void {
    void controller.boot();
  }

  function holdTapped(choice: HoldChoice): void {
    const tap = holdTap(holdArm, choice, totals);
    if (tap.action === "arm") {
      holdArm = tap.arm;
      return;
    }
    holdArm = null;
    void controller.decideHold(choice === "apply");
  }
</script>

{#snippet turnOffBlock(primary: boolean)}
  {#if confirmOff}
    <div class="w-full rounded-2xl bg-[var(--bg-card-sub)] border border-[var(--border-subtle)] p-4 space-y-3">
      <p class="text-xs leading-relaxed text-[var(--text-secondary)]">{t(lang, "syncTurnOffNote")}</p>
      <button
        type="button"
        onclick={turnOff}
        class="w-full min-h-11 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncTurnOffConfirm")}
      </button>
      <button
        type="button"
        onclick={() => (confirmOff = false)}
        class="w-full min-h-11 rounded-2xl text-sm font-bold text-[var(--text-muted)]"
      >
        {t(lang, "cancel")}
      </button>
    </div>
  {:else if primary}
    <button
      type="button"
      onclick={() => (confirmOff = true)}
      class="w-full min-h-12 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-sm font-bold"
    >
      {t(lang, "syncTurnOff")}
    </button>
  {:else}
    <button
      type="button"
      onclick={() => (confirmOff = true)}
      class="min-h-11 text-xs font-bold text-[var(--brand-text)] underline underline-offset-2"
    >
      {t(lang, "syncTurnOff")}
    </button>
  {/if}
{/snippet}

{#snippet extraLines()}
  {#if status.waiting > 0}
    <p class="text-xs text-[var(--text-secondary)]">{countLabel(status.waiting, lang, "syncWaitingOne", "syncWaiting")}</p>
  {/if}
  {#if status.quarantined > 0}
    <p class="text-xs text-[var(--text-secondary)]">{countLabel(status.quarantined, lang, "syncQuarantinedOne", "syncQuarantined")}</p>
  {/if}
  {#if status.reviewFlags > 0}
    <p class="text-xs text-[var(--text-secondary)]">{countLabel(status.reviewFlags, lang, "syncReviewOne", "syncReview")}</p>
  {/if}
  {#if status.notice === "copy-failed"}
    <p class="text-xs text-rose-700 dark:text-rose-300">{t(lang, "syncCopyFailed")}</p>
  {/if}
{/snippet}

{#snippet secondaryButton(key: I18nKey, onclick: () => void)}
  <button
    type="button"
    {onclick}
    class="w-full min-h-12 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-sm font-bold"
  >
    {t(lang, key)}
  </button>
{/snippet}

{#snippet primaryButton(label: string, onclick: () => void, disabled = false)}
  <button
    type="button"
    {onclick}
    {disabled}
    class="w-full min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
  >
    {label}
  </button>
{/snippet}

<div class="flex flex-col gap-6 pb-6" data-sync-screen={setupOpen ? "setup" : shown}>
  {#if !sync.booted}
    <div class="flex justify-center py-16">
      <Icon name="loader" class="size-7 animate-spin text-[var(--brand)]" />
    </div>
  {:else if setupOpen}
    <SyncSetup
      {lang}
      {controller}
      flow={flow ?? "turn-on"}
      resume={flow === null}
      recoveryKey={sync.recoveryKey}
      onExit={leaveFlow}
      onFinish={finishFlow}
    />
  {:else if shown === "off"}
    <section class="flex flex-col items-center gap-5 pt-4 text-center" aria-label={t(lang, "syncTitle")}>
      <div class="flex items-center gap-3 text-[var(--brand)]" aria-hidden="true">
        <Icon name="smartphone" class="size-12" />
        <Icon name="lock" class="size-5 text-[var(--text-muted)]" />
        <Icon name="smartphone" class="size-12" />
      </div>
      <div class="space-y-1.5">
        <p class="text-sm leading-relaxed text-[var(--text-primary)]">{t(lang, "syncIntro")}</p>
        <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncIntroServer")}</p>
      </div>
      {#if offNotice !== null}
        <p role="alert" class="text-xs leading-snug text-rose-700 dark:text-rose-300">
          {text(offNotice)}{#if offNotice.word.showCode && offNotice.code !== null}<br />{codeOf(offNotice)}{/if}
        </p>
      {/if}
      {@render primaryButton(t(lang, "syncTurnOn"), startTurnOn)}
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncAddPhoneHint")}</p>
      {@render secondaryButton("syncAddPhone", startAdd)}
    </section>
  {:else if shown === "needs-setup"}
    <section class="flex flex-col items-center gap-5 pt-4 text-center">
      <span class="grid size-16 place-items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300" aria-hidden="true">
        <Icon name="rotate-ccw" class="size-7" />
      </span>
      <p class="text-sm leading-relaxed text-[var(--text-primary)]">{t(lang, "syncRestored")}</p>
      {@render primaryButton(t(lang, "syncAddPhone"), startAdd)}
    </section>
  {:else if shown === "locked"}
    <section class="flex flex-col items-center gap-4 pt-4 text-center">
      <span class="grid size-16 place-items-center rounded-full bg-[var(--bg-card-sub)] text-[var(--text-muted)]" aria-hidden="true">
        <Icon name="lock" class="size-7" />
      </span>
      <p class="text-base font-extrabold text-[var(--text-primary)]">{t(lang, "syncLocked")}</p>
      <p class="text-xs text-[var(--text-muted)]">{lastLine}</p>
      {#if status.problem !== "keys-not-saved"}
        {@render secondaryButton("accountTryAgain", tryAgain)}
      {/if}
      {#if offFailure !== null}
        <p role="alert" class="text-xs leading-snug text-rose-700 dark:text-rose-300">
          {text(offFailure)}{#if offFailure.word.showCode && offFailure.code !== null}<br />{codeOf(offFailure)}{/if}
        </p>
      {/if}
      {@render turnOffBlock(status.problem === "keys-not-saved")}
    </section>
  {:else if shown === "held"}
    <section class="flex flex-col gap-5 pt-2" aria-label={t(lang, "syncHoldTitle")}>
      <div class="space-y-1.5 text-center">
        <h3 class="text-base font-extrabold text-[var(--text-primary)]">{t(lang, "syncHoldTitle")}</h3>
        <p class="text-xs leading-relaxed text-[var(--text-secondary)]">{t(lang, "syncHoldBody")}</p>
      </div>
      <div class="flex justify-center gap-10 text-center">
        {#if totals.deleted > 0}
          <p>
            <span class="block text-3xl font-extrabold tabular-nums text-[var(--text-primary)]">{totals.deleted}</span>
            <span class="text-xs text-[var(--text-muted)]">{t(lang, "syncHoldDeleted")}</span>
          </p>
        {/if}
        {#if totals.changed > 0}
          <p>
            <span class="block text-3xl font-extrabold tabular-nums text-[var(--text-primary)]">{totals.changed}</span>
            <span class="text-xs text-[var(--text-muted)]">{t(lang, "syncHoldChanged")}</span>
          </p>
        {/if}
      </div>
      <div class="space-y-2">
        {@render primaryButton(holdArm?.choice === "keep" ? t(lang, "syncHoldConfirm") : t(lang, "syncHoldDeny"), () => holdTapped("keep"), sync.busy)}
        <p class="text-center text-xs text-[var(--text-muted)]">{t(lang, "syncHoldDenyNote")}</p>
      </div>
      <div class="space-y-2">
        <button
          type="button"
          onclick={() => holdTapped("apply")}
          disabled={sync.busy}
          class="w-full min-h-12 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-sm font-bold disabled:opacity-50"
        >
          {holdArm?.choice === "apply" ? t(lang, "syncHoldConfirm") : t(lang, "syncHoldApprove")}
        </button>
        <p class="text-center text-xs text-[var(--text-muted)]">{t(lang, "syncHoldApproveNote")}</p>
      </div>
      {@render extraLines()}
      <div class="text-center">{@render turnOffBlock(false)}</div>
    </section>
  {:else if shown === "deleted"}
    <section class="flex flex-col items-center gap-4 pt-2 text-center">
      <span class="grid size-16 place-items-center rounded-full bg-[var(--bg-card-sub)] text-[var(--text-muted)]" aria-hidden="true">
        <Icon name="info" class="size-8" />
      </span>
      <p role="status" class="text-sm leading-relaxed text-[var(--text-primary)]">{t(lang, "syncDeletedStopped")}</p>
      <p class="text-xs text-[var(--text-muted)]">{lastLine}</p>
      {#if deletedNoticeVisible}
        <div class="flex w-full items-start justify-center gap-1">
          <p role="status" class="text-xs leading-snug text-rose-700 dark:text-rose-300">{t(lang, "syncDeletedNotice")}</p>
          <button
            type="button"
            onclick={dismissDeletedNotice}
            aria-label={t(lang, "hideThis")}
            class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:opacity-75"
          >
            <Icon name="x" class="size-4" />
          </button>
        </div>
      {/if}
      {@render extraLines()}
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncSettingsStay")}</p>
      {@render turnOffBlock(false)}
    </section>
  {:else}
    <section class="flex flex-col items-center gap-4 pt-2 text-center">
      <span
        class="grid size-16 place-items-center rounded-full {shown === 'problem'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : shown === 'syncing'
            ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}"
        aria-hidden="true"
      >
        <Icon
          name={shown === "syncing" ? "loader" : shown === "problem" ? "info" : "circle-check"}
          class="size-8 {shown === 'syncing' ? 'animate-spin' : ''}"
        />
      </span>
      {#if shown === "problem"}
        <p role="status" class="text-sm leading-relaxed text-[var(--text-primary)]">
          {t(lang, problemWord.key)}{#if problemWord.showCode}<br /><span class="text-xs text-[var(--text-muted)]">{t(lang, "syncErrCode").replace("{code}", status.problem ?? "unknown")}</span>{/if}
        </p>
      {:else}
        <p role="status" class="text-base font-extrabold text-[var(--text-primary)]">
          {shown === "syncing" ? t(lang, "syncSyncing") : t(lang, "syncUpToDate")}
        </p>
      {/if}
      <p class="text-xs text-[var(--text-muted)]">{lastLine}</p>
      {#if shown !== "syncing"}
        {@render extraLines()}
      {/if}
      {@render primaryButton(t(lang, "syncNow"), syncNow, sync.busy)}
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncSettingsStay")}</p>
      {#if shown !== "syncing"}
        {@render turnOffBlock(false)}
      {/if}
    </section>
  {/if}
</div>
