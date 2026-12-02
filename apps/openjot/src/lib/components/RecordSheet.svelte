<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import SlipLightbox from "./SlipLightbox.svelte";
  import Numpad from "./Numpad.svelte";
  import WalletPicker from "./WalletPicker.svelte";
  import { api } from "$lib/api";
  import { evalCalcExpression, formatBaht, todayYmd } from "$lib/format";
  import { t } from "$lib/i18n";
  import { belowZeroAfter } from "$lib/walletNotice";
  import type {
    Account,
    Category,
    RecordInput,
    RecordItem,
    RecordKind,
    Tag,
    WalletsPayload,
  } from "$lib/types";

  let {
    lang,
    accounts,
    categories,
    tags,
    editing = null,
    initialKind = null,
    initialAccountId = null,
    initialPocketId = null,
    showLightbox = $bindable(false),
    onSave,
    onDelete,
    onClose,
  }: {
    lang: "en" | "th";
    accounts: Account[];
    categories: Category[];
    tags: Tag[];
    editing: RecordItem | null;
    initialKind?: RecordKind | null;
    initialAccountId?: string | null;
    initialPocketId?: string | null;
    showLightbox?: boolean;
    onSave: (input: RecordInput) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    onClose: () => void;
  } = $props();

  const initial = untrack(() => editing);
  let kind = $state<RecordKind>(initial?.kind ?? untrack(() => initialKind) ?? "spending");
  let expr = $state<string>(
    initial ? (initial.amountSatang / 100).toString() : "0"
  );
  let localDate = $state<string>(initial?.localDate ?? todayYmd());
  let categoryId = $state<string | null>(initial?.categoryId ?? null);
  let accountId = $state<string | null>(
    initial ? initial.accountId : (untrack(() => initialAccountId) ?? "cash")
  );
  let pocketId = $state<string | null>(
    initial ? initial.pocketId : (untrack(() => initialPocketId) ?? null)
  );
  let toAccountId = $state<string | null>(initial?.toAccountId ?? null);
  let toPocketId = $state<string | null>(initial?.toPocketId ?? null);
  let countsAsIncome = $state<boolean>(initial?.countsAsIncome ?? true);
  let payeeRaw = $state<string>(initial?.payeeRaw ?? "");
  let note = $state<string>(initial?.note ?? "");
  let selectedTags = $state<string[]>(initial?.tagIds ? [...initial.tagIds] : []);
  let recurringFreq = $state<string>("none");
  let showNumpad = $state<boolean>(!initial);
  let showCatPicker = $state<boolean>(false);
  let showSlipRaw = $state<boolean>(false);
  let saving = $state<boolean>(false);
  let wallets = $state<WalletsPayload | null>(null);

  $effect(() => {
    let cancelled = false;
    api
      .getWallets()
      .then((payload) => {
        if (!cancelled) wallets = payload;
      })
      .catch(() => {
        // The picker still lists the accounts it was given.
      });
    return () => {
      cancelled = true;
    };
  });

  const sameSlot = $derived(
    kind === "transfer" &&
      accountId !== null &&
      accountId === toAccountId &&
      (pocketId ?? null) === (toPocketId ?? null)
  );

  const slipDataUrl = $derived.by(() => {
    const p = editing?.slipImagePath;
    if (!p || typeof window === "undefined" || !window.MooJotAndroid) return null;
    return window.MooJotAndroid.readSlipImageDataUrl(p);
  });

  const filteredCategories = $derived(
    categories.filter((c) => c.kind === (kind === "income" ? "income" : "spending"))
  );

  const activeCategory = $derived(
    categories.find((c) => c.id === categoryId) ?? null
  );

  const evaluatedBaht = $derived(evalCalcExpression(expr) ?? 0);
  const satangValue = $derived(Math.max(0, Math.round(evaluatedBaht * 100)));

  const slotWallet = $derived(
    accountId === null ? null : (wallets?.wallets.find((wallet) => wallet.account.id === accountId) ?? null)
  );
  const slotPocket = $derived(
    slotWallet === null || pocketId === null
      ? null
      : (slotWallet.pockets.find((pocket) => pocket.id === pocketId) ?? null)
  );
  const slotBalance = $derived(
    slotWallet === null
      ? null
      : pocketId === null
        ? slotWallet.main.balanceSatang
        : (slotPocket?.balanceSatang ?? null)
  );
  // A spending or transfer out of this slot can take it below zero. When this same
  // record is being edited, its old amount is still inside the balance, so add it back.
  const previousAmount = $derived(
    editing !== null &&
      (editing.kind === "spending" || editing.kind === "transfer") &&
      editing.accountId === accountId &&
      (editing.pocketId ?? null) === (pocketId ?? null)
      ? editing.amountSatang
      : 0
  );
  const belowZero = $derived(
    kind === "spending" || kind === "transfer"
      ? belowZeroAfter(slotBalance, satangValue, previousAmount)
      : null
  );
  const slotLabel = $derived.by(() => {
    if (accountId === null) return "";
    const account = accounts.find((item) => item.id === accountId) ?? null;
    const name = account === null ? "" : lang === "th" ? account.nameTh : account.nameEn;
    return slotPocket === null ? name : `${name} · ${slotPocket.name}`;
  });

  function tapKey(key: string) {
    if (key === "AC") {
      expr = "0";
      return;
    }
    if (key === "BS") {
      expr = expr.length <= 1 ? "0" : expr.slice(0, -1);
      return;
    }
    if (key === "=") {
      const val = evalCalcExpression(expr);
      if (val !== null) expr = String(val);
      showNumpad = false;
      return;
    }
    if (expr === "0" && /[0-9]/.test(key)) {
      expr = key;
    } else {
      expr += key;
    }
  }

  function toggleTag(id: string) {
    if (selectedTags.includes(id)) {
      selectedTags = selectedTags.filter((x) => x !== id);
    } else {
      selectedTags = [...selectedTags, id];
    }
  }

  async function submit() {
    if (saving || satangValue <= 0 || sameSlot) return;
    saving = true;
    try {
      await onSave({
        id: editing?.id,
        kind,
        amountSatang: satangValue,
        localDate,
        localTime: editing?.localTime ?? null,
        accountId,
        categoryId: kind === "transfer" ? null : categoryId,
        payeeRaw: payeeRaw.trim() || null,
        note: note.trim() || null,
        tagIds: selectedTags,
        recurringFrequency: recurringFreq === "none" ? null : recurringFreq,
        pocketId,
        toAccountId: kind === "transfer" ? toAccountId : null,
        toPocketId: kind === "transfer" ? toPocketId : null,
        countsAsIncome: kind === "income" ? countsAsIncome : true,
      });
    } finally {
      saving = false;
    }
  }
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overscroll-contain">
  <!-- Brand top header extending seamlessly behind status bar -->
  <header
    class="text-white px-3 pb-0 flex items-center justify-between gap-2 shrink-0"
    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 36px);"
  >
    <button
      type="button"
      onclick={onClose}
      class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
      aria-label={t(lang, "close")}
    >
      <Icon name="x" class="size-6" />
    </button>

    <div class="flex bg-black/15 rounded-t-2xl overflow-hidden text-xs font-bold">
      {#each (["spending", "income", "transfer"] as const) as tab}
        <button
          type="button"
          onclick={() => {
            kind = tab;
            if (tab === "transfer") categoryId = null;
          }}
          class="px-4 py-2.5 transition-colors {kind === tab
            ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] rounded-t-2xl'
            : 'text-white/90'}"
        >
          {t(lang, tab === "transfer" ? "transfers" : tab)}
        </button>
      {/each}
    </div>

    {#if editing && onDelete}
      <button
        type="button"
        onclick={() => onDelete(editing.id)}
        class="size-10 flex items-center justify-center rounded-full bg-black/15 text-white active:bg-red-600"
        aria-label={t(lang, "delete")}
      >
        <Icon name="trash" class="size-5" />
      </button>
    {:else}
      <div class="size-10"></div>
    {/if}
  </header>

  <!-- Scrollable form body (isolated from background page) -->
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
    <!-- Date row -->
    <label class="flex items-center gap-2 text-[var(--brand-text)] text-sm font-semibold">
      <Icon name="calendar" class="size-4 text-[var(--brand)]" />
      <input
        type="date"
        bind:value={localDate}
        class="bg-transparent text-[var(--text-primary)] font-semibold outline-none"
      />
    </label>

    <!-- Amount display card -->
    <button
      type="button"
      onclick={() => (showNumpad = !showNumpad)}
      class="w-full text-left rounded-2xl bg-[var(--bg-card)] border {showNumpad
        ? 'border-[var(--brand)]'
        : 'border-[var(--border-subtle)]'} p-4 transition-colors shadow-xs"
    >
      <div class="flex items-baseline justify-between gap-2">
        <span class="text-xs uppercase tracking-wider text-[var(--text-muted)]">
          {t(lang, "amount")}
        </span>
        {#if expr !== String(evaluatedBaht) && /[+\-×÷*/%]/.test(expr)}
          <span class="text-xs text-[var(--brand-text)] font-mono">{expr}</span>
        {/if}
      </div>
      <div class="mt-1 flex items-baseline gap-2">
        <span
          class="text-3xl font-bold {kind === 'income'
            ? 'text-emerald-500'
            : 'text-[var(--brand)]'}"
        >
          {kind === "income" ? "↓" : kind === "transfer" ? "⇄" : "↑"}
        </span>
        <span class="text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {formatBaht(satangValue)}
        </span>
        <span class="text-xl text-[var(--text-muted)]">฿</span>
      </div>
    </button>

    <!-- Category selector -->
    {#if kind !== "transfer"}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
        <button
          type="button"
          onclick={() => {
            showCatPicker = !showCatPicker;
            showNumpad = false;
          }}
          class="w-full flex items-center justify-between px-4 py-3.5"
        >
          <div class="flex items-center gap-3">
            {#if activeCategory}
              <CategoryIcon
                icon={activeCategory.icon}
                color={activeCategory.color}
                size="sm"
              />
              <span class="font-semibold text-[var(--text-primary)]">
                {lang === "th" ? activeCategory.nameTh : activeCategory.nameEn}
              </span>
            {:else}
              <CategoryIcon icon="leaf" color="#71717a" size="sm" />
              <span class="text-[var(--brand-text)] font-semibold">{t(lang, "selectCategory")}</span>
            {/if}
          </div>
          <Icon
            name="chevron-down"
            class="size-4 text-[var(--text-muted)] transition-transform {showCatPicker ? 'rotate-180' : ''}"
          />
        </button>

        {#if showCatPicker}
          <div class="grid grid-cols-4 gap-2 p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-sub)]">
            {#each filteredCategories as cat}
              <button
                type="button"
                onclick={() => {
                  categoryId = cat.id;
                  showCatPicker = false;
                }}
                class="flex flex-col items-center gap-1.5 p-2 rounded-xl transition-colors {categoryId === cat.id
                  ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                  : 'hover:bg-black/5'}"
              >
                <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />
                <span class="text-[11px] leading-tight text-center text-[var(--text-primary)] line-clamp-2">
                  {lang === "th" ? cat.nameTh : cat.nameEn}
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <!-- Tags chips -->
    {#if tags.filter((tg) => !tg.disabled).length > 0}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 space-y-2 shadow-xs">
        <div class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Icon name="tag" class="size-3.5" />
          <span>{t(lang, "tags")}</span>
        </div>
        <div class="flex flex-wrap gap-2">
          {#each tags.filter((tg) => !tg.disabled) as tg}
            {@const active = selectedTags.includes(tg.id)}
            <button
              type="button"
              onclick={() => toggleTag(tg.id)}
              class="px-3 py-1 rounded-full text-xs font-semibold transition-colors {active
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}"
            >
              #{tg.name}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Wallet / pocket selector -->
    {#if kind === "transfer"}
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={accountId}
        pocketId={pocketId}
        label={t(lang, "from")}
        includeNone
        noneLabel={t(lang, "outside")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          accountId = nextAccountId;
          pocketId = nextPocketId;
        }}
      />
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={toAccountId}
        pocketId={toPocketId}
        label={t(lang, "to")}
        includeNone
        noneLabel={t(lang, "outside")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          toAccountId = nextAccountId;
          toPocketId = nextPocketId;
        }}
      />
      {#if sameSlot}
        <p class="px-1 text-xs font-semibold text-rose-500">{t(lang, "pickTwoWallets")}</p>
      {/if}
    {:else}
      <WalletPicker
        {lang}
        {accounts}
        {wallets}
        accountId={accountId}
        pocketId={pocketId}
        includeNone
        noneLabel={t(lang, "other")}
        onOpen={() => (showNumpad = false)}
        onChange={(nextAccountId, nextPocketId) => {
          accountId = nextAccountId;
          pocketId = nextPocketId;
        }}
      />
    {/if}

    {#if kind === "income"}
      <label class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
        <div class="min-w-0">
          <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "countAsIncome")}</div>
          <div class="text-xs text-[var(--text-muted)]">{t(lang, "countAsIncomeHint")}</div>
        </div>
        <input
          type="checkbox"
          bind:checked={countsAsIncome}
          class="size-5 shrink-0 accent-[var(--brand)]"
        />
      </label>
    {/if}

    <!-- Payee & Note -->
    <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-3.5 space-y-3 shadow-xs">
      <input
        type="text"
        bind:value={payeeRaw}
        onfocus={() => (showNumpad = false)}
        placeholder={t(lang, "payee")}
        class="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none border-b border-[var(--border-subtle)] pb-2"
      />
      <div class="flex items-start gap-2">
        <Icon name="file-text" class="size-4 text-[var(--text-muted)] mt-0.5 shrink-0" />
        <input
          type="text"
          bind:value={note}
          onfocus={() => (showNumpad = false)}
          placeholder={t(lang, "note")}
          class="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
        />
      </div>
    </div>

    <!-- Recurring record -->
    {#if !editing}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
        <div class="flex items-center gap-2 text-sm text-[var(--text-primary)]">
          <Icon name="repeat" class="size-4 text-[var(--brand)]" />
          <span>{t(lang, "recurringRecord")}</span>
        </div>
        <select
          bind:value={recurringFreq}
          class="bg-[var(--bg-elevated)] text-xs text-[var(--brand-text)] font-semibold rounded-lg px-2.5 py-1.5 outline-none"
        >
          <option value="none">{lang === "th" ? "ไม่ซ้ำ" : "One-time"}</option>
          <option value="weekly">{t(lang, "weekly")}</option>
          <option value="biweekly">{t(lang, "biweekly")}</option>
          <option value="monthly">{t(lang, "monthly")}</option>
          <option value="yearly">{lang === "th" ? "รายปี" : "Yearly"}</option>
        </select>
      </div>
    {/if}

    <!-- Attached E-Slip Image & Metadata -->
    {#if editing && (slipDataUrl || editing.slipRef || editing.slipOcrText)}
      <div class="rounded-2xl bg-[var(--bg-card)] border border-[var(--brand-border)] p-3.5 space-y-2.5 shadow-xs">
        {#if slipDataUrl}
          <button
            type="button"
            onclick={() => (showLightbox = true)}
            class="w-full relative rounded-xl overflow-hidden bg-black/5 border border-[var(--border-subtle)]"
          >
            <img
              src={slipDataUrl}
              alt="Attached bank slip"
              class="w-full max-h-56 object-contain mx-auto"
            />
            <span class="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/80 text-white text-[11px] font-semibold px-2.5 py-1">
              <Icon name="maximize" class="size-3 text-[var(--brand)]" />
              <span>{lang === "th" ? "ขยายสลิป" : "View Slip"}</span>
            </span>
          </button>
        {:else if editing.slipRef}
          <div class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Icon name="image" class="size-4 text-[var(--brand)]" />
            <span>
              {lang === "th"
                ? "กด 'ประมวลผล + แนบสลิปใหม่' ในหน้าข้อมูล เพื่อแนบรูปสลิป"
                : "Tap Re-parse & Attach Slips in Info to attach slip image"}
            </span>
          </div>
        {/if}

        <button
          type="button"
          onclick={() => (showSlipRaw = !showSlipRaw)}
          class="w-full flex items-center justify-between text-xs font-semibold text-[var(--brand-text)]"
        >
          <span>E-Slip Ref: {editing.slipRef ?? "OCR-only"}</span>
          <span>{showSlipRaw ? "▲" : "▼"}</span>
        </button>
        {#if showSlipRaw && editing.slipOcrText}
          <pre class="text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap bg-[var(--bg-input)] rounded-lg p-2.5 max-h-44 overflow-y-auto overscroll-contain border border-[var(--border-subtle)]">{editing.slipOcrText}</pre>
        {/if}
      </div>
    {/if}
  </div>

  <!-- Built-in Calculator Numpad OR Save button -->
  {#if showNumpad}
    <Numpad
      {lang}
      {satangValue}
      {saving}
      submitDisabled={sameSlot}
      onKey={tapKey}
      onInput={(value) => (expr = value)}
      onDone={() => (showNumpad = false)}
      onSubmit={submit}
    />
  {:else}
    <div
      class="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0"
      style="padding-bottom: max(env(safe-area-inset-bottom), 24px);"
    >
      {#if belowZero !== null}
        <p
          data-below-zero
          class="mb-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500"
          role="status"
        >
          {t(lang, "belowZeroNotice")
            .replace("{wallet}", slotLabel)
            .replace("{amount}", formatBaht(belowZero, true))}
        </p>
      {/if}
      <button
        type="button"
        onclick={submit}
        disabled={satangValue <= 0 || saving || sameSlot}
        class="w-full py-3.5 rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-base shadow-lg disabled:opacity-40 active:bg-[var(--brand-deep)]"
      >
        {saving ? t(lang, "loading") : t(lang, "save")}
      </button>
    </div>
  {/if}

  {#if showLightbox && slipDataUrl}
    <SlipLightbox
      src={slipDataUrl}
      title={editing?.payeeRaw ?? "E-Slip"}
      onClose={() => (showLightbox = false)}
    />
  {/if}
</div>
