<script lang="ts">
  import { untrack } from "svelte";
  import ReconcileSheet from "./ReconcileSheet.svelte";
  import SessionHoldingStep from "./SessionHoldingStep.svelte";
  import HoldingSheet from "./HoldingSheet.svelte";
  import {
    clearSession,
    counterpartAdjustments,
    counterpartChecked,
    currentKey,
    endsQuietly,
    itemForKey,
    reduceSession,
    saveSession,
    sessionSummary,
    type BalanceSession,
    type SessionAction,
  } from "$lib/balanceSession";
  import { formatBaht } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { Account, Category, WalletsPayload } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    payload,
    initial,
    backHandler,
    onReload,
    onExit,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    payload: WalletsPayload;
    /** The session the Wallet tab opened or continued; the controller keeps its own copy. */
    initial: BalanceSession;
    /** Android's Back: the open pad closes first, then the session quits. */
    backHandler: { current: (() => boolean) | null };
    /** Reloads `get_wallets` after each save and when the page becomes visible again. */
    onReload: () => void | Promise<void>;
    /** Leaves the session. A finished one passes its notice; a quit passes `null`. */
    onExit: (notice: string | null) => void;
  } = $props();

  let session = $state<BalanceSession>(untrack(() => initial));
  const padBack: { current: (() => boolean) | null } = { current: null };
  let holdingSheetId = $state<string | null>(null);
  /** Units changed?'s remove confirm, so Back closes it before the sheet (as WalletView does). */
  let holdingConfirmOpen = $state(false);
  // True while the reload after the last step runs, so the summary never flashes before
  // endsQuietly is known.
  let settling = $state<boolean>(false);

  function present(): string[] {
    return session.keys.filter((key) => itemForKey(key, payload) !== null);
  }

  /** Reloads the wallets, then marks the steps the payload no longer holds as gone. */
  async function reloadAndResolve() {
    await onReload();
    session = reduceSession(session, { type: "resolve", presentKeys: present(), at: new Date().toISOString() });
    saveSession(session);
  }

  /** Moves the session, saves it, reloads the wallets, then resolves the steps that are still there. */
  async function move(action: SessionAction) {
    session = reduceSession(session, action);
    saveSession(session);
    settling = currentKey(session) === null;
    await reloadAndResolve();
    settling = false;
    if (currentKey(session) === null && endsQuietly(session)) finish();
  }

  function finish() {
    const summary = sessionSummary(session, payload);
    clearSession();
    onExit(
      t(lang, "sessionNotice")
        .replace("{updated}", String(summary.updated))
        .replace("{checked}", String(summary.checked))
        .replace("{total}", formatBaht(payload.totalAssetsSatang, true))
        .replace("{change}", changeText(summary.totalChangeSatang)),
    );
  }

  function quit() {
    saveSession(session);
    onExit(null);
  }

  function changeText(change: number): string {
    return `${change < 0 ? "↓" : "↑"} ${formatBaht(Math.abs(change), true)}`;
  }

  $effect(() => {
    backHandler.current = () => {
      // The open pad, then the remove confirm, then Units changed?, then the session quits.
      if (padBack.current?.()) return true;
      if (holdingSheetId !== null && holdingConfirmOpen) {
        holdingConfirmOpen = false;
        return true;
      }
      if (holdingSheetId !== null) {
        holdingSheetId = null;
        return true;
      }
      quit();
      return true;
    };
    return () => {
      backHandler.current = null;
    };
  });

  $effect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void onReload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  });

  // Opening the walk marks the steps the payload no longer holds as gone (ADR 0021).
  $effect.pre(() => {
    untrack(() => {
      session = reduceSession(session, { type: "resolve", presentKeys: present(), at: new Date().toISOString() });
    });
  });

  const key = $derived(currentKey(session));
  const item = $derived(key === null ? null : itemForKey(key, payload));
  const summary = $derived(sessionSummary(session, payload));
  const backAvailable = $derived(
    session.returnToSummary ||
      session.keys.slice(0, session.cursor).some((earlier) => session.outcomes[earlier] !== "gone"),
  );
  const position = $derived(session.cursor + 1);
  const total = $derived(session.keys.length);

  function walletNameOf(accountId: string): string {
    const account = accounts.find((candidate) => candidate.id === accountId) ?? payload.wallets.find((wallet) => wallet.account.id === accountId)?.account;
    if (account === undefined) return "";
    return lang === "th" ? account.nameTh : account.nameEn;
  }

  function labelFor(itemKey: string): string {
    const live = itemForKey(itemKey, payload);
    if (live === null) return itemKey;
    const wallet = payload.wallets.find((candidate) => candidate.account.id === live.accountId);
    const walletName = wallet === undefined ? "" : lang === "th" ? wallet.account.nameTh : wallet.account.nameEn;
    if (live.kind === "holding") {
      const holding = wallet?.holdings.find((candidate) => candidate.id === live.holdingId);
      return `${holding?.name ?? ""} · ${walletName}`;
    }
    const pocket = live.pocketId === null ? null : wallet?.pockets.find((candidate) => candidate.id === live.pocketId);
    return pocket === null || pocket === undefined ? walletName : `${walletName} · ${pocket.name}`;
  }

  const holdingFor = $derived.by(() => {
    if (item === null || item.kind !== "holding") return null;
    const wallet = payload.wallets.find((candidate) => candidate.account.id === item.accountId);
    const holding = wallet?.holdings.find((candidate) => candidate.id === item.holdingId) ?? null;
    return holding === null || wallet === undefined ? null : { holding, wallet };
  });
