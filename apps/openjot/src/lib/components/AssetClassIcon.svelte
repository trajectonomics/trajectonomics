<script lang="ts">
  // One asset class's badge, the same round box CategoryIcon draws: the class's icon on the
  // class's colour, tinted so it reads at a row's height without shouting.
  import Icon from "./Icon.svelte";
  import { ASSET_CLASS_COLOR, ASSET_CLASS_ICON } from "$lib/holdings";
  import type { AssetClass } from "$lib/types";

  let { assetClass, size = "xs" }: { assetClass: AssetClass; size?: "xs" | "sm" } = $props();

  const boxClass = $derived(size === "sm" ? "size-8 rounded-full" : "size-5 rounded-full");
  const iconClass = $derived(size === "sm" ? "size-4" : "size-3");
  const color = $derived(ASSET_CLASS_COLOR[assetClass]);
</script>

<div
  class="{boxClass} flex items-center justify-center shrink-0"
  style="background-color: {color}22; color: {color}; border: 1px solid {color}44;"
  aria-hidden="true"
>
  <Icon name={ASSET_CLASS_ICON[assetClass]} class={iconClass} />
</div>
