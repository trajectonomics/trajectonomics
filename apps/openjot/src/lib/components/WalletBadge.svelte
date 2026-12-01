<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { Account } from "$lib/types";
  import { walletBadgeLabel, walletBadgeTextColor } from "$lib/walletBadge";
  import { walletMark } from "$lib/walletMarks";

  let {
    account,
    size = "md",
  }: {
    account: Account;
    size?: "sm" | "md";
  } = $props();

  const mark = $derived(walletMark(account.id));
  const label = $derived(walletBadgeLabel(account.id));
  const boxClass = $derived(size === "sm" ? "size-9" : "size-11");
  const fallbackClass = $derived(size === "sm" ? "size-9 text-[10px]" : "size-11 text-xs");
</script>

{#if mark}
  <!-- Our own constant drawing from src/lib/walletMarks.ts; never pass user data here. -->
  <svg
    viewBox="0 0 48 48"
    class="shrink-0 rounded-xl {boxClass}"
    aria-hidden="true"
    focusable="false"
  >{@html mark}</svg>
{:else}
  <div
    class="flex shrink-0 items-center justify-center rounded-xl font-extrabold leading-none {fallbackClass}"
    style="background-color: {account.color}; color: {walletBadgeTextColor(account.color)};"
    aria-hidden="true"
  >
    {#if label}
      <span>{label}</span>
    {:else}
      <Icon name="wallet" class={size === "sm" ? "size-4" : "size-5"} />
    {/if}
  </div>
{/if}