</script>

{#key key}
  {#if key === null && !settling}
    <!-- The summary: the walk is over, and a skipped step can be reopened from here. -->
    <div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header class="shrink-0 px-4 pb-3 text-white" style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); padding-top: max(env(safe-area-inset-top), 36px);">
        <div class="text-base font-extrabold">{t(lang, "updateBalances")}</div>
      </header>
      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <p data-session-summary-line class="text-sm font-bold text-[var(--text-primary)]">
          {t(lang, "sessionSummaryLine")
            .replace("{updated}", String(summary.updated))
            .replace("{checked}", String(summary.checked))
            .replace("{skipped}", String(summary.skipped))}{#if summary.gone > 0}
            · {t(lang, "sessionGone").replace("{n}", String(summary.gone))}{/if}
        </p>
        <p class="text-sm text-[var(--text-secondary)]">
          {t(lang, "sessionTotalLine")
            .replace("{total}", formatBaht(payload.totalAssetsSatang, true))
            .replace("{change}", changeText(summary.totalChangeSatang))}
        </p>
        {#if summary.skippedKeys.length > 0}
          <p class="pt-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "sessionSkipped")}</p>
          <div class="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
            {#each summary.skippedKeys as skipped (skipped)}
              <button
                type="button"
                data-session-skipped-row
                onclick={() => move({ type: "goto", key: skipped, at: new Date().toISOString() })}
                class="flex min-h-11 w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold active:bg-[var(--bg-card-sub)]"
              >
                <span class="truncate">{labelFor(skipped)}</span>
                <span class="shrink-0 text-[var(--brand-text)]">›</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
      <div class="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4" style="padding-bottom: max(env(safe-area-inset-bottom), 24px);">
        <button
          type="button"
          data-session-done
          onclick={() => {
            finish();
          }}
          class="w-full rounded-full bg-[var(--brand)] py-3.5 text-base font-bold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)]"
        >
          {t(lang, "sessionDone")}
        </button>
      </div>
    </div>
  {:else if item === null}
    <!-- A step the payload no longer holds: the next move resolves it away. -->
  {:else if item.kind === "slot"}
    <ReconcileSheet
      {lang}
      {accounts}
      wallets={payload}
      {categories}
      accountId={item.accountId}
      pocketId={item.pocketId}
      onClose={quit}
      onChanged={onReload}
      onStale={onReload}
      backHandler={padBack}
      onSaved={(_next, outcome, adjustmentId) =>
        move({ type: "saved", outcome: outcome ?? "updated", adjustmentId: adjustmentId ?? null, at: new Date().toISOString() })}
      session={{
        position,
        total,
        onSkip: () => move({ type: "skip", at: new Date().toISOString() }),
        onBack: backAvailable ? () => move({ type: "back", at: new Date().toISOString() }) : null,
        onQuit: quit,
        counterpartChecked: (accountId, pocketId) => counterpartChecked(session, accountId, pocketId),
        counterpartAdjustments: (accountId, pocketId) => counterpartAdjustments(session, accountId, pocketId),
      }}
    />
  {:else if holdingFor !== null}
    <SessionHoldingStep
      {lang}
      holding={holdingFor.holding}
      walletName={walletNameOf(holdingFor.wallet.account.id)}
      {position}
      {total}
      backHandler={padBack}
      onSaved={(outcome) => move({ type: "saved", outcome, adjustmentId: null, at: new Date().toISOString() })}
      onSkip={() => move({ type: "skip", at: new Date().toISOString() })}
      onBack={backAvailable ? () => move({ type: "back", at: new Date().toISOString() }) : null}
      onQuit={quit}
      onUnits={() => (holdingSheetId = holdingFor.holding.id)}
      onGone={() => void reloadAndResolve()}
    />
    {#if holdingSheetId !== null}
      <HoldingSheet
        {lang}
        account={holdingFor.wallet.account}
        holding={holdingFor.holding}
        bind:confirmOpen={holdingConfirmOpen}
        onClose={() => {
          holdingConfirmOpen = false;
          holdingSheetId = null;
        }}
        onSaved={() => {
          holdingConfirmOpen = false;
          holdingSheetId = null;
          void move({ type: "saved", outcome: "updated", adjustmentId: null, at: new Date().toISOString() });
        }}
      />
    {/if}
  {/if}
{/key}
