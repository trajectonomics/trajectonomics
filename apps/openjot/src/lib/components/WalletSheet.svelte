<script lang="ts">
  import Icon from "./Icon.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import SplitActionButton from "./SplitActionButton.svelte";
  import { api } from "$lib/api";
  import { formatBaht, formatShortDate } from "$lib/format";
  import { t } from "$lib/i18n";
  import type { WalletsPayload, WalletItem, RecordKind } from "$lib/types";

  let {
    lang,
    wallet,
    onClose,
    onChanged,
    onUpdateBalance,
    onAddRecord,
  }: {
    lang: "en" | "th";
    wallet: WalletItem;
    onClose: () => void;
    onChanged: () => void;
    onUpdateBalance: (pocketId: string | null) => void;
    onAddRecord: (preset: { kind: RecordKind; accountId: string; pocketId: string | null }) => void;
  } = $props();

  const sheet = { current: null as (() => void) | null };
  let menuOpen = $state<boolean>(false);
  let optionsPocketId = $state<string | null>(null);
  let form = $state<{ kind: "add" } | { kind: "rename"; pocketId: string } | null>(null);
  let formName = $state<string>("");
  let formError = $state<string | null>(null);
  let busy = $state<boolean>(false);
  let confirm = $state<
    | { kind: "wallet"; message: string }
    | { kind: "pocket"; pocketId: string; message: string; moveToMain: boolean }
    | null
  >(null);
  let confirmError = $state<string | null>(null);
  let confirming = $state<boolean>(false);

  const checkedAt = $derived.by(() => {
    const stamps = [wallet.main.checkedAt, ...wallet.pockets.map((pocket) => pocket.checkedAt)]
      .filter((stamp): stamp is string => typeof stamp === "string" && stamp.length > 0)
      .sort((left, right) => Date.parse(right) - Date.parse(left));
    return stamps[0] ?? null;
  });
  const checkedLabel = $derived(
    checkedAt === null
      ? null
      : t(lang, "checkedOn").replace("{date}", formatShortDate(checkedAt.slice(0, 10), lang))
  );

  function balanceText(satang: number | null): string {
    return satang === null ? t(lang, "setBalance") : formatBaht(satang, true);
  }

  function messageFor(error: unknown): string {
    const code = String(error);
    if (code.includes("wallet_has_scheduled")) return t(lang, "removeWalletScheduled");
    if (code.includes("pocket_not_empty")) return t(lang, "pocketNotEmpty");
    if (code.includes("pocket_has_scheduled")) return t(lang, "pocketHasScheduled");
    if (code.includes("pocket_name_taken")) return t(lang, "pocketNameTaken");
    if (code.includes("pocket_name_invalid")) return t(lang, "pocketNameInvalid");
    return t(lang, "error");
  }

  function openAddPocket() {
    menuOpen = false;
    form = { kind: "add" };
    formName = "";
    formError = null;
  }

  function openRename(pocketId: string, name: string) {
    optionsPocketId = null;
    form = { kind: "rename", pocketId };
    formName = name;
    formError = null;
  }

  async function submitForm() {
    if (form === null || busy) return;
    const name = formName.trim();
    if ([...name].length < 1 || [...name].length > 40) {
      formError = t(lang, "pocketNameInvalid");
      return;
    }
    busy = true;
    formError = null;
    try {
      if (form.kind === "add") {
        await api.createPocket(wallet.account.id, name);
      } else {
        await api.renamePocket(form.pocketId, name);
      }
      form = null;
      formName = "";
      onChanged();
    } catch (error) {
      formError = messageFor(error);
    } finally {
      busy = false;
    }
  }

  function openRemoveWallet() {
    optionsPocketId = null;
    confirmError = null;
    confirm = { kind: "wallet", message: t(lang, "removeWalletConfirm") };
  }

  function openRemovePocket(pocketId: string, name: string, balanceSatang: number | null) {
    optionsPocketId = null;
    confirmError = null;
    const moveToMain = balanceSatang !== null && balanceSatang !== 0;
    confirm = {
      kind: "pocket",
      pocketId,
      moveToMain,
      message: moveToMain
        ? t(lang, "removePocketMoveConfirm")
            .replace("{amount}", formatBaht(balanceSatang, true))
            .replace("{pocket}", name)
        : t(lang, "removePocketConfirm").replace("{pocket}", name),
    };
  }

  async function runConfirm() {
    if (confirm === null || confirming) return;
    confirming = true;
    confirmError = null;
    try {
      if (confirm.kind === "wallet") {
        await api.removeWallet(wallet.account.id);
        confirm = null;
        onClose();
        onChanged();
      } else {
        await api.removePocket(confirm.pocketId, confirm.moveToMain);
        confirm = null;
        onChanged();
      }
    } catch (error) {
      confirmError = messageFor(error);
    } finally {
      confirming = false;
    }
  }
