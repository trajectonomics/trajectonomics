<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";

  let {
    label,
    icon = "plus",
    menuOpen = false,
    size = "md",
    direction = "up",
    onPrimary,
    onToggleMenu,
  }: {
    label: string;
    icon?: IconName;
    menuOpen?: boolean;
    /** "sm" is the compact pill the wallet sheet puts in its header. */
    size?: "md" | "sm";
    /** "down" points the chevron down and opens its menu below the button. */
    direction?: "up" | "down";
    onPrimary: () => void;
    onToggleMenu: () => void;
  } = $props();

  const compact = $derived(size === "sm");
  const primaryClass = $derived(compact ? "gap-1 pl-3 pr-2.5 py-2 text-xs" : "gap-1.5 pl-4 pr-3 py-3 text-sm");
  const toggleClass = $derived(compact ? "px-2 py-2" : "px-3 py-3");
  const iconClass = $derived(compact ? "size-3.5" : "size-4");
</script>

<!-- The Home split-FAB's pill, copied class for class so the two controls match. -->
<div
  class="inline-flex items-center rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xl overflow-hidden"
  style="box-shadow: 0 10px 24px -6px var(--hero-shadow);"
>
  <button
    type="button"
    onclick={onPrimary}
    class="flex items-center font-bold active:bg-[var(--brand-deep)] {primaryClass}"
  >
    <Icon name={icon} class={iconClass} />
    <span>{label}</span>
  </button>
  <span class="w-px h-5 bg-[var(--brand-contrast)]/30"></span>
  <button
    type="button"
    onclick={onToggleMenu}
    class="{toggleClass} active:bg-[var(--brand-deep)]"
    aria-label="More actions"
  >
    <Icon
      name={direction === "down" ? "chevron-down" : "chevron-up"}
      class="{iconClass} transition-transform {menuOpen ? 'rotate-180' : ''}"
    />
  </button>
</div>
