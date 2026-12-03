<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import MooMascot from "./MooMascot.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import PaybackSheet from "./PaybackSheet.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { track } from "$lib/analytics";
  import { canPickContact, pickContact } from "$lib/contacts";
  import { messageFor } from "$lib/debtErrors";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import { personColor } from "$lib/personColor";
  import type { AppTheme } from "$lib/theme";
  import type { Account, Category, DebtItem, PersonItem, RecordItem } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    theme,
    periodRecords,
    refreshToken = 0,
    backHandler,
    onBack,
    onOpenRecord,
    onEditOwedRecord,
    onAddOwedExpense,
    onChanged,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    theme: AppTheme;
    periodRecords: RecordItem[];
    /** Bumped by Home after a record's debts changed elsewhere, to read them again. */
    refreshToken?: number;
    backHandler?: { current: (() => boolean) | null };
    onBack: () => void;
    onOpenRecord: (recordId: string) => void;
    /** Opens an existing record with the owed-back section switched on. */
    onEditOwedRecord: (record: RecordItem) => void;
    /** Opens a new spending record with the owed-back section switched on. */
    onAddOwedExpense: () => void;
    onChanged: () => void;
  } = $props();

  let openDebts = $state<DebtItem[]>([]);
  let people = $state<PersonItem[]>([]);
  let loaded = $state(false);
  let loadError = $state<string | null>(null);
  let tab = $state<"owed" | "people">("owed");
  let menuOpen = $state(false);
  let historyOpen = $state(false);
  let historyDebts = $state<DebtItem[]>([]);
  let historyLoading = $state(false);
  let pickOpen = $state(false);
  let payback = $state<{
    person: { id: string; name: string };
    debts: DebtItem[];
  } | null>(null);
  let personSheet = $state<PersonItem | null>(null);
  let renameValue = $state("");
  let personError = $state<string | null>(null);
  let addName = $state("");
  let addError = $state<string | null>(null);
  let busy = $state(false);
  let toast = $state<{ text: string; actionLabel?: string; action?: () => void } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let seenToken = 0;

  const paybackClose = { current: null as (() => void) | null };
  const personClose = { current: null as (() => void) | null };
  const pickClose = { current: null as (() => void) | null };

  const totalOwed = $derived(openDebts.reduce((sum, debt) => sum + debt.outstandingSatang, 0));

  /** One row per person with open debts, in `listPeople` order. */
  const owedPeople = $derived.by(() =>
    people
      .map((person) => ({
        person,
        debts: openDebts.filter((debt) => debt.personId === person.id),
        total: openDebts
          .filter((debt) => debt.personId === person.id)
          .reduce((sum, debt) => sum + debt.outstandingSatang, 0),
      }))
      .filter((row) => row.debts.length > 0),
  );

  const barLabel = $derived(
    `${t(lang, "owedToYou")}: ${owedPeople
      .map((row) => `${row.person.name} ${formatBaht(row.total, true)}`)
      .join(", ")}`,
  );

  /** Spending records whose debts do not already cover the whole amount, newest first. */
  const pickable = $derived(
    periodRecords
      .filter((record) => record.kind === "spending")
      .filter(
        (record) =>
          (record.debts ?? []).reduce((sum, debt) => sum + debt.amountSatang, 0) < record.amountSatang,
      )
      .slice()
      .sort(
        (a, b) =>
          b.localDate.localeCompare(a.localDate) ||
          (b.localTime ?? "").localeCompare(a.localTime ?? ""),
      ),
  );

  function recordLabel(debt: DebtItem): string {
    const record = debt.record;
    if (record.payeeRaw) return record.payeeRaw;
    if (record.note) return record.note;
    const category = categories.find((candidate) => candidate.id === record.categoryId) ?? null;
    if (category) return lang === "th" ? category.nameTh : category.nameEn;
    return t(lang, "spending");
  }

  function categoryOf(record: RecordItem): Category | null {
    return categories.find((candidate) => candidate.id === record.categoryId) ?? null;
  }

  function recordTitle(record: RecordItem): string {
    if (record.payeeRaw) return record.payeeRaw;
    if (record.note) return record.note;
    const category = categoryOf(record);
    if (category) return lang === "th" ? category.nameTh : category.nameEn;
    return t(lang, "spending");
  }

  async function loadHistory() {
    historyLoading = true;
    try {
      const all = await api.listDebts("all");
      historyDebts = all
        .filter((debt) => debt.status !== "open")
        .sort(
          (a, b) =>
            b.record.localDate.localeCompare(a.record.localDate) ||
            b.createdAt.localeCompare(a.createdAt),
        )
        .slice(0, 50);
    } catch (caught) {
      showToast(messageFor(caught, lang));
    } finally {
      historyLoading = false;
    }
  }

  async function reload(fireChanged = true) {
    try {
      const [debts, listed] = await Promise.all([api.listDebts("open"), api.listPeople()]);
      openDebts = debts;
      people = listed;
      loadError = null;
      loaded = true;
      if (historyOpen) await loadHistory();
    } catch (caught) {
      loadError = messageFor(caught, lang);
      loaded = true;
    }
    if (fireChanged) onChanged();
  }

  onMount(() => {
    untrack(() => void reload());
  });

  $effect(() => {
    const token = refreshToken;
    if (token === seenToken) return;
    seenToken = token;
    untrack(() => void reload(false));
  });

  $effect(() => {
    if (!backHandler) return;
    backHandler.current = () => {
      if (menuOpen) {
        menuOpen = false;
        return true;
      }
      if (payback !== null) {
        payback = null;
        return true;
      }
      if (personSheet !== null) {
        personSheet = null;
        return true;
      }
      if (pickOpen) {
        pickOpen = false;
        return true;
      }
      if (historyOpen) {
        historyOpen = false;
        return true;
      }
      return false;
    };
    return () => {
      backHandler.current = null;
    };
  });

  $effect(() => {
    return () => {
      if (toastTimer !== null) clearTimeout(toastTimer);
    };
  });

  function showToast(text: string, actionLabel?: string, action?: () => void) {
    if (toastTimer !== null) clearTimeout(toastTimer);
    toast = { text, actionLabel, action };
    toastTimer = setTimeout(() => {
      toast = null;
      toastTimer = null;
    }, 6000);
  }

  function openPayback(person: PersonItem, debts: DebtItem[]) {
    if (debts.length === 0) return;
    payback = { person: { id: person.id, name: person.name }, debts };
  }

  async function afterPayment(result: { amountSatang: number; walletLabel: string }) {
    payback = null;
    showToast(
      t(lang, "moneyBackIn")
        .replace("{amount}", formatBaht(result.amountSatang, true))
        .replace("{wallet}", result.walletLabel),
    );
    await reload();
  }

  async function afterForgiven(debtId: string) {
    payback = null;
    showToast(t(lang, "letGo"), t(lang, "undo"), async () => {
      try {
        await api.setDebtForgiven(debtId, false);
      } catch (caught) {
        showToast(messageFor(caught, lang));
        return;
      }
      await reload();
    });
    await reload();
  }

  async function toggleHistory() {
    historyOpen = !historyOpen;
    if (historyOpen && historyDebts.length === 0) await loadHistory();
  }

  function openPersonSheet(person: PersonItem) {
    personSheet = person;
    renameValue = person.name;
    personError = null;
  }

  async function savePersonName() {
    const person = personSheet;
    if (person === null || busy) return;
    const name = renameValue.trim();
    if (name === "") {
      personError = t(lang, "invalidName");
      return;
    }
    busy = true;
    personError = null;
    try {
      await api.savePerson({ id: person.id, name, contactKey: person.contactKey });
      personSheet = null;
      await reload();
    } catch (caught) {
      personError = messageFor(caught, lang, person.name);
    } finally {
      busy = false;
    }
  }

  async function removePerson() {
    const person = personSheet;
    if (person === null || busy || person.openSatang > 0) return;
    busy = true;
    personError = null;
    try {
      await api.archivePerson(person.id);
      personSheet = null;
      await reload();
    } catch (caught) {
      personError = messageFor(caught, lang, person.name);
    } finally {
      busy = false;
    }
  }

  async function addPerson() {
    if (busy) return;
    const name = addName.trim();
    if (name === "") {
      addError = t(lang, "invalidName");
      return;
    }
    busy = true;
    addError = null;
    try {
      await api.savePerson({ name });
      track("person_added", { from_contacts: false });
      addName = "";
      await reload();
    } catch (caught) {
      addError = messageFor(caught, lang, name);
    } finally {
      busy = false;
    }
  }

  async function addFromContacts() {
    if (busy) return;
    const picked = await pickContact();
    if (picked === null) return;
    busy = true;
    addError = null;
    try {
      await api.savePerson({ name: picked.name, contactKey: picked.lookupKey });
      track("person_added", { from_contacts: true });
      await reload();
    } catch (caught) {
      addError = messageFor(caught, lang, picked.name);
    } finally {
      busy = false;
    }
  }
