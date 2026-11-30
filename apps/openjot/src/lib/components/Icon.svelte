<script lang="ts">
  // One component for every icon in the app: the brand's Slab Cut parts, drawn in currentColor
  // (packages/brand ADR 0007). OpenJot never turns the accent on: every icon is one colour (ADR 0008).
  import { ICONS, type IconName } from "@trajectonomics/brand/current/icons.mjs";

  let {
    name,
    class: className = "",
    label,
  }: {
    name: IconName;
    class?: string;
    label?: string;
  } = $props();

  const elements = $derived(ICONS[name]);
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 24 24"
  fill="currentColor"
  class={className}
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : true}
  focusable="false"
>
  {#each elements as [tag, attrs]}
    <svelte:element this={tag} {...attrs} />
  {/each}
</svg>
