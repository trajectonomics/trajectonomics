<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import Numpad from "./Numpad.svelte";
  import WalletPicker from "./WalletPicker.svelte";
  import { api } from "$lib/api";
  import { amountSatang, appendAmountKey, applyReconcileKey } from "$lib/amountInput";
  import { registerBackClaim } from "$lib/backClaims";
  import { messageFor } from "$lib/debtErrors";
  import { evalCalcExpression, formatBaht, formatShortDate, todayYmd } from "$lib/format";
  import { t } from "$lib/i18n";
  import { nowLocalTime } from "$lib/period";
  import {
    DEDUCTION_COLOR,
    MAX_OTHER_DEDUCTIONS,
    NET_COLOR,
    emptySalaryForm,
    formFromRecord,
    legsFromForm,
    netSatang,
    paySegments,
    salaryError,
    type SalaryForm,
  } from "$lib/salary";
  import type { DeductionKind, Account, RecordInput, RecordItem, SalaryPreset, WalletsPayload } from "$lib/types";

  let {
    lang,
    accounts,
    initial,
    preset,
    onSave,
    onDelete,
    onClose,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    /** The salary being edited, or null for a new one. */
    initial: RecordItem | null;
    preset: SalaryPreset | null;
    onSave: (input: RecordInput) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    onClose: () => void;
  } = $props();

  const start = untrack(() => initial);
  const startPreset = untrack(() => preset);
  const fresh = start === null;

  // A row is the gross pay, one of the three fixed deductions, or an other deduction by index.
  type RowKey = "gross" | "tax" | "social" | "provident" | number;

  function bahtText(satang: number): string {
    const baht = satang / 100;
    return Number.isInteger(baht) ? String(baht) : baht.toFixed(2);
  }

  let form = $state<SalaryForm>(
    start !== null
      ? formFromRecord(start)
      : { ...emptySalaryForm(), grossSatang: startPreset?.grossSatang ?? 0 },
  );
  let localDate = $state<string>(start?.localDate ?? startPreset?.localDate ?? todayYmd());
  let localTime = $state<string>(start ? (start.localTime ?? "") : nowLocalTime());
  function startAccount(): string | null {
    if (start !== null) return start.accountId;
    if (startPreset?.accountId !== undefined) return startPreset.accountId;
    return "cash";
  }
  let accountId = $state<string | null>(startAccount());
  let pocketId = $state<string | null>(start ? start.pocketId : (startPreset?.pocketId ?? null));
  let note = $state<string>(start?.note ?? "");
  let wallets = $state<WalletsPayload | null>(null);
  let saving = $state<boolean>(false);
  let formError = $state<string | null>(null);
  // The leave prompt (#1285), as on the record sheet: closing with unsaved changes asks first.
  let leaveAsk = $state<boolean>(false);
  const snapshot = () => JSON.stringify([form, localDate, localTime, accountId, pocketId, note]);
  // An amount carried over from the Income tab was typed by the person, so it counts as unsaved.
  const carried = start === null && (startPreset?.grossSatang ?? 0) > 0;
  let startKey = $state<string>(carried ? "" : snapshot());
  const dirty = $derived(snapshot() !== startKey);

  function requestClose() {
    if (!dirty) {
      onClose();
      return;
    }
    // The pad's Back claim would otherwise sit above the dialog's.
    showNumpad = false;
    leaveAsk = true;
  }

  // A new salary opens on the gross pay with the numpad up and its value selected, so the first
  // digit replaces it. An edit opens closed, as the record sheet does.
  let active = $state<RowKey | null>(fresh ? "gross" : null);
  let showNumpad = $state<boolean>(fresh);
  let replacing = $state<boolean>(fresh);
  let expr = $state<string>(fresh ? bahtText(startPreset?.grossSatang ?? 0) : "0");

  function valueOf(row: RowKey): number {
    if (row === "gross") return form.grossSatang;
    if (row === "tax") return form.tax;
    if (row === "social") return form.social;
    if (row === "provident") return form.provident;
    return form.others[row]?.satang ?? 0;
  }

  function writeRow(row: RowKey, satang: number) {
    if (row === "gross") form.grossSatang = satang;
    else if (row === "tax") form.tax = satang;
    else if (row === "social") form.social = satang;
    else if (row === "provident") form.provident = satang;
    else if (form.others[row] !== undefined) form.others[row].satang = satang;
  }

  function commit() {
    if (active === null) return;
    const satang = amountSatang(evalCalcExpression(expr) ?? 0);
    if (satang !== null) writeRow(active, Math.max(0, satang));
  }

  function activate(row: RowKey) {
    active = row;
    expr = bahtText(valueOf(row));
    replacing = true;
    showNumpad = true;
  }

  // The open numpad leaves a short form above it: keep the row being typed into in view, on
  // the first open as well as on every row tap. A frame later, once the numpad has its height.
  $effect(() => {
    if (!showNumpad || active === null) return;
    const frame = requestAnimationFrame(() =>
      document.querySelector('[data-salary-row][aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  });

  function toggleRow(row: RowKey) {
    if (showNumpad && active === row) showNumpad = false;
    else activate(row);
  }

  function tapKey(key: string) {
    if (replacing && key !== "=") {
      const next = applyReconcileKey(expr, key, true);
      expr = next.expr;
      replacing = next.replacing;
      commit();
      return;
    }
    replacing = false;
    if (key === "AC") {
      expr = "0";
    } else if (key === "BS") {
      expr = expr.length <= 1 ? "0" : expr.slice(0, -1);
    } else if (key === "=") {
      const val = evalCalcExpression(expr);
      if (val !== null && amountSatang(val) !== null) expr = String(val);
    } else {
      expr = appendAmountKey(expr, key);
    }
    commit();
  }

  function addOther() {
    form.others = [...form.others, { label: "", satang: 0 }];
    activate(form.others.length - 1);
  }

  function removeOther(index: number) {
    form.others = form.others.filter((_, i) => i !== index);
    if (active === index) {
      active = null;
      showNumpad = false;
    } else if (typeof active === "number" && active > index) {
      active = active - 1;
    }
  }

  onMount(() => {
    let cancelled = false;
    api
      .getWallets()
      .then((payload) => {
        if (!cancelled) wallets = payload;
      })
      .catch(() => {
        // The picker still lists the accounts it was given.
      });
    if (start === null) {
      // A payslip is usually last month's: the newest salary fills the deductions and the wallet.
      // The gross pay is the amount typed on the Income tab when there is one.
      api
        .getLastSalary()
        .then((last) => {
          if (cancelled || last === null) return;
          const prefilled = formFromRecord(last);
          form = { ...prefilled, grossSatang: startPreset?.grossSatang ?? prefilled.grossSatang };
          accountId = last.accountId;
          pocketId = last.pocketId;
          if (!carried) startKey = snapshot();
          if (active === "gross") activate("gross");
        })
        .catch(() => {
          // A failed read leaves the empty form, which still saves.
        });
    }
    return () => {
      cancelled = true;
    };
  });

  // Android's Back asks what the header's X asks; the pad's own claim hides the pad first.
  $effect(() => {
    if (showNumpad) return;
    const asking = leaveAsk;
    return registerBackClaim(() => {
      if (asking) leaveAsk = false;
      else requestClose();
    });
  });

  const net = $derived(Math.max(0, netSatang(form)));
  const segments = $derived(paySegments(form));
  const reason = $derived(salaryError(form));
  const exprSatang = $derived(Math.max(0, amountSatang(evalCalcExpression(expr) ?? 0) ?? 0));

  const deductionList = $derived.by((): [string, number][] => {
    const all: [string, number][] = [
      [t(lang, "taxWithheld"), form.tax],
      [t(lang, "socialSecurity"), form.social],
      [t(lang, "providentFund"), form.provident],
      ...form.others.map((other): [string, number] => [
        other.label.trim() || t(lang, "otherDeduction"),
        other.satang,
      ]),
    ];
    return all.filter(([, satang]) => satang > 0);
  });

  const barLabel = $derived.by(() => {
    const sentence = t(lang, "salaryBarLabel")
      .replace("{net}", formatBaht(net, true))
      .replace("{gross}", formatBaht(form.grossSatang, true));
    if (deductionList.length === 0) return sentence;
    const listed = deductionList.map(([label, satang]) => `${label} ${formatBaht(satang, true)}`).join(", ");
    return `${sentence} ${t(lang, "salaryDeductionsLabel").replace("{deductions}", listed)}`;
  });

  function colourOf(kind: "net" | DeductionKind): string {
    return kind === "net" ? NET_COLOR : DEDUCTION_COLOR[kind];
  }

  async function save() {
    if (saving || reason !== null) return;
    saving = true;
    formError = null;
    try {
      await onSave({
        id: initial?.id,
        kind: "income",
        amountSatang: netSatang(form),
        localDate,
        localTime: localTime.trim() || null,
        accountId,
        categoryId: "cat_salary",
        payeeRaw: initial?.payeeRaw ?? null,
        note: note.trim() || null,
        tagIds: initial?.tagIds ?? [],
        pocketId,
        countsAsIncome: true,
        legs: legsFromForm(form),
      });
    } catch (caught) {
      formError = messageFor(caught, lang);
    } finally {
      saving = false;
    }
  }
</script>

{#snippet amountRow(row: RowKey, label: string, swatch: string | null, sign: string, hook: string)}
  <button
    type="button"
    onclick={() => toggleRow(row)}
    class="flex w-full items-center gap-3 px-4 py-3.5 text-left"
    aria-pressed={showNumpad && active === row}
    data-salary-row={hook}
  >
    {#if swatch !== null}
      <span class="size-2.5 shrink-0 rounded-full" style="background: {swatch};" aria-hidden="true"></span>
    {/if}
    <span class="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">{label}</span>
    <span
      data-amount-selected={showNumpad && active === row && replacing ? "" : undefined}
      class="rounded-lg font-bold tabular-nums text-[var(--text-primary)] {showNumpad && active === row && replacing
        ? 'bg-[var(--brand-border)] px-1'
        : ''}"
    >
      {sign}{formatBaht(valueOf(row))}
    </span>
    <span class="text-sm text-[var(--text-muted)]">฿</span>
  </button>
{/snippet}

<div
  class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain"
  data-salary-sheet
>
  <header
    class="text-white px-3 pb-3 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <button
      type="button"
      onclick={requestClose}
      class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "close")}
    >
      <Icon name="x" class="size-6" />
    </button>
    <h2 class="min-w-0 flex-1 truncate text-center text-base font-bold">{t(lang, "salary")}</h2>
    {#if initial && onDelete}
      <button
        type="button"
        onclick={() => onDelete(initial.id)}
        class="size-10 flex items-center justify-center rounded-full bg-black/15 text-white active:bg-red-600"
        aria-label={t(lang, "delete")}
        data-salary-delete
      >
        <Icon name="trash" class="size-5" />
      </button>
    {:else}
      <div class="size-10"></div>
    {/if}
  </header>

  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
    <div class="flex items-center gap-4">
      <label class="relative flex min-h-11 min-w-0 flex-1 items-center gap-2 text-[var(--brand-text)] text-sm font-semibold">
        <Icon name="calendar" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="truncate text-[var(--text-primary)] font-semibold">{formatShortDate(localDate, lang)}</span>
        <input
          type="date"
          bind:value={localDate}
          aria-label={t(lang, "date")}
          class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <label class="relative flex min-h-11 min-w-0 flex-1 items-center gap-2 text-[var(--brand-text)] text-sm font-semibold">
        <Icon name="clock" class="size-4 shrink-0 text-[var(--brand)]" />
        <span class="truncate text-[var(--text-primary)] font-semibold">{localTime || "--:--"}</span>
        <input
          type="time"
          bind:value={localTime}
          aria-label={t(lang, "time")}
          class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>

    <!-- The focal point: the net pay, over one bar that is the whole gross pay, drawn from zero. -->
    <section class="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs" data-salary-focus>
      <p class="text-xs uppercase tracking-wider text-[var(--text-muted)]">{t(lang, "netPay")}</p>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-3xl font-bold text-emerald-500">↓</span>
        <span class="text-4xl font-extrabold tracking-tight text-emerald-500" data-salary-net>{formatBaht(net)}</span>
        <span class="text-xl text-[var(--text-muted)]">฿</span>
      </div>
      <div
        class="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
        role="img"
        aria-label={barLabel}
        data-salary-bar
      >
        {#each segments as segment, index (index)}
          <span
            class="h-full shrink-0"
            style="width: {segment.fraction * 100}%; background: {colourOf(segment.kind)};"
            data-salary-segment={segment.kind}
          ></span>
        {/each}
      </div>
      <p class="mt-1.5 text-[11px] text-[var(--text-muted)]" data-salary-of-gross>
        {t(lang, "ofGrossPay").replace("{gross}", formatBaht(form.grossSatang))}
      </p>
    </section>

    <section class="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs divide-y divide-[var(--border-subtle)]">
      {@render amountRow("gross", t(lang, "grossPay"), null, "", "gross")}
      {@render amountRow("tax", t(lang, "taxWithheld"), DEDUCTION_COLOR["tax-withheld"], "−", "tax")}
      {@render amountRow("social", t(lang, "socialSecurity"), DEDUCTION_COLOR["social-security"], "−", "social")}
      {@render amountRow("provident", t(lang, "providentFund"), DEDUCTION_COLOR["provident-fund"], "−", "provident")}
      {#each form.others as other, index (index)}
        <div class="flex items-center gap-2 px-4 py-2" data-salary-other={index}>
          <span class="size-2.5 shrink-0 rounded-full" style="background: {DEDUCTION_COLOR['other-deduction']};" aria-hidden="true"></span>
          <input
            type="text"
            bind:value={form.others[index].label}
            maxlength="60"
            placeholder={t(lang, "otherDeduction")}
            aria-label={t(lang, "otherDeduction")}
            onfocus={() => (showNumpad = false)}
            data-salary-other-label={index}
            class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[var(--text-primary)] outline-none"
          />
          <button
            type="button"
            onclick={() => toggleRow(index)}
            aria-pressed={showNumpad && active === index}
            aria-label={`${other.label.trim() || t(lang, "otherDeduction")} −${formatBaht(other.satang)}`}
            data-salary-row={`other-${index}`}
            class="shrink-0 rounded-lg px-1 font-bold tabular-nums text-[var(--text-primary)] {showNumpad && active === index && replacing ? 'bg-[var(--brand-border)]' : ''}"
            data-amount-selected={showNumpad && active === index && replacing ? "" : undefined}
          >
            −{formatBaht(other.satang)}
          </button>
          <button
            type="button"
            onclick={() => removeOther(index)}
            aria-label={t(lang, "removeDeduction")}
            data-salary-other-remove={index}
            class="size-9 shrink-0 flex items-center justify-center rounded-full text-[var(--text-muted)] active:bg-black/10"
          >
            <Icon name="x" class="size-4" />
          </button>
        </div>
      {/each}
      <!-- A salary keeps at most 20 legs (ADR 0022 decision 4): tax, social security, provident fund and 17 others. -->
      {#if form.others.length < MAX_OTHER_DEDUCTIONS}
        <button
          type="button"
          onclick={addOther}
          data-salary-add
          class="flex w-full items-center gap-2 px-4 py-3.5 font-semibold text-[var(--brand-text)]"
        >
          <Icon name="plus" class="size-4" />
          {t(lang, "addDeduction")}
        </button>
      {/if}
    </section>

    <WalletPicker
      {lang}
      {accounts}
      {wallets}
      {accountId}
      {pocketId}
      includeNone
      noneLabel={t(lang, "other")}
      onOpen={() => (showNumpad = false)}
      onChange={(nextAccountId, nextPocketId) => {
        accountId = nextAccountId;
        pocketId = nextPocketId;
      }}
    />

    <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3.5 shadow-xs">
      <input
        type="text"
        bind:value={note}
        placeholder={t(lang, "note")}
        aria-label={t(lang, "note")}
        onfocus={() => (showNumpad = false)}
        data-salary-note
        class="w-full bg-transparent text-sm font-semibold text-[var(--text-primary)] outline-none"
      />
    </div>
  </div>

  <div
    class="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0 {showNumpad ? 'px-4 pt-2 pb-2' : 'p-4'}"
    style={showNumpad ? undefined : "padding-bottom: max(env(safe-area-inset-bottom), 24px);"}
  >
    {#if formError !== null}
      <p data-salary-error class="mb-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500" role="alert">
        {formError}
      </p>
    {/if}
    <button
      type="button"
      data-salary-save
      onclick={save}
      disabled={reason !== null || saving}
      class="w-full py-3.5 rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-base shadow-lg disabled:opacity-40 active:bg-[var(--brand-deep)]"
    >
      {saving ? t(lang, "loading") : t(lang, "save")}
    </button>
    {#if reason !== null}
      <p data-salary-reason class="mt-2 text-center text-xs font-semibold text-rose-500">
        {t(lang, reason === "noGross" ? "salaryNoGross" : "salaryDeductionsTooBig")}
      </p>
    {/if}
  </div>

  {#if showNumpad}
    <Numpad
      {lang}
      satangValue={exprSatang}
      single
      onKey={tapKey}
      onInput={(value) => {
        replacing = false;
        expr = value;
        commit();
      }}
      onDone={() => (showNumpad = false)}
    />
  {/if}

  {#if leaveAsk}
    <!-- The leave prompt (#1285): above the sheet, over the whole screen. -->
    <div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-6" data-leave-backdrop>
      <div
        class="w-full max-w-sm rounded-2xl bg-[var(--bg-card)] p-5 shadow-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="salary-leave-title"
        data-leave-dialog
      >
        <h2 id="salary-leave-title" class="text-base font-bold text-[var(--text-primary)]">
          {t(lang, initial ? "leaveTitleEdit" : "leaveTitleNew")}
        </h2>
        <div class="mt-4 flex flex-col gap-2">
          <button
            type="button"
            data-leave-keep
            onclick={() => (leaveAsk = false)}
            class="w-full rounded-full bg-[var(--brand)] px-4 py-3 text-sm font-bold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
          >
            {t(lang, "keepEditing")}
          </button>
          <button
            type="button"
            data-leave-discard
            onclick={() => {
              leaveAsk = false;
              onClose();
            }}
            class="w-full rounded-full px-4 py-3 text-sm font-bold text-rose-500 active:bg-rose-500/10"
          >
            {t(lang, "discard")}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>