</script>

<div
  class="min-h-screen bg-[var(--bg-canvas)]"
  style="padding-bottom: calc(max(env(safe-area-inset-bottom), 24px) + 48px);"
  data-debts-screen
  data-theme={theme}
>
  <header
    class="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 pb-2 text-white"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
  >
    <button
      type="button"
      data-debts-back
      onclick={onBack}
      class="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "back")}
    >
      <Icon name="chevron-left" class="size-6" />
    </button>
    <h1 class="min-w-0 flex-1 truncate text-center text-base font-extrabold">
      {t(lang, "debts")}
    </h1>
    <div class="relative shrink-0">
      <button
        type="button"
        data-debts-add
        onclick={() => (menuOpen = !menuOpen)}
        class="flex size-11 items-center justify-center rounded-full active:bg-black/15"
        aria-label={t(lang, "addDebt")}
        aria-expanded={menuOpen}
      >
        <Icon name="plus" class="size-6" />
      </button>
      {#if menuOpen}
        <button
          type="button"
          class="fixed inset-0 z-30"
          aria-label={t(lang, "close")}
          onclick={() => (menuOpen = false)}
        ></button>
        <div
          class="absolute right-0 top-12 z-40 w-48 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xl"
          data-debts-menu
        >
          <button
            type="button"
            data-debts-menu-pick
            onclick={() => {
              menuOpen = false;
              pickOpen = true;
            }}
            class="flex min-h-12 w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-bold active:bg-[var(--bg-elevated)]"
          >
            <Icon name="receipt" class="size-4 text-[var(--brand)]" />
            <span class="truncate">{t(lang, "pickAnExpense")}</span>
          </button>
          <button
            type="button"
            data-debts-menu-new
            onclick={() => {
              menuOpen = false;
              onAddOwedExpense();
            }}
            class="flex min-h-12 w-full items-center gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-left text-sm font-bold active:bg-[var(--bg-elevated)]"
          >
            <Icon name="plus" class="size-4 text-[var(--brand)]" />
            <span class="truncate">{t(lang, "newExpense")}</span>
          </button>
        </div>
      {/if}
    </div>
  </header>

  {#if !loaded}
    <div class="flex items-center justify-center gap-2 px-5 py-16 text-sm text-[var(--text-muted)]">
      <Icon name="loader" class="size-4" />
      <span>{t(lang, "loading")}</span>
    </div>
  {:else if loadError !== null}
    <p class="mx-4 mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-500" role="alert" data-debts-error>
      {loadError}
    </p>
  {:else}
    <!-- The one figure: what is owed to the person. -->
    <div class="px-5 pt-5" data-debts-total>
      <div class="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
        {formatBaht(totalOwed, true)}
      </div>
      <div class="text-xs font-semibold text-[var(--text-muted)]">{t(lang, "owedToYou")}</div>
    </div>

    {#if owedPeople.length > 0}
      <div class="mt-4 px-5">
        <div
          class="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
          role="img"
          aria-label={barLabel}
          data-debts-bar
        >
          {#each owedPeople as row (row.person.id)}
            <span
              class="h-full shrink-0 {row.person.id === owedPeople[owedPeople.length - 1].person.id
                ? ''
                : 'border-r-2 border-[var(--bg-card)]'}"
              style="width: {(row.total / Math.max(1, totalOwed)) * 100}%; background-color: {personColor(
                row.person.id,
              )};"
            ></span>
          {/each}
        </div>
      </div>
    {/if}

    <div class="mx-4 mt-5 flex rounded-full bg-[var(--bg-elevated)] p-1 text-xs font-bold" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={tab === "owed"}
        data-debts-tab="owed"
        onclick={() => (tab = "owed")}
        class="min-h-11 flex-1 rounded-full px-3 transition-colors {tab === 'owed'
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
          : 'text-[var(--text-muted)]'}"
      >
        {t(lang, "debtsTabOwed")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "people"}
        data-debts-tab="people"
        onclick={() => (tab = "people")}
        class="min-h-11 flex-1 rounded-full px-3 transition-colors {tab === 'people'
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
          : 'text-[var(--text-muted)]'}"
      >
        {t(lang, "debtsTabPeople")}
      </button>
    </div>

    {#if tab === "owed"}
      {#if owedPeople.length === 0}
        <div
          class="mx-4 mt-4 flex flex-col items-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-8 text-center shadow-xs"
          data-debts-empty
        >
          <MooMascot size="sm" interactive={false} alt="" />
          <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "noDebts")}</p>
          <div class="flex w-full flex-col gap-2">
            <button
              type="button"
              data-debts-empty-pick
              onclick={() => (pickOpen = true)}
              class="min-h-11 rounded-full bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
            >
              {t(lang, "pickAnExpense")}
            </button>
            <button
              type="button"
              data-debts-empty-new
              onclick={onAddOwedExpense}
              class="min-h-11 rounded-full border border-[var(--border-strong)] px-4 text-sm font-bold text-[var(--text-primary)] active:bg-[var(--bg-elevated)]"
            >
              {t(lang, "newExpense")}
            </button>
          </div>
        </div>
      {:else}
        {#each owedPeople as row (row.person.id)}
          <section
            class="mx-4 mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
            data-person-card={row.person.id}
          >
            <div class="flex items-center gap-2.5 px-4 pt-3">
              <PersonAvatar name={row.person.name} id={row.person.id} />
              <span class="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">
                {row.person.name}
              </span>
              <span class="shrink-0 text-sm font-extrabold text-[var(--text-primary)]">
                {formatBaht(row.total, true)}
              </span>
            </div>
            <div class="flex justify-end px-2">
              <button
                type="button"
                data-person-all-paid={row.person.id}
                onclick={() => openPayback(row.person, row.debts)}
                class="min-h-11 rounded-full px-2.5 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
              >
                {t(lang, "allPaidBack")}
              </button>
            </div>
            <div class="divide-y divide-[var(--border-subtle)]">
              {#each row.debts as debt (debt.id)}
                <div class="flex items-center gap-2 px-3 py-2" data-debt-row={debt.id}>
                  <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                    <Icon name={debt.kind === "lent" ? "hand-coins" : "briefcase"} class="size-4" />
                  </span>
                  <button
                    type="button"
                    onclick={() => onOpenRecord(debt.record.id)}
                    class="min-w-0 flex-1 py-1 text-left"
                    data-debt-record={debt.id}
                  >
                    <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">
                      {recordLabel(debt)}
                    </span>
                    <span class="block text-[11px] text-[var(--text-muted)]">
                      {formatShortDate(debt.record.localDate, lang)}
                    </span>
                  </button>
                  <div class="shrink-0 text-right">
                    <div class="text-sm font-bold text-[var(--text-primary)]">
                      {formatBaht(debt.outstandingSatang, true)}
                    </div>
                    {#if debt.paidSatang > 0}
                      <div class="text-[11px] text-[var(--text-muted)]">
                        {t(lang, "partlyPaid")
                          .replace("{paid}", formatBaht(debt.paidSatang, true))
                          .replace("{amount}", formatBaht(debt.amountSatang, true))}
                      </div>
                    {/if}
                  </div>
                  <button
                    type="button"
                    data-debt-done={debt.id}
                    onclick={() =>
                      openPayback(row.person, [debt])}
                    class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] active:bg-[var(--brand-border)]"
                    aria-label={`${t(lang, "done")}: ${debt.personName} ${formatBaht(
                      debt.outstandingSatang,
                      true,
                    )}`}
                  >
                    <Icon name="check" class="size-5" />
                  </button>
                </div>
              {/each}
            </div>
          </section>
        {/each}
      {/if}

      <div
        class="mx-4 mt-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
        data-debts-history
      >
        <button
          type="button"
          onclick={toggleHistory}
          aria-expanded={historyOpen}
          class="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2 text-left"
        >
          <span class="text-xs font-bold text-[var(--text-primary)]">{t(lang, "historyPaidBack")}</span>
          <Icon
            name={historyOpen ? "chevron-up" : "chevron-down"}
            class="size-4 shrink-0 text-[var(--text-muted)]"
          />
        </button>
        {#if historyOpen}
          <div class="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {#if historyLoading}
              <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "loading")}</p>
            {:else if historyDebts.length === 0}
              <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "empty")}</p>
            {:else}
              {#each historyDebts as debt (debt.id)}
                <div class="flex items-center gap-2 px-4 py-2.5 text-[var(--text-muted)]" data-history-row={debt.id}>
                  {#if debt.status === "forgiven"}
                    <span class="shrink-0 text-[11px] font-extrabold">{t(lang, "letGo")}</span>
                  {:else}
                    <Icon name="circle-check" class="size-4 shrink-0" label={t(lang, "paidBack")} />
                  {/if}
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-xs font-semibold text-[var(--text-secondary)]">
                      {recordLabel(debt)}
                    </div>
                    <div class="truncate text-[11px]">
                      {debt.personName} · {formatShortDate(debt.record.localDate, lang)}
                    </div>
                  </div>
                  <span class="shrink-0 text-xs font-bold">
                    {formatBaht(debt.amountSatang, true)}
                  </span>
                </div>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    {:else}
      <div class="mt-3 space-y-2">
        {#each people as person (person.id)}
          <button
            type="button"
            data-person-row={person.id}
            onclick={() => openPersonSheet(person)}
            class="mx-4 flex min-h-14 w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-left shadow-xs active:opacity-75"
          >
            <PersonAvatar name={person.name} id={person.id} />
            <span class="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">
              {person.name}
            </span>
            <span
              class="shrink-0 text-xs font-bold {person.openSatang > 0
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)]'}"
            >
              {person.openSatang > 0 ? formatBaht(person.openSatang, true) : t(lang, "settled")}
            </span>
            <Icon name="chevron-right" class="size-4 shrink-0 text-[var(--text-muted)]" />
          </button>
        {/each}

        {#if people.length === 0}
          <p class="px-4 py-2 text-xs text-[var(--text-muted)]">{t(lang, "empty")}</p>
        {/if}

        <div class="mx-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xs">
          <div class="flex items-center gap-2">
            <input
              data-person-name
              type="text"
              bind:value={addName}
              placeholder={t(lang, "personName")}
              maxlength="60"
              onkeydown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void addPerson();
                }
              }}
              class="min-h-11 min-w-0 flex-1 rounded-xl bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
            <button
              type="button"
              data-person-add
              onclick={addPerson}
              disabled={busy}
              class="min-h-11 shrink-0 rounded-full bg-[var(--brand)] px-4 text-xs font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)] disabled:opacity-40"
            >
              {t(lang, "addPerson")}
            </button>
          </div>
          {#if canPickContact()}
            <button
              type="button"
              data-person-contacts
              onclick={addFromContacts}
              disabled={busy}
              class="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--brand-border)] px-4 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)] disabled:opacity-40"
            >
              <Icon name="users" class="size-4" />
              {t(lang, "fromContacts")}
            </button>
          {/if}
          {#if addError !== null}
            <p class="mt-2 px-1 text-xs font-semibold text-rose-500" role="alert">{addError}</p>
          {/if}
        </div>
      </div>
    {/if}
  {/if}

  {#if toast !== null}
    <div
      class="fixed inset-x-4 z-[60] flex items-center justify-between gap-3 rounded-2xl bg-[var(--text-primary)] px-4 py-3 text-[var(--bg-canvas)] shadow-xl"
      style="bottom: calc(env(safe-area-inset-bottom) + 24px);"
      role="status"
      data-debts-toast
    >
      <span class="text-sm font-semibold">{toast.text}</span>
      {#if toast.actionLabel && toast.action}
        <button
          type="button"
          class="shrink-0 text-sm font-extrabold text-[var(--inverse-accent)]"
          onclick={() => toast?.action?.()}
        >
          {toast.actionLabel}
        </button>
      {/if}
    </div>
  {/if}
</div>

{#if payback !== null}
  <PaybackSheet
    {lang}
    {accounts}
    person={payback.person}
    debts={payback.debts}
    close={paybackClose}
    onClose={() => (payback = null)}
    onPaid={afterPayment}
    onForgiven={afterForgiven}
  />
{/if}

{#if personSheet !== null}
  <ThumbSheet
    title={personSheet.name}
    labelId="person-sheet-title"
    closeLabel={t(lang, "close")}
    close={personClose}
    onClose={() => (personSheet = null)}
  >
    <div class="space-y-3" data-person-sheet>
      <label class="block">
        <span class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "personName")}</span>
        <input
          data-person-rename
          type="text"
          bind:value={renameValue}
          maxlength="60"
          class="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
        />
      </label>
      {#if personError !== null}
        <p class="px-1 text-xs font-semibold text-rose-500" role="alert">{personError}</p>
      {/if}
      <button
        type="button"
        data-person-save
        onclick={savePersonName}
        disabled={busy}
        class="min-h-11 w-full rounded-full bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)] disabled:opacity-40"
      >
        {busy ? t(lang, "loading") : t(lang, "save")}
      </button>
      <div class="border-t border-[var(--border-subtle)] pt-2">
        <button
          type="button"
          data-person-remove
          onclick={removePerson}
          disabled={busy || personSheet.openSatang > 0}
          class="min-h-11 w-full rounded-full px-4 text-sm font-extrabold text-rose-500 active:bg-rose-500/10 disabled:opacity-40"
        >
          {t(lang, "removePerson")}
        </button>
        {#if personSheet.openSatang > 0}
          <p class="px-1 text-center text-[11px] text-[var(--text-muted)]">
            {t(lang, "settleFirst").replace("{name}", personSheet.name)}
          </p>
        {/if}
      </div>
    </div>
  </ThumbSheet>
{/if}

{#if pickOpen}
  <ThumbSheet
    title={t(lang, "pickAnExpense")}
    labelId="debts-pick-title"
    closeLabel={t(lang, "close")}
    close={pickClose}
    onClose={() => (pickOpen = false)}
  >
    <div class="space-y-1.5 pb-2" data-debts-pick>
      {#if pickable.length === 0}
        <p class="px-1 py-3 text-xs text-[var(--text-muted)]">{t(lang, "empty")}</p>
      {:else}
        {#each pickable as record (record.id)}
          {@const category = categoryOf(record)}
          <button
            type="button"
            data-debts-pick-record={record.id}
            onclick={() => {
              pickOpen = false;
              onEditOwedRecord(record);
            }}
            class="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-[var(--bg-elevated)]"
          >
            <CategoryIcon
              icon={category?.icon ?? "leaf"}
              color={category?.color ?? "#71717a"}
              size="sm"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-semibold text-[var(--text-primary)]">
                {recordTitle(record)}
              </span>
              <span class="block text-[11px] text-[var(--text-muted)]">
                {formatShortDate(record.localDate, lang)}
              </span>
            </span>
            <span class="shrink-0 text-sm font-bold text-[var(--text-primary)]">
              {formatBaht(record.amountSatang, true)}
            </span>
          </button>
        {/each}
      {/if}
    </div>
  </ThumbSheet>
{/if}
