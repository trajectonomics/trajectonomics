<script lang="ts">
  import Icon from "./Icon.svelte";
  import { categoryIcon } from "$lib/categoryIcons";

  let {
    icon = "leaf",
    color = "#64748b",
    size = "md",
  }: { icon?: string; color?: string; size?: "xxs" | "xs" | "sm" | "md" | "lg" } = $props();

  const boxClass = $derived(
    size === "xxs"
      ? "size-4 rounded-full"
      : size === "xs"
        ? "size-5 rounded-full"
        : size === "sm"
          ? "size-8 rounded-full"
          : size === "lg"
            ? "size-12 rounded-full"
            : "size-10 rounded-full"
  );
  const iconClass = $derived(
    size === "xxs"
      ? "size-2.5"
      : size === "xs"
        ? "size-3"
        : size === "sm"
          ? "size-4"
          : size === "lg"
            ? "size-6"
            : "size-5"
  );
</script>

<div
  class="{boxClass} flex items-center justify-center shrink-0"
  style="background-color: {color}22; color: {color}; border: 1px solid {color}44;"
>
  <Icon name={categoryIcon(icon)} class={iconClass} />
</div>
