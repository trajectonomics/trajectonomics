<script lang="ts">
  // The sharing hub, under the Sync status: the spaces this phone keeps, the join requests to answer,
  // the joins waiting for a code, the summaries shared with this account, and the create and join forms.
  // It renders nothing until there is something to share with, so a personal-only phone keeps its screen.
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import SyncMembers from "./SyncMembers.svelte";
  import SyncShared from "./SyncShared.svelte";
  import {
    api,
    type SyncRequestView,
    type SyncSharedSpace,
    type SyncSpace,
    type SyncSpaceKind,
  } from "$lib/api";
  import { countLabel } from "$lib/countLabel";
  import { t, type I18nKey, type Lang } from "$lib/i18n";
  import { fixedCode } from "$lib/sync.ts";
  import {
    canonicalCode,
    codeMatches,
    formatSafetyCode,
    groupSpaces,
    hasInvitesToCheck,
    hasSharing,
    isWholeCode,
    roleKey,
    sharingErrorWord,
    type SharingWord,
  } from "$lib/syncSharing.ts";

  let { lang }: { lang: Lang } = $props();

  type View = "hub" | "create" | "join" | "members";

  const FIELD = "min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]";
  const PRIMARY = "min-h-12 w-full rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]";
  const SECONDARY = "min-h-12 w-full rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-sm font-bold disabled:opacity-50";
  const CARD = "flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4";
  const CREATE_KINDS: readonly SyncSpaceKind[] = ["household", "summary"];

  let spaces = $state<SyncSpace[]>([]);
  let shared = $state<SyncSharedSpace[]>([]);
  let requests = $state<SyncRequestView[]>([]);
  let view = $state<View>("hub");
  let openSpace = $state<SyncSpace | null>(null);
  let notice = $state<{ word: SharingWord; code: string | null } | null>(null);
  let busy = $state(false);
  /** The codes typed for each join request (by invite) and each waiting join (by space). Never logged. */
  let requestCodes = $state<Record<string, string>>({});
  let joinCodes = $state<Record<string, string>>({});
  let createKind = $state<SyncSpaceKind>("household");
  let createName = $state("");
  let createMyName = $state("");
  let joinLink = $state("");
  let joinMyName = $state("");
  /** The code this phone shows after a join request, for the inviter to type in. */
  let joinedCode = $state<string | null>(null);

  const groups = $derived(groupSpaces(spaces));
  // Every real synced phone has at least its personal space (`spaces.length > 0`), so personal-only
  // accounts can create or join spaces; the screenshot fixture returns empty lists and stays unchanged.
  const visible = $derived(
    spaces.length > 0 || hasSharing(groups, shared.length) || requests.length > 0 || view !== "hub",
  );
  const kept = $derived([...groups.households, ...groups.ownedSummaries]);
  const canCreate = $derived(createName.trim().length > 0 && createMyName.trim().length > 0);
  const canJoin = $derived(joinLink.trim().length > 0 && joinMyName.trim().length > 0);

  function failed(error: unknown): void {
    const code = fixedCode(error);
    notice = { word: sharingErrorWord(code), code };
  }

  async function load(): Promise<void> {
    try {
      const [list, sharedList] = await Promise.all([api.syncSpaces(), api.syncShared()]);
      spaces = list;
      shared = sharedList;
      requests = hasInvitesToCheck(list) ? await api.syncRequests() : [];
    } catch (error) {
      failed(error);
    }
  }

  onMount(() => {
    void load();
  });

  /** Runs one change: the busy flag and the notice are set around it, and the lists reload after it. */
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

  function showView(next: View): void {
    view = next;
    notice = null;
    joinedCode = null;
  }

  function backToHub(): void {
    openSpace = null;
    showView("hub");
  }

  function openMembers(space: SyncSpace): void {
    openSpace = space;
    showView("members");
  }

  function spaceName(spaceId: string): string {
    return spaces.find((space) => space.spaceId === spaceId)?.name ?? t(lang, "shareUnnamed");
  }

  function requestStatusKey(status: SyncRequestView["status"]): I18nKey {
    if (status === "expired") return "shareStatusExpired";
    if (status === "cleared") return "shareStatusCleared";
    return "shareStatusUnknown";
  }

  function createSpace(event: SubmitEvent): void {
    event.preventDefault();
    if (!canCreate) return;
    const name = createName.trim();
    const myName = createMyName.trim();
    void act(async () => {
      const summaries = createKind === "summary" ? ["openjot.month-summary"] : null;
      await api.syncSpaceCreate({ kind: createKind, name, myName, summaries });
      createName = "";
      createMyName = "";
      showView("hub");
    });
  }

  function sendJoin(event: SubmitEvent): void {
    event.preventDefault();
    if (!canJoin) return;
    const link = joinLink.trim();
    const myName = joinMyName.trim();
    void act(async () => {
      const reply = await api.syncJoinSpace({ link, myName });
      joinLink = "";
      joinedCode = reply.safetyCode;
    });
  }

  function acceptJoin(space: SyncSpace): void {
    const typed = joinCodes[space.spaceId] ?? "";
    if (!isWholeCode(typed)) return;
    void act(async () => {
      await api.syncAccept({ spaceId: space.spaceId, code: canonicalCode(typed) });
    });
  }

  function admit(request: SyncRequestView): void {
    const typed = requestCodes[request.inviteId] ?? "";
    if (request.safetyCode === undefined || !codeMatches(typed, request.safetyCode)) return;
    void act(async () => {
      await api.syncAdmit({ inviteId: request.inviteId, code: canonicalCode(typed) });
    });
  }

  function decline(request: SyncRequestView): void {
    void act(async () => {
      await api.syncDecline({ inviteId: request.inviteId });
    });
  }
