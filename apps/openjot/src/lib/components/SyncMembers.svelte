<script lang="ts">
  // One space's members and settings. What this account may change follows its role (syncSharing.ts,
  // which mirrors the rules the log enforces), so a button is offered only when the adapter would accept it.
  import { onMount, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import {
    api,
    type SyncGrantRole,
    type SyncHistory,
    type SyncMember,
    type SyncRemoveDryReply,
    type SyncSpace,
  } from "$lib/api";
  import { countLabel } from "$lib/countLabel";
  import { t, type I18nKey, type Lang } from "$lib/i18n";
  import { fixedCode } from "$lib/sync.ts";
  import {
    canChooseSummaries,
    canInvite,
    canLeave,
    canManageMembers,
    canRemove,
    formatSafetyCode,
    inviteRolesFor,
    memberLabel,
    roleKey,
    settableRolesFor,
    sharingErrorWord,
    summariesAfter,
    SUMMARY_TYPES,
    type SharingWord,
    type SummaryType,
  } from "$lib/syncSharing.ts";

  let {
    lang,
    space,
    summaries = null,
    onBack,
    onChanged,
  }: {
    lang: Lang;
    space: SyncSpace;
    /** The summary types the space shares, once this phone can read them (`SpaceView` does not give them yet). */
    summaries?: readonly string[] | null;
    onBack: () => void;
    /** Called after a change that another list may show (a member left, was removed, or changed role). */
    onChanged: () => void;
  } = $props();

  const SUMMARY_LABELS: Record<SummaryType, I18nKey> = {
    "openjot.month-summary": "shareSummaryMonth",
    "openretire.plan-summary": "sharePlanSummary",
  };

  const myRole = $derived(space.role);
  const grants = $derived(inviteRolesFor(myRole, space.kind));

  let members = $state<SyncMember[]>([]);
  let notice = $state<{ word: SharingWord; code: string | null } | null>(null);
  let busy = $state(false);
  /** The member whose role is being changed, and the role picked for them. */
  let roleFor = $state<string | null>(null);
  let roleChoice = $state<SyncGrantRole>("writer");
  /** The member whose removal is being previewed: the dry run lists what the re-sign would do. */
  let removing = $state<{ member: SyncMember; preview: SyncRemoveDryReply } | null>(null);
  let confirmLeave = $state(false);
  let inviteRole = $state<SyncGrantRole>(untrack(() => (space.kind === "summary" ? "reader" : "writer")));
  let inviteHistory = $state<SyncHistory>("all");
  /** The invite link, shown once for copying. It carries the invite's secret, so it is never logged. */
  let inviteLink = $state<string | null>(null);
  let copied = $state(false);
  let chosen = $state<string[]>(untrack(() => [...(summaries ?? [])]));

  function failed(error: unknown): void {
    const code = fixedCode(error);
    notice = { word: sharingErrorWord(code), code };
  }

  async function load(): Promise<void> {
    try {
      members = await api.syncMembers({ spaceId: space.spaceId });
    } catch (error) {
      failed(error);
    }
  }

  onMount(() => {
    void load();
  });

  /** Runs one change: the busy flag and the notice are set around it, and the members list reloads after it. */
  async function act(run: () => Promise<void>): Promise<void> {
    busy = true;
    notice = null;
    try {
      await run();
      await load();
    } catch (error) {
      failed(error);
    } finally {
      busy = false;
    }
  }

  async function createInvite(): Promise<void> {
    busy = true;
    notice = null;
    try {
      const reply = await api.syncInvite({
        spaceId: space.spaceId,
        role: inviteRole,
        history: inviteHistory,
      });
      inviteLink = reply.link;
      copied = false;
    } catch (error) {
      failed(error);
    } finally {
      busy = false;
    }
  }

  async function copyLink(): Promise<void> {
    if (inviteLink === null) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      copied = true;
    } catch {
      // The link stays on screen, selected by the person's own copy.
      copied = false;
    }
  }

  function startRole(member: SyncMember): void {
    roleFor = member.accountId;
    roleChoice = settableRolesFor(myRole, member.role, space.kind)[0] ?? "reader";
  }

  function saveRole(member: SyncMember): Promise<void> {
    const role = roleChoice;
    return act(async () => {
      await api.syncSetRole({ spaceId: space.spaceId, accountId: member.accountId, role });
      roleFor = null;
      onChanged();
    });
  }

  async function previewRemove(member: SyncMember): Promise<void> {
    busy = true;
    notice = null;
    try {
      const outcome = await api.syncRemove({
        spaceId: space.spaceId,
        accountId: member.accountId,
        dryRun: true,
      });
      if ("dryRun" in outcome) removing = { member, preview: outcome };
    } catch (error) {
      failed(error);
    } finally {
      busy = false;
    }
  }

  function confirmRemove(): Promise<void> {
    const target = removing;
    if (target === null) return Promise.resolve();
    return act(async () => {
      await api.syncRemove({ spaceId: space.spaceId, accountId: target.member.accountId, dryRun: false });
      removing = null;
      onChanged();
    });
  }

  function leave(): Promise<void> {
    busy = true;
    notice = null;
    return api
      .syncLeave({ spaceId: space.spaceId })
      .then(() => {
        onChanged();
        onBack();
      })
      .catch((error: unknown) => failed(error))
      .finally(() => {
        busy = false;
      });
  }

  function setSummary(type: SummaryType, on: boolean): Promise<void> {
    return act(async () => {
      const reply = await api.syncSummaries({
        spaceId: space.spaceId,
        summaries: summariesAfter(chosen, type, on),
      });
      chosen = [...reply.summaries];
      onChanged();
    });
  }

  function removeCopy(preview: SyncRemoveDryReply, name: string): string {
    return countLabel(preview.records.length, lang, "shareRemoveCountOne", "shareRemoveCount").replace("{name}", name);
  }
