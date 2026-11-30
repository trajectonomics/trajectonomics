<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { Account } from "$lib/types";
  import { walletBadgeLabel, walletBadgeTextColor } from "$lib/walletBadge";

  let {
    account,
    size = "md",
  }: {
    account: Account;
    size?: "sm" | "md";
  } = $props();

  const label = $derived(walletBadgeLabel(account.id));
  const sizeClass = $derived(size === "sm" ? "size-9 text-[10px]" : "size-11 text-xs");
</script>

<div
  class="flex shrink-0 items-center justify-center rounded-xl font-extrabold leading-none {sizeClass}"
  style="background-color: {account.color}; color: {walletBadgeTextColor(account.color)};"
  aria-hidden="true"
>
  {#if label}
    <span>{label}</span>
  {:else}
    <Icon name="wallet" class={size === "sm" ? "size-4" : "size-5"} />
  {/if}
</div>