</script>

{#if visible}
  <section class="flex flex-col gap-6 border-t border-[var(--border-subtle)] pt-6" aria-labelledby="share-title" data-sync-sharing={view}>
    <h3 id="share-title" class="text-base font-extrabold text-[var(--text-primary)]">{t(lang, "shareTitle")}</h3>

    {#if notice !== null}
      <p role="alert" class="text-xs leading-snug text-rose-700 dark:text-rose-300">
        {t(lang, notice.word.key)}{#if notice.word.showCode && notice.code !== null}<br />{t(lang, "syncErrCode").replace("{code}", notice.code)}{/if}
      </p>
    {/if}

    {#if view === "hub"}
      {#if requests.length > 0}
        <div class="flex flex-col gap-3">
          <h4 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareRequestsTitle")}</h4>
          {#each requests as request (request.inviteId)}
            <article class={CARD} data-request={request.inviteId}>
              <p class="text-xs text-[var(--text-muted)]">{spaceName(request.spaceId)}</p>
              {#if request.status === "ready" && request.name !== undefined && request.safetyCode !== undefined}
                <p class="text-sm font-bold text-[var(--text-primary)]">
                  {t(lang, "shareRequestFrom").replace("{name}", request.name)}
                </p>
                <p class="text-xs text-[var(--text-muted)]">
                  {#if request.role !== undefined}{t(lang, roleKey(request.role))}{/if}{#if request.history !== undefined} · {request.history === "from-now" ? t(lang, "shareHistoryFromNow") : t(lang, "shareHistoryAll")}{/if}
                </p>
                <label class="flex flex-col gap-1.5">
                  <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareRequestCodeLabel")}</span>
                  <input
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    value={requestCodes[request.inviteId] ?? ""}
                    oninput={(event) => (requestCodes = { ...requestCodes, [request.inviteId]: event.currentTarget.value })}
                    class={FIELD}
                  />
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" onclick={() => decline(request)} disabled={busy} class="min-h-11 rounded-xl text-sm font-bold text-[var(--text-secondary)] disabled:opacity-50">
                    {t(lang, "shareDecline")}
                  </button>
                  <button
                    type="button"
                    onclick={() => admit(request)}
                    disabled={busy || !codeMatches(requestCodes[request.inviteId] ?? "", request.safetyCode)}
                    class="min-h-11 rounded-xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-50"
                  >
                    {t(lang, "shareAdmit")}
                  </button>
                </div>
              {:else}
                <p class="text-sm text-[var(--text-secondary)]">{t(lang, requestStatusKey(request.status))}</p>
                <button type="button" onclick={() => decline(request)} disabled={busy} class="min-h-11 text-xs font-bold text-[var(--text-muted)] disabled:opacity-50">
                  {t(lang, "shareDecline")}
                </button>
              {/if}
            </article>
          {/each}
        </div>
      {/if}

      {#if groups.pending.length > 0}
        <div class="flex flex-col gap-3">
          <h4 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareWaitingTitle")}</h4>
          {#each groups.pending as pending (pending.spaceId)}
            <article class={CARD}>
              <p class="text-sm font-bold text-[var(--text-primary)]">
                {pending.name ?? pending.spaceId.slice(0, 8)}
              </p>
              {#if pending.waiting !== null && pending.waiting !== undefined}
                {@const info = typeof pending.waiting === "object" ? (pending.waiting as Record<string, unknown>) : null}
                {#if info !== null}
                  <p class="text-xs text-[var(--text-muted)]">
                    {typeof info.inviterName === "string"
                      ? info.inviterName
                      : typeof info.inviter_name === "string"
                        ? info.inviter_name
                        : typeof info.inviterAccountId === "string"
                          ? info.inviterAccountId
                          : typeof info.inviter === "string"
                            ? info.inviter
                            : pending.spaceId.slice(0, 8)}{#if typeof info.role === "string"} · {info.role}{/if}
                  </p>
                {/if}
                <label class="flex flex-col gap-1.5">
                  <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareAcceptCode")}</span>
                  <input
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    value={joinCodes[pending.spaceId] ?? ""}
                    oninput={(event) => (joinCodes = { ...joinCodes, [pending.spaceId]: event.currentTarget.value })}
                    class={FIELD}
                  />
                </label>
                <button
                  type="button"
                  onclick={() => acceptJoin(pending)}
                  disabled={busy || !isWholeCode(joinCodes[pending.spaceId] ?? "")}
                  class={PRIMARY}
                >
                  {t(lang, "shareAcceptAction")}
                </button>
              {:else}
                <p class="text-xs text-[var(--text-muted)]">{t(lang, "shareWaitingTitle")}</p>
              {/if}
            </article>
          {/each}
        </div>
      {/if}

      {#if kept.length > 0}
        <ul class="flex flex-col gap-2">
          {#each kept as space (space.spaceId)}
            <li>
              <button
                type="button"
                onclick={() => openMembers(space)}
                class="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left"
              >
                <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Icon name={space.kind === "summary" ? "chart-pie" : "house"} class="size-5" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-bold text-[var(--text-primary)]">{space.name ?? t(lang, "shareUnnamed")}</span>
                  <span class="block text-xs text-[var(--text-muted)]">
                    {space.kind === "summary" ? t(lang, "shareKindSummary") : t(lang, "shareKindHousehold")}
                    · {countLabel(space.members, lang, "shareMembersOne", "shareMembers")}
                  </span>
                </span>
                <span class="flex shrink-0 flex-col items-end gap-1">
                  {#if space.role !== null}
                    <span class="rounded-full bg-[var(--bg-card-sub)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                      {t(lang, roleKey(space.role))}
                    </span>
                  {/if}
                  {#if space.ledger}
                    <span class="text-[11px] text-[var(--text-muted)]">{t(lang, "shareLedger")}</span>
                  {/if}
                </span>
                <Icon name="chevron-right" class="size-4 shrink-0 text-[var(--text-muted)]" />
              </button>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="flex flex-col gap-2">
        <button type="button" onclick={() => showView("create")} class={PRIMARY}>{t(lang, "shareCreate")}</button>
        <button type="button" onclick={() => showView("join")} class={SECONDARY}>{t(lang, "shareJoin")}</button>
      </div>

      {#if shared.length > 0}
        <SyncShared {lang} views={shared} />
      {/if}
    {:else if view === "create"}
      <form class="flex flex-col gap-4" onsubmit={createSpace}>
        <h4 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareCreateTitle")}</h4>
        <fieldset class="flex flex-col gap-2">
          <legend class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareKindLabel")}</legend>
          <div class="grid grid-cols-2 gap-2">
            {#each CREATE_KINDS as kind (kind)}
              <button
                type="button"
                aria-pressed={createKind === kind}
                onclick={() => (createKind = kind)}
                class="min-h-11 rounded-xl border text-sm font-bold {createKind === kind
                  ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                  : 'border-[var(--border-strong)] text-[var(--text-secondary)]'}"
              >
                {kind === "household" ? t(lang, "shareKindHousehold") : t(lang, "shareKindSummary")}
              </button>
            {/each}
          </div>
          <p class="text-xs leading-relaxed text-[var(--text-muted)]">{t(lang, "shareCreateHint")}</p>
        </fieldset>
        <label class="flex flex-col gap-1.5">
          <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareSpaceName")}</span>
          <input type="text" bind:value={createName} class={FIELD} />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareMyName")}</span>
          <input type="text" bind:value={createMyName} class={FIELD} />
        </label>
        <button type="submit" disabled={busy || !canCreate} class={PRIMARY}>{t(lang, "shareCreateAction")}</button>
        <button type="button" onclick={backToHub} class="min-h-11 text-xs font-bold text-[var(--text-muted)]">{t(lang, "cancel")}</button>
      </form>
    {:else if view === "join"}
      {#if joinedCode !== null}
        <div class="flex flex-col gap-4 text-center">
          <p class="text-sm leading-relaxed text-[var(--text-primary)]">{t(lang, "shareJoinShow")}</p>
          <p class="text-lg font-extrabold tabular-nums text-[var(--text-primary)]">{formatSafetyCode(joinedCode)}</p>
          <button type="button" onclick={backToHub} class={SECONDARY}>{t(lang, "shareDone")}</button>
        </div>
      {:else}
        <form class="flex flex-col gap-4" onsubmit={sendJoin}>
          <h4 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareJoinTitle")}</h4>
          <label class="flex flex-col gap-1.5">
            <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareLinkLabel")}</span>
            <input type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" bind:value={joinLink} class={FIELD} />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "shareMyName")}</span>
            <input type="text" bind:value={joinMyName} class={FIELD} />
          </label>
          <button type="submit" disabled={busy || !canJoin} class={PRIMARY}>{t(lang, "shareJoinAction")}</button>
          <button type="button" onclick={backToHub} class="min-h-11 text-xs font-bold text-[var(--text-muted)]">{t(lang, "cancel")}</button>
        </form>
      {/if}
    {:else if view === "members" && openSpace !== null}
      <SyncMembers {lang} space={openSpace} onBack={backToHub} onChanged={() => void load()} />
    {/if}
  </section>
{/if}