</script>

<section class="flex flex-col gap-5" aria-labelledby="share-members-title" data-share-members={space.spaceId}>
  <header class="flex items-center gap-3">
    <button
      type="button"
      onclick={onBack}
      aria-label={t(lang, "back")}
      class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:opacity-75"
    >
      <Icon name="arrow-left" class="size-5" />
    </button>
    <div class="min-w-0">
      <h4 id="share-members-title" class="truncate text-base font-extrabold text-[var(--text-primary)]">
        {space.name ?? t(lang, "shareUnnamed")}
      </h4>
      <p class="text-xs text-[var(--text-muted)]">
        {space.kind === "household" ? t(lang, "shareKindHousehold") : space.kind === "summary" ? t(lang, "shareKindSummary") : ""}
        {#if myRole !== null}· {t(lang, roleKey(myRole))}{/if}
      </p>
    </div>
  </header>

  {#if notice !== null}
    <p role="alert" class="text-xs leading-snug text-rose-700 dark:text-rose-300">
      {t(lang, notice.word.key)}{#if notice.word.showCode && notice.code !== null}<br />{t(lang, "syncErrCode").replace("{code}", notice.code)}{/if}
    </p>
  {/if}

  <div class="flex flex-col gap-3">
    <h5 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareMembersTitle")}</h5>
    <ul class="flex flex-col gap-3">
      {#each members as member (member.accountId)}
        <li class="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4" data-member={member.accountId}>
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-bold text-[var(--text-primary)]">
                {memberLabel(member.name, member.accountId)}
                {#if member.you}<span class="text-xs font-normal text-[var(--text-muted)]">({t(lang, "shareYou")})</span>{/if}
              </p>
              <p class="text-[11px] tabular-nums text-[var(--text-muted)]">
                {t(lang, "shareSafetyCode")}: {formatSafetyCode(member.safetyCode)}
              </p>
            </div>
            <span class="shrink-0 rounded-full bg-[var(--bg-card-sub)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)]">
              {t(lang, roleKey(member.role))}
            </span>
          </div>

          {#if !member.you && canManageMembers(myRole) && removing?.member.accountId !== member.accountId && roleFor !== member.accountId}
            <div class="flex flex-wrap gap-2">
              {#if settableRolesFor(myRole, member.role, space.kind).length > 0}
                <button
                  type="button"
                  onclick={() => startRole(member)}
                  disabled={busy}
                  class="min-h-11 rounded-xl border border-[var(--brand-border)] px-3 text-xs font-bold text-[var(--brand-text)] disabled:opacity-50"
                >
                  {t(lang, "shareChangeRole")}
                </button>
              {/if}
              {#if canRemove(myRole, member.role)}
                <button
                  type="button"
                  onclick={() => previewRemove(member)}
                  disabled={busy}
                  class="min-h-11 rounded-xl px-3 text-xs font-bold text-rose-700 disabled:opacity-50 dark:text-rose-300"
                >
                  {t(lang, "shareRemove")}
                </button>
              {/if}
            </div>
          {/if}

          {#if roleFor === member.accountId}
            <div class="flex flex-col gap-2">
              <label class="flex flex-col gap-1.5">
                <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareInviteRole")}</span>
                <select
                  bind:value={roleChoice}
                  class="min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)]"
                >
                  {#each settableRolesFor(myRole, member.role, space.kind) as role (role)}
                    <option value={role}>{t(lang, roleKey(role))}</option>
                  {/each}
                </select>
              </label>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick={() => (roleFor = null)} class="min-h-11 rounded-xl text-sm font-bold text-[var(--text-muted)]">
                  {t(lang, "cancel")}
                </button>
                <button
                  type="button"
                  onclick={() => saveRole(member)}
                  disabled={busy}
                  class="min-h-11 rounded-xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-50"
                >
                  {t(lang, "shareSave")}
                </button>
              </div>
            </div>
          {/if}

          {#if removing?.member.accountId === member.accountId}
            <div class="flex flex-col gap-2">
              <p class="text-xs leading-relaxed text-[var(--text-secondary)]">{removeCopy(removing.preview, memberLabel(member.name, member.accountId))}</p>
              {#if removing.preview.unreadable > 0}
                <p class="text-xs text-amber-700 dark:text-amber-300">
                  {t(lang, "shareRemoveUnreadable").replace("{n}", String(removing.preview.unreadable))}
                </p>
              {/if}
              <button
                type="button"
                onclick={confirmRemove}
                disabled={busy}
                class="min-h-12 w-full rounded-2xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-50"
              >
                {t(lang, "shareRemoveAction")}
              </button>
              <button type="button" onclick={() => (removing = null)} class="min-h-11 text-xs font-bold text-[var(--text-muted)]">
                {t(lang, "cancel")}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </div>

  {#if canInvite(myRole, space.kind)}
    <div class="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] p-4">
      <h5 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareInviteTitle")}</h5>
      <label class="flex flex-col gap-1.5">
        <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareInviteRole")}</span>
        <select
          bind:value={inviteRole}
          onchange={() => {
            inviteLink = null;
            copied = false;
          }}
          class="min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)]"
        >
          {#each grants as role (role)}
            <option value={role}>{t(lang, roleKey(role))}</option>
          {/each}
        </select>
      </label>
      <fieldset class="flex flex-col gap-1.5">
        <legend class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareInviteHistory")}</legend>
        <label class="flex min-h-11 items-center gap-2 text-sm text-[var(--text-primary)]">
          <input
            type="radio"
            name="share-history"
            value="all"
            bind:group={inviteHistory}
            onchange={() => {
              inviteLink = null;
              copied = false;
            }}
          />
          {t(lang, "shareHistoryAll")}
        </label>
        <label class="flex min-h-11 items-center gap-2 text-sm text-[var(--text-primary)]">
          <input
            type="radio"
            name="share-history"
            value="from-now"
            bind:group={inviteHistory}
            onchange={() => {
              inviteLink = null;
              copied = false;
            }}
          />
          {t(lang, "shareHistoryFromNow")}
        </label>
      </fieldset>
      {#if inviteLink === null}
        <button
          type="button"
          onclick={createInvite}
          disabled={busy}
          class="min-h-12 w-full rounded-2xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-50"
        >
          {t(lang, "shareInviteAction")}
        </button>
      {:else}
        <label class="flex flex-col gap-1.5">
          <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareLinkLabel")}</span>
          <input
            readonly
            value={inviteLink}
            class="min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 font-mono text-xs text-[var(--text-primary)]"
          />
        </label>
        <button type="button" onclick={copyLink} class="min-h-11 rounded-xl border border-[var(--brand-border)] text-sm font-bold text-[var(--brand-text)]">
          {copied ? t(lang, "syncCopied") : t(lang, "shareCopyLink")}
        </button>
        <p class="text-xs leading-relaxed text-[var(--text-muted)]">{t(lang, "shareInviteNote")}</p>
      {/if}
    </div>
  {/if}

  {#if canChooseSummaries(myRole, space.kind)}
    <div class="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] p-4">
      <h5 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareSummaryTypes")}</h5>
      {#if summaries === null}
        <p class="text-xs leading-relaxed text-[var(--text-muted)]">{t(lang, "shareSummaryWait")}</p>
      {:else}
        {#each SUMMARY_TYPES as type (type)}
          <label class="flex min-h-11 items-center gap-2 text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={chosen.includes(type)}
              disabled={busy}
              onchange={(event) => setSummary(type, event.currentTarget.checked)}
            />
            {t(lang, SUMMARY_LABELS[type])}
          </label>
        {/each}
      {/if}
    </div>
  {/if}

  {#if canLeave(myRole)}
    <div class="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] p-4">
      <h5 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareLeaveTitle")}</h5>
      <p class="text-xs leading-relaxed text-[var(--text-muted)]">{t(lang, "shareLeaveNote")}</p>
      {#if confirmLeave}
        <button
          type="button"
          onclick={leave}
          disabled={busy}
          class="min-h-12 w-full rounded-2xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-50"
        >
          {t(lang, "shareLeaveAction")}
        </button>
        <button type="button" onclick={() => (confirmLeave = false)} class="min-h-11 text-xs font-bold text-[var(--text-muted)]">
          {t(lang, "cancel")}
        </button>
      {:else}
        <button
          type="button"
          onclick={() => (confirmLeave = true)}
          class="min-h-12 w-full rounded-2xl border border-[var(--brand-border)] text-sm font-bold text-[var(--brand-text)]"
        >
          {t(lang, "shareLeaveAction")}
        </button>
      {/if}
    </div>
  {/if}
</section>
