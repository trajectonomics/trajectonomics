<script lang="ts">
  // A transfer row's subtitle: where the money came from and where it went, as the
  // wallets' own badges with a pocket's icon disc on the slot that is a sub-wallet.
  // A side with no wallet shows its name as text, and one visually-hidden sentence
  // gives the whole row a spoken equivalent. A buy adds the units it bought under the
  // route (ADR 0017). See $lib/transferRoute.
  import CategoryIcon from "./CategoryIcon.svelte";
  import Icon from "./Icon.svelte";
  import WalletBadge from "./WalletBadge.svelte";
  import { formatUnits } from "$lib/holdings";
  import { t } from "$lib/i18n";
  import { transferRoute, type TransferRouteSide } from "$lib/transferRoute";
  import type { Account, HoldingItem, PocketItem, RecordItem } from "$lib/types";

  let {
    lang,
    record,
    accounts = [],
    pockets = [],
    holdings = [],
  }: {
    lang: "en" | "th";
    record: RecordItem;
    accounts?: Account[];
    pockets?: PocketItem[];
    holdings?: HoldingItem[];
  } = $props();

  const route = $derived(
    transferRoute(record, accounts, pockets, holdings, lang, t(lang, "outside")),
  );
  const label = $derived(
    t(lang, "transferRoute")
      .replace("{from}", route.from.name)
      .replace("{to}", route.to.name),
  );
</script>

{#snippet side(side: TransferRouteSide, part: "from" | "to")}
  {#if side.account}
    <span
      class="relative flex shrink-0 items-center"
      data-transfer-side={part}
      data-transfer-wallet={side.account.id}
    >
      <WalletBadge account={side.account} size="xs" />
      {#if side.pocket}
        <!-- The pocket reads as a status badge on the wallet's bottom-right corner. -->
        <span
          class="absolute -right-1 -bottom-1 rounded-full ring-2 ring-[var(--bg-card)]"
          data-transfer-pocket={side.pocket.id}
        >
          <CategoryIcon icon={side.pocket.icon} color={side.pocket.color} size="xxs" />
        </span>
      {/if}
    </span>
  {:else}
    <span class="min-w-0 truncate" data-transfer-side={part} data-transfer-text>{side.name}</span>
  {/if}
{/snippet}

<!-- A fixed 16px line keeps the row the same height as a spending row. -->
<div class="flex h-4 min-w-0 items-center gap-1.5 text-xs text-[var(--text-muted)]" data-transfer-route>
  <span class="sr-only" data-transfer-label>{label}</span>
  <span aria-hidden="true" class="flex h-4 min-w-0 items-center gap-1.5">
    {@render side(route.from, "from")}
    <span class="shrink-0" data-transfer-arrow>
      <Icon name="arrow-right" class="size-3" />
    </span>
    {@render side(route.to, "to")}
  </span>
</div>
{#if route.buy}
  <div class="min-w-0 truncate text-xs text-[var(--text-muted)]" data-transfer-units>
    +{formatUnits(route.buy.units)} {route.buy.holding.name}
  </div>
{/if}
