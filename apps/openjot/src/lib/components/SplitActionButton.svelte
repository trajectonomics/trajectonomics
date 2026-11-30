<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";

  let {
    label,
    icon = "plus",
    menuOpen = false,
    onPrimary,
    onToggleMenu,
  }: {
    label: string;
    icon?: IconName;
    menuOpen?: boolean;
    onPrimary: () => void;
    onToggleMenu: () => void;
  } = $props();
</script>

<!-- The Home split-FAB's pill, copied class for class so the two controls match. -->
<div
  class="inline-flex items-center rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xl overflow-hidden"
  style="box-shadow: 0 10px 24px -6px var(--hero-shadow);"
>
  <button
    type="button"
    onclick={onPrimary}
    class="flex items-center gap-1.5 pl-4 pr-3 py-3 text-sm font-bold active:bg-[var(--brand-deep)]"
  >
    <Icon name={icon} class="size-4" />
    <span>{label}</span>
  </button>
  <span class="w-px h-5 bg-[var(--brand-contrast)]/30"></span>
  <button
    type="button"
    onclick={onToggleMenu}
    class="px-3 py-3 active:bg-[var(--brand-deep)]"
    aria-label="More actions"
  >
    <Icon name="chevron-up" class="size-4 transition-transform {menuOpen ? 'rotate-180' : ''}" />
  </button>
</div>
