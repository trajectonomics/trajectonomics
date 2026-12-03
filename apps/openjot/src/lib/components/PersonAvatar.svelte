<script lang="ts">
  // One Person's disc: their first letter, white on the fixed colour for their id.
  // The size is the small disc the Debts bar, its cards and the record sheet use.
  import { personColor, personInitial } from "$lib/personColor";

  let {
    name,
    id,
    size = 32,
    class: className = "",
  }: {
    name: string;
    id: string;
    /** The disc's width and height in pixels. */
    size?: number;
    class?: string;
  } = $props();
</script>

<span
  class="inline-flex shrink-0 items-center justify-center rounded-full font-extrabold leading-none text-white {className}"
  style="width: {size}px; height: {size}px; background-color: {personColor(id)}; font-size: {Math.max(
    11,
    Math.round(size * 0.42),
  )}px;"
  aria-hidden="true"
>
  {personInitial(name)}
</span>