</script>

<ThumbSheet
  title={wallet.account.nameEn}
  labelId="wallet-sheet-title"
  closeLabel={t(lang, "close")}
  close={sheet}
  {onClose}
>
  <div class="flex items-center gap-3">
    <WalletBadge account={wallet.account} size="md" />
    <!-- The sheet title already names the wallet; the badge row adds only the Thai name. -->
    <div class="min-w-0 truncate text-sm font-semibold text-[var(--text-muted)]">{wallet.account.nameTh}</div>
  </div>

  <div class="mt-4">
    <div class="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
      {balanceText(wallet.balanceSatang)}
    </div>
    {#if checkedLabel}
      <div class="mt-0.5 text-xs text-[var(--text-muted)]">{checkedLabel}</div>
    {/if}
  </div>

  <div class="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] divide-y divide-[var(--border-subtle)] overflow-hidden shadow-xs">
    <button
      type="button"
      data-wallet-slot="main"
      onclick={() => onUpdateBalance(null)}
      class="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--bg-card-sub)]"
    >
      <span class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Icon name="wallet" class="size-4 text-[var(--brand)]" />
        {t(lang, "main")}
      </span>
      <span class="flex items-center gap-2">
        <span class="text-sm font-bold {wallet.main.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
          {balanceText(wallet.main.balanceSatang)}
        </span>
        <Icon name="chevron-right" class="size-4 text-[var(--text-muted)]" />
      </span>
    </button>

    {#each wallet.pockets as pocket (pocket.id)}
      <div class="px-4 py-3">
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            data-wallet-slot={pocket.id}
            onclick={() => onUpdateBalance(pocket.id)}
            class="flex min-w-0 flex-1 items-center gap-2 text-left active:opacity-70"
          >
            <span class="size-1.5 shrink-0 rounded-full bg-[var(--border-strong)]"></span>
            <span class="truncate text-sm font-semibold text-[var(--text-primary)]">{pocket.name}</span>
          </button>
          <span class="flex items-center gap-1">
            <span class="text-sm font-bold {pocket.balanceSatang === null ? 'text-[var(--brand-text)]' : 'text-[var(--text-primary)]'}">
              {balanceText(pocket.balanceSatang)}
            </span>
            <button
              type="button"
              data-pocket-menu={pocket.id}
              onclick={() => (optionsPocketId = optionsPocketId === pocket.id ? null : pocket.id)}
              class="flex size-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-[var(--bg-elevated)]"
              aria-label="{t(lang, 'pocketOptions')}: {pocket.name}"
            >
              <Icon name="ellipsis" class="size-4" />
            </button>
          </span>
        </div>
        {#if optionsPocketId === pocket.id}
          <div class="mt-2 flex gap-2 pl-3.5">
            <button
              type="button"
              onclick={() => openRename(pocket.id, pocket.name)}
              class="rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs font-bold text-[var(--text-secondary)]"
            >
              {t(lang, "rename")}
            </button>
            <button
              type="button"
              data-remove-pocket={pocket.id}
              onclick={() => openRemovePocket(pocket.id, pocket.name, pocket.balanceSatang)}
              class="rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs font-bold text-rose-500"
            >
              {t(lang, "removePocketAction")}
            </button>
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <button
    type="button"
    data-remove-wallet
    onclick={openRemoveWallet}
    class="mt-3 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm font-bold text-rose-500 shadow-xs active:bg-[var(--bg-card-sub)]"
  >
    {t(lang, "removeWallet")}
  </button>

  {#if form !== null}
    <form
      class="mt-3 rounded-2xl border border-[var(--brand-border)] bg-[var(--bg-card)] p-3 space-y-2 shadow-xs"
      onsubmit={(event) => {
        event.preventDefault();
        void submitForm();
      }}
    >
      <label class="block text-xs font-bold text-[var(--text-primary)]" for="pocket-name">
        {form.kind === "add" ? t(lang, "addPocket") : t(lang, "renamePocket")}
      </label>
      <input
        id="pocket-name"
        type="text"
        maxlength="40"
        bind:value={formName}
        placeholder={t(lang, "pocketNamePlaceholder")}
        class="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
      />
      {#if formError}
        <p class="text-xs font-semibold text-rose-500">{formError}</p>
      {/if}
      <div class="flex gap-2">
        <button
          type="button"
          onclick={() => (form = null)}
          class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2 text-sm font-bold text-[var(--text-secondary)]"
        >
          {t(lang, "cancel")}
        </button>
        <button
          type="submit"
          disabled={busy}
          class="flex-1 rounded-xl bg-[var(--brand)] py-2 text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-60"
        >
          {t(lang, "save")}
        </button>
      </div>
    </form>
  {/if}

  {#snippet footer()}
    <div class="relative flex items-end justify-end">
      {#if menuOpen}
        <button
          type="button"
          aria-label={t(lang, "close")}
          onclick={() => (menuOpen = false)}
          class="fixed inset-0 z-0 bg-black/60 backdrop-blur-xs"
        ></button>
        <div class="absolute bottom-full right-0 z-10 mb-3 flex flex-col items-end gap-3">
          <button
            type="button"
            onclick={openAddPocket}
            class="flex items-center gap-3 text-sm font-bold text-white"
          >
            <span>{t(lang, "addPocket")}</span>
            <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
              <Icon name="plus" class="size-5" />
            </span>
          </button>
          <button
            type="button"
            onclick={() => {
              menuOpen = false;
              onAddRecord({ kind: "transfer", accountId: wallet.account.id, pocketId: null });
            }}
            class="flex items-center gap-3 text-sm font-bold text-white"
          >
            <span>{t(lang, "transfer")}</span>
            <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
              <Icon name="arrow-left-right" class="size-5" />
            </span>
          </button>
          <button
            type="button"
            onclick={() => {
              menuOpen = false;
              onAddRecord({ kind: "spending", accountId: wallet.account.id, pocketId: null });
            }}
            class="flex items-center gap-3 text-sm font-bold text-white"
          >
            <span>{t(lang, "addRecord")}</span>
            <span class="flex size-11 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] shadow-lg">
              <Icon name="pen-line" class="size-5" />
            </span>
          </button>
        </div>
      {/if}
      <div class="relative z-10">
        <SplitActionButton
          label={t(lang, "updateBalance")}
          icon="plus"
          {menuOpen}
          onPrimary={() => onUpdateBalance(null)}
          onToggleMenu={() => (menuOpen = !menuOpen)}
        />
      </div>
    </div>
  {/snippet}
</ThumbSheet>

{#if confirm !== null}
  <div
    class="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 px-4 pb-6 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="wallet-confirm-title"
    data-wallet-confirm
  >
    <div class="w-full max-w-md rounded-3xl bg-[var(--bg-card)] p-5 shadow-2xl">
      <p id="wallet-confirm-title" class="text-base font-extrabold text-[var(--text-primary)]">
        {confirm.kind === "wallet" ? t(lang, "removeWallet") : t(lang, "removePocketAction")}
      </p>
      <p class="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{confirm.message}</p>
      {#if confirmError}
        <p class="mt-2 text-sm font-semibold text-rose-500" role="status">{confirmError}</p>
      {/if}
      <div class="mt-4 flex gap-2">
        <button
          type="button"
          onclick={() => (confirm = null)}
          class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-secondary)]"
        >
          {t(lang, "cancel")}
        </button>
        <button
          type="button"
          data-confirm-remove
          onclick={runConfirm}
          disabled={confirming}
          class="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {confirming ? t(lang, "loading") : t(lang, "remove")}
        </button>
      </div>
    </div>
  </div>
{/if}
