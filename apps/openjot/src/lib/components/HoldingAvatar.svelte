<script lang="ts">
  // One holding's picture at a row's height: its coin's or fund house's bundled image, a ticker
  // badge when the app has no picture, or the asset-class icon (gold) (ADR 0015). An image that
  // fails to load falls back to the ticker, like a Wallet badge falls back to its drawn mark.
  import AssetClassIcon from "./AssetClassIcon.svelte";
  import { asset } from "$lib/assets";
  import { ASSET_CLASS_COLOR } from "$lib/holdings";
  import { instrumentPicture, tickerText } from "$lib/instrumentIcons";
  import type { AssetClass } from "$lib/types";

  let {
    assetClass,
    symbol,
    name,
    size = "xs",
  }: {
    assetClass: AssetClass;
    symbol: string;
    name: string;
    /** `xs` is a holding row's inline badge, `sm` the Wallet sheet's larger one. */
    size?: "xs" | "sm";
  } = $props();

  const picture = $derived(instrumentPicture(assetClass, symbol, name));
  // The symbol whose image failed to load, so only that holding falls back to its ticker.
  let failedKey = $state<string | null>(null);
  const key = $derived(symbol.trim() === "" ? name : symbol);

  const color = $derived(ASSET_CLASS_COLOR[assetClass]);
  const boxClass = $derived(size === "sm" ? "size-8 rounded-full" : "size-5 rounded-full");

  // At most 3 characters fit the smaller box; the font shrinks as the text grows. Gold has no
  // ticker, so its class icon is drawn instead.
  const text = $derived(
    picture.kind === "ticker"
      ? picture.text
      : picture.kind === "image"
        ? tickerText(symbol, name)
        : "",
  );
  const shown = $derived(
    size === "sm" ? Array.from(text).slice(0, 4).join("") : Array.from(text).slice(0, 3).join(""),
  );
  const tickerFont = $derived.by(() => {
    const length = Array.from(shown).length;
    if (size === "sm") {
      if (length <= 2) return "text-[11px]";
      return length === 3 ? "text-[9px]" : "text-[8px]";
    }
    return length <= 2 ? "text-[8px]" : "text-[6px]";
  });
</script>

{#if picture.kind === "image" && failedKey !== key}
  <span class="inline-flex shrink-0 overflow-hidden {boxClass} ring-1 ring-black/5">
    <img
      src={asset(picture.src)}
      alt=""
      class="{boxClass} shrink-0 object-cover"
      aria-hidden="true"
      draggable="false"
      loading="lazy"
      onerror={() => (failedKey = key)}
    />
  </span>
{:else if shown !== ""}
  <div
    class="flex shrink-0 items-center justify-center {boxClass} font-extrabold leading-none {tickerFont}"
    style="background-color: {color}22; color: {color}; border: 1px solid {color}44;"
    aria-hidden="true"
  >
    {shown}
  </div>
{:else}
  <AssetClassIcon {assetClass} {size} />
{/if}
