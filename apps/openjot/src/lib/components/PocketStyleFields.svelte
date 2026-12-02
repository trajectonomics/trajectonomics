<script lang="ts">
  // The icon grid and colour swatches a pocket picks from: the same choices and
  // the same look as the category editor, so a sub-wallet can match its category.
  import CategoryIcon from "./CategoryIcon.svelte";
  import { CAT_COLORS, CAT_ICONS } from "$lib/styleChoices";

  let {
    lang,
    icon = $bindable("wallet"),
    color = $bindable("#FF4D94"),
  }: {
    lang: "en" | "th";
    icon?: string;
    color?: string;
  } = $props();
</script>

<div class="space-y-2.5">
  <div class="space-y-1.5">
    <div class="text-[11px] font-semibold text-[var(--text-muted)]">
      {lang === "th" ? "เลือกสี" : "Pick color"}
    </div>
    <div class="flex flex-wrap items-center gap-2.5">
      {#each CAT_COLORS as hex}
        <button
          type="button"
          data-pocket-color={hex}
          onclick={() => (color = hex)}
          aria-label="Color {hex}"
          class="size-7 rounded-full transition-transform {color === hex
            ? 'ring-2 ring-[var(--text-primary)] scale-110'
            : 'opacity-75'}"
          style="background-color: {hex};"
        ></button>
      {/each}
    </div>
  </div>

  <div class="space-y-1.5">
    <div class="text-[11px] font-semibold text-[var(--text-muted)]">
      {lang === "th" ? "เลือกไอคอน" : "Pick icon"}
    </div>
    <div class="grid grid-cols-6 gap-2">
      {#each CAT_ICONS as choice}
        <button
          type="button"
          data-pocket-icon={choice}
          onclick={() => (icon = choice)}
          aria-label="Icon {choice}"
          class="p-1.5 rounded-xl flex items-center justify-center transition-all {icon === choice
            ? 'bg-[var(--brand-soft)] ring-2 ring-[var(--brand)] scale-105'
            : 'bg-[var(--bg-input)] border border-[var(--border-subtle)]'}"
        >
          <CategoryIcon icon={choice} color={color} size="sm" />
        </button>
      {/each}
    </div>
  </div>
</div>
