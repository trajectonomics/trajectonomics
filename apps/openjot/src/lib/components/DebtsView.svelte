<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import IouNote from "./IouNote.svelte";
  import MooMascot from "./MooMascot.svelte";
  import PeekRobot from "./PeekRobot.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import PersonEditSheet from "./PersonEditSheet.svelte";
  import PersonPage from "./PersonPage.svelte";
  import PhotoViewer from "./PhotoViewer.svelte";
  import PaybackSheet from "./PaybackSheet.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { track } from "$lib/analytics";
  import { canPickContact, pickContact } from "$lib/contacts";
  import { messageFor } from "$lib/debtErrors";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import { personColor } from "$lib/personColor";
  import { photoSrc } from "$lib/photos";
  import type { AppTheme } from "$lib/theme";
  import type {
    Account,
    Category,
    DebtDirection,
    DebtItem,
    PersonItem,
    RecordItem,
  } from "$lib/types";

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
    onEditOweRecord,
    onAddOweIncome,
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
    /** Opens an existing record with the "I need to pay this back" section switched on. */
    onEditOweRecord: (record: RecordItem) => void;
    /** Opens a new income record with the "I need to pay this back" section switched on. */
    onAddOweIncome: () => void;
    onChanged: () => void;
  } = $props();

  type DebtsTab = "owed" | "youOwe" | "people";
  const TAB_STORAGE_KEY = "openjot_debts_tab";

  /** The tab the person last chose, or Owed to you. Storage can be blocked. */
  function readSavedTab(): DebtsTab {
    try {
      const saved = localStorage.getItem(TAB_STORAGE_KEY);
      if (saved === "owed" || saved === "youOwe" || saved === "people") return saved;
    } catch {
      // A private window can refuse storage; the default tab still works.
    }
    return "owed";
  }

  function saveTab(next: DebtsTab) {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, next);
    } catch {
      // The tab still changes for this visit.
    }
  }

  let openDebts = $state<DebtItem[]>([]);
  let people = $state<PersonItem[]>([]);
  let loaded = $state(false);
  let loadError = $state<string | null>(null);
  let tab = $state<DebtsTab>(readSavedTab());
  let menuOpen = $state(false);
  let historyOpen = $state(false);
  let historyDebts = $state<DebtItem[]>([]);
  let historyLoading = $state(false);
  let pickOpen = $state(false);
  let pickKind = $state<"spending" | "income">("spending");
  let payback = $state<{
    person: { id: string; name: string; photoPath: string | null };
    debts: DebtItem[];
    direction: DebtDirection;
  } | null>(null);
  let personPageId = $state<string | null>(null);
  let personEditId = $state<string | null>(null);
  let viewer = $state<{ src: string; alt: string } | null>(null);
  let addName = $state("");
  let addError = $state<string | null>(null);
  let busy = $state(false);
  let toast = $state<{ text: string; actionLabel?: string; action?: () => void } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let seenToken = 0;
  /** Bumped on every reload, so a person page's history follows a payment. */
  let loadSeq = $state(0);

  const paybackClose = { current: null as (() => void) | null };
  const personEditClose = { current: null as (() => void) | null };
  const pickClose = { current: null as (() => void) | null };

  /** One row per person with open debts in one direction, in `listPeople` order. */
  function rowsFor(direction: DebtDirection) {
    const list = openDebts.filter((debt) => debt.direction === direction);
    return people
      .map((person) => {
        const debts = list.filter((debt) => debt.personId === person.id);
        return {
          person,
          debts,
          total: debts.reduce((sum, debt) => sum + debt.outstandingSatang, 0),
        };
      })
      .filter((row) => row.debts.length > 0);
  }

  const owedPeople = $derived(rowsFor("owedToYou"));
  const youOwePeople = $derived(rowsFor("youOwe"));
  const totalOwed = $derived(owedPeople.reduce((sum, row) => sum + row.total, 0));
  const totalYouOwe = $derived(youOwePeople.reduce((sum, row) => sum + row.total, 0));
  const activeRows = $derived(tab === "youOwe" ? youOwePeople : owedPeople);
  const activeTotal = $derived(tab === "youOwe" ? totalYouOwe : totalOwed);

  const barLabel = $derived(
    `${t(lang, tab === "youOwe" ? "debtsTabYouOwe" : "debtsTabOwed")}: ${activeRows
      .map((row) => `${row.person.name} ${formatBaht(row.total, true)}`)
      .join(", ")}`,
  );

  /** Records a pick list offers: kind not fully covered by its own debts yet, newest first. */
  const pickable = $derived(
    periodRecords
      .filter((record) => record.kind === pickKind)
      // A record that pays a debt back cannot also carry debts (ADR 0015).
      .filter((record) => record.payback == null)
      // A salary or a split carries no debts (ADR 0022), and its sheet has no debts section.
      .filter((record) => (record.legs?.length ?? 0) === 0)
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

  function openPick(kind: "spending" | "income") {
    pickKind = kind;
    pickOpen = true;
  }

  function recordLabel(debt: DebtItem): string {
    const record = debt.record;
    if (record.payeeRaw) return record.payeeRaw;
    if (record.note) return record.note;
    const category = categories.find((candidate) => candidate.id === record.categoryId) ?? null;
    if (category) return lang === "th" ? category.nameTh : category.nameEn;
    return t(lang, debt.kind === "borrowed" ? "income" : "spending");
  }

  function categoryOf(record: RecordItem): Category | null {
    return categories.find((candidate) => candidate.id === record.categoryId) ?? null;
  }

  function recordTitle(record: RecordItem): string {
    if (record.payeeRaw) return record.payeeRaw;
    if (record.note) return record.note;
    const category = categoryOf(record);
    if (category) return lang === "th" ? category.nameTh : category.nameEn;
    return t(lang, record.kind === "income" ? "income" : "spending");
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
    loadSeq += 1;
    if (fireChanged) onChanged();
  }

  onMount(() => {
    tab = readSavedTab();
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
      // A person's edit sheet sits over their page, and a photo over either.
      if (personEditId !== null) {
        personEditId = null;
        return true;
      }
      if (viewer !== null) {
        viewer = null;
        return true;
      }
      if (personPageId !== null) {
        personPageId = null;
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

  function selectTab(next: DebtsTab) {
    tab = next;
    saveTab(next);
  }

  function openPayback(person: PersonItem, debts: DebtItem[], direction: DebtDirection) {
    if (debts.length === 0) return;
    payback = {
      person: { id: person.id, name: person.name, photoPath: person.photoPath },
      debts,
      direction,
    };
  }

  async function afterPayment(result: { amountSatang: number; walletLabel: string }) {
    const direction = payback?.direction ?? "owedToYou";
    payback = null;
    showToast(
      t(lang, direction === "youOwe" ? "moneyBackOut" : "moneyBackIn")
        .replace("{amount}", formatBaht(result.amountSatang, true))
        .replace("{wallet}", result.walletLabel),
    );
    await reload();
  }

  async function afterForgiven(debtId: string) {
    const direction = payback?.direction ?? "owedToYou";
    const name = payback?.person.name ?? "";
    payback = null;
    showToast(
      direction === "youOwe"
        ? t(lang, "nameLetItGo").replace("{name}", name)
        : t(lang, "letGo"),
      t(lang, "undo"),
      async () => {
        try {
          await api.setDebtForgiven(debtId, false);
        } catch (caught) {
          showToast(messageFor(caught, lang));
          return;
        }
        await reload();
      },
    );
    await reload();
  }

  async function toggleHistory() {
    historyOpen = !historyOpen;
    if (historyOpen && historyDebts.length === 0) await loadHistory();
  }

  function openPersonPage(person: PersonItem) {
    personPageId = person.id;
    menuOpen = false;
    historyOpen = false;
  }

  function openPersonEdit(person: PersonItem) {
    personEditId = person.id;
  }

  function debtPhotoAlt(debt: DebtItem): string {
    return t(lang, "photoAlt")
      .replace("{name}", debt.personName)
      .replace("{debt}", recordLabel(debt));
  }

  function openDebtPhoto(debt: DebtItem, src: string) {
    viewer = { src, alt: debtPhotoAlt(debt) };
  }

  const personPage = $derived(
    personPageId === null ? null : (people.find((person) => person.id === personPageId) ?? null),
  );
  const personEdit = $derived(
    personEditId === null ? null : (people.find((person) => person.id === personEditId) ?? null),
  );
  const personPageDebts = $derived(
    personPage === null ? [] : openDebts.filter((debt) => debt.personId === personPage.id),
  );
  const personOpenSatang = $derived(
    personPageDebts
      .filter((debt) => debt.direction === "owedToYou")
      .reduce((sum, debt) => sum + debt.outstandingSatang, 0),
  );
  const personYouOweSatang = $derived(
    personPageDebts
      .filter((debt) => debt.direction === "youOwe")
      .reduce((sum, debt) => sum + debt.outstandingSatang, 0),
  );

  async function afterPersonSaved() {
    await reload();
  }

  async function afterPersonRemoved() {
    personEditId = null;
    personPageId = null;
    await reload();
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
      await api.savePerson({
        name: picked.name,
        contactKey: picked.lookupKey,
        phone: picked.phone,
        photoPath: picked.photoPath,
      });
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
  {#if personPage !== null}
    {#key personPage.id}
      <PersonPage
        {lang}
        person={personPage}
        debts={personPageDebts}
        {categories}
        refreshToken={loadSeq}
        onBack={() => (personPageId = null)}
        onEdit={() => openPersonEdit(personPage)}
        onOpenRecord={onOpenRecord}
        onPayback={openPayback}
        onOpenPhoto={(src, alt) => (viewer = { src, alt })}
        onToast={(text) => showToast(text)}
      />
    {/key}
  {:else}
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
              openPick(tab === "youOwe" ? "income" : "spending");
            }}
            class="flex min-h-12 w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-bold active:bg-[var(--bg-elevated)]"
          >
            <Icon name="receipt" class="size-4 text-[var(--brand)]" />
            <span class="truncate">{t(lang, tab === "youOwe" ? "pickAnIncome" : "pickAnExpense")}</span>
          </button>
          <button
            type="button"
            data-debts-menu-new
            onclick={() => {
              menuOpen = false;
              if (tab === "youOwe") onAddOweIncome();
              else onAddOwedExpense();
            }}
            class="flex min-h-12 w-full items-center gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-left text-sm font-bold active:bg-[var(--bg-elevated)]"
          >
            <Icon name="plus" class="size-4 text-[var(--brand)]" />
            <span class="truncate">{t(lang, tab === "youOwe" ? "newIncome" : "newExpense")}</span>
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
    <!-- The hero: both directions at a glance, with the robot peeking over the bottom
         edge and holding an IOU note up. The figures stay clear of its raised side. -->
    <div
      class="relative overflow-hidden px-5 pb-4 pt-4 text-white shadow-lg"
      style="min-height: 150px; background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; border-radius: 0 0 28px 28px;"
      data-debts-hero
      data-debts-total
    >
      <div class="relative z-10 w-fit max-w-[62%] space-y-2">
        <div>
          <div class="text-[11px] font-semibold text-white/85">{t(lang, "debtsTabOwed")}</div>
          <div class="text-3xl font-extrabold leading-none tracking-tight" data-debts-hero-owed>
            {formatBaht(totalOwed, true)}
          </div>
        </div>
        <div>
          <div class="text-[11px] font-semibold text-white/85">{t(lang, "debtsTabYouOwe")}</div>
          <div class="text-lg font-bold leading-tight" data-debts-hero-owe>
            {formatBaht(totalYouOwe, true)}
          </div>
        </div>
      </div>

      <PeekRobot variant="home" side="right" pose="idle" />
      <div
        class="pointer-events-none absolute z-20"
        style="right: 92px; bottom: 12px; transform: rotate(-10deg);"
        data-debts-iou
      >
        <IouNote />
      </div>
    </div>

    {#if tab !== "people" && activeRows.length > 0}
      <div class="mt-4 px-5">
        <div
          class="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
          role="img"
          aria-label={barLabel}
          data-debts-bar
        >
          {#each activeRows as row (row.person.id)}
            <span
              class="h-full shrink-0 {row.person.id === activeRows[activeRows.length - 1].person.id
                ? ''
                : 'border-r-2 border-[var(--bg-card)]'}"
              style="width: {(row.total / Math.max(1, activeTotal)) * 100}%; background-color: {personColor(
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
        onclick={() => selectTab("owed")}
        class="min-h-11 flex-1 rounded-full px-2 transition-colors {tab === 'owed'
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
          : 'text-[var(--text-muted)]'}"
      >
        {t(lang, "debtsTabOwed")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "youOwe"}
        data-debts-tab="youOwe"
        onclick={() => selectTab("youOwe")}
        class="min-h-11 flex-1 rounded-full px-2 transition-colors {tab === 'youOwe'
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
          : 'text-[var(--text-muted)]'}"
      >
        {t(lang, "debtsTabYouOwe")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "people"}
        data-debts-tab="people"
        onclick={() => selectTab("people")}
        class="min-h-11 flex-1 rounded-full px-2 transition-colors {tab === 'people'
          ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
          : 'text-[var(--text-muted)]'}"
      >
        {t(lang, "debtsTabPeople")}
      </button>
    </div>

    {#if tab !== "people"}
      {@const direction: DebtDirection = tab === "youOwe" ? "youOwe" : "owedToYou"}
      {@const rows = tab === "youOwe" ? youOwePeople : owedPeople}
      {#if rows.length === 0}
        {#if tab === "youOwe"}
          <div
            class="mx-4 mt-4 flex flex-col items-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-8 text-center shadow-xs"
            data-debts-empty-you-owe
          >
            <MooMascot size="sm" interactive={false} alt="" />
            <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "noYouOweDebts")}</p>
            <div class="flex w-full flex-col gap-2">
              <button
                type="button"
                data-debts-empty-you-owe-pick
                onclick={() => openPick("income")}
                class="min-h-11 rounded-full bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
              >
                {t(lang, "pickAnIncome")}
              </button>
              <button
                type="button"
                data-debts-empty-you-owe-new
                onclick={onAddOweIncome}
                class="min-h-11 rounded-full border border-[var(--border-strong)] px-4 text-sm font-bold text-[var(--text-primary)] active:bg-[var(--bg-elevated)]"
              >
                {t(lang, "newIncome")}
              </button>
            </div>
          </div>
        {:else}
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
                onclick={() => openPick("spending")}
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
        {/if}
      {:else}
        {#each rows as row (row.person.id)}
          <section
            class="mx-4 mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
            data-person-card={row.person.id}
          >
            <div class="flex items-center gap-2.5 px-4 pt-3">
              <button
                type="button"
                data-person-open={row.person.id}
                onclick={() => openPersonPage(row.person)}
                class="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-75"
              >
                <PersonAvatar
                  name={row.person.name}
                  id={row.person.id}
                  photoPath={row.person.photoPath}
                />
                <span class="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">
                  {row.person.name}
                </span>
              </button>
              <span class="shrink-0 text-sm font-extrabold text-[var(--text-primary)]">
                {formatBaht(row.total, true)}
              </span>
            </div>
            <div class="flex justify-end px-2">
              <button
                type="button"
                data-person-all-paid={row.person.id}
                onclick={() => openPayback(row.person, row.debts, direction)}
                class="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--brand-border)] bg-[var(--bg-card)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
              >
                <Icon name="circle-check" class="size-4" />
                {t(lang, "markAllPaid")}
              </button>
            </div>
            <div class="divide-y divide-[var(--border-subtle)]">
              {#each row.debts as debt (debt.id)}
                {@const photo = photoSrc(debt.photoPath)}
                <div class="flex items-center gap-2 px-3 py-2" data-debt-row={debt.id}>
                  {#if photo !== null}
                    <button
                      type="button"
                      data-debt-photo={debt.id}
                      aria-label={debtPhotoAlt(debt)}
                      onclick={() => openDebtPhoto(debt, photo)}
                      class="flex size-11 shrink-0 items-center justify-center rounded-full"
                    >
                      <img src={photo} alt="" class="size-8 rounded-full object-cover" />
                    </button>
                  {:else}
                    <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                      <Icon
                        name={debt.kind === "lent"
                          ? "hand-coins"
                          : debt.kind === "borrowed"
                            ? "arrow-down"
                            : "briefcase"}
                        class="size-4"
                      />
                    </span>
                  {/if}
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
                      openPayback(row.person, [debt], direction)}
                    class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] active:bg-[var(--brand-border)]"
                    aria-label={`${t(lang, direction === "youOwe" ? "paidBack" : "done")}: ${
                      debt.personName
                    } ${formatBaht(debt.outstandingSatang, true)}`}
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
            {:else if historyDebts.filter((debt) => debt.direction === direction).length === 0}
              <p class="px-4 py-3 text-xs text-[var(--text-muted)]">{t(lang, "empty")}</p>
            {:else}
              {#each historyDebts.filter((debt) => debt.direction === direction) as debt (debt.id)}
                <div class="flex items-center gap-2 px-4 py-2.5 text-[var(--text-muted)]" data-history-row={debt.id}>
                  {#if debt.status === "forgiven"}
                    <span class="shrink-0 text-[11px] font-extrabold">
                      {debt.direction === "youOwe" && debt.personName
                        ? t(lang, "nameLetItGo").replace("{name}", debt.personName)
                        : t(lang, "letGo")}
                    </span>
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
            onclick={() => openPersonPage(person)}
            class="mx-4 flex min-h-14 w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-left shadow-xs active:opacity-75"
          >
            <PersonAvatar name={person.name} id={person.id} photoPath={person.photoPath} />
            <span class="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">
              {person.name}
            </span>
            <span class="flex shrink-0 flex-col items-end text-xs font-bold">
              {#if person.openSatang > 0}
                <span class="text-emerald-600">
                  {t(lang, "owesYouShort").replace("{amount}", formatBaht(person.openSatang, true))}
                </span>
              {/if}
              {#if person.youOweSatang > 0}
                <span class="text-[var(--brand-text)]">
                  {t(lang, "youOweShort").replace(
                    "{amount}",
                    formatBaht(person.youOweSatang, true),
                  )}
                </span>
              {/if}
              {#if person.openSatang === 0 && person.youOweSatang === 0}
                <span class="text-[var(--text-muted)]">{t(lang, "settled")}</span>
              {/if}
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
    direction={payback.direction}
    close={paybackClose}
    onClose={() => (payback = null)}
    onPaid={afterPayment}
    onForgiven={afterForgiven}
  />
{/if}

{#if personEdit !== null}
  <PersonEditSheet
    {lang}
    person={personEdit}
    openSatang={personOpenSatang}
    youOweSatang={personYouOweSatang}
    close={personEditClose}
    onClose={() => (personEditId = null)}
    onSaved={afterPersonSaved}
    onRemoved={afterPersonRemoved}
  />
{/if}

{#if viewer !== null}
  <PhotoViewer src={viewer.src} alt={viewer.alt} {lang} onClose={() => (viewer = null)} />
{/if}

{#if pickOpen}
  <ThumbSheet
    title={t(lang, pickKind === "income" ? "pickAnIncome" : "pickAnExpense")}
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
              if (pickKind === "income") onEditOweRecord(record);
              else onEditOwedRecord(record);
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
