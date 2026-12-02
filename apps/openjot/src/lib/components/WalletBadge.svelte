<script lang="ts">
  import Icon from "./Icon.svelte";
  import { asset } from "$lib/assets";
  import { bankIconSrc } from "$lib/bankIcons";
  import type { Account } from "$lib/types";
  import { walletBadgeLabel, walletBadgeTextColor } from "$lib/walletBadge";
  import { walletMark } from "$lib/walletMarks";

  let {
    account,
    size = "md",
  }: {
    account: Account;
    /** `xs` is a row's inline badge: about the height of a line of small text. */
    size?: "xs" | "sm" | "md";
  } = $props();

  const iconSrc = $derived(bankIconSrc(account.id));
  // The id whose real icon failed to load, so a broken download falls back to
  // our mark and another account in the same picker still gets its own icon.
  let failedId = $state<string | null>(null);

  const mark = $derived(walletMark(account.id));
  const label = $derived(walletBadgeLabel(account.id));
  const boxClass = $derived(size === "xs" ? "size-[18px]" : size === "sm" ? "size-9" : "size-11");
  const radiusClass = $derived(size === "xs" ? "rounded-[5px]" : "rounded-xl");
  const fallbackClass = $derived(
    size === "xs" ? "size-[18px] text-[7px]" : size === "sm" ? "size-9 text-[10px]" : "size-11 text-xs",
  );
</script>

{#if iconSrc && failedId !== account.id}
  <span class="inline-flex shrink-0 overflow-hidden {radiusClass} ring-1 ring-black/5 {boxClass}">
    <img
      src={asset(iconSrc)}
      alt=""
      class="{boxClass} shrink-0 {radiusClass} object-cover"
      aria-hidden="true"
      draggable="false"
      loading="lazy"
      onerror={() => (failedId = account.id)}
    />
  </span>
{:else if mark}
  <!-- Our own constant drawing from src/lib/walletMarks.ts; never pass user data here. -->
  <svg
    viewBox="0 0 48 48"
    class="shrink-0 {radiusClass} {boxClass}"
    aria-hidden="true"
    focusable="false"
  >{@html mark}</svg>
{:else}
  <div
    class="flex shrink-0 items-center justify-center {radiusClass} font-extrabold leading-none {fallbackClass}"
    style="background-color: {account.color}; color: {walletBadgeTextColor(account.color)};"
    aria-hidden="true"
  >
    {#if label}
      <span>{label}</span>
    {:else}
      <Icon name="wallet" class={size === "xs" ? "size-2.5" : size === "sm" ? "size-4" : "size-5"} />
    {/if}
  </div>
{/if}
