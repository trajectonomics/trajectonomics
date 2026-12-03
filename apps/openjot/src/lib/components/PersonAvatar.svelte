<script lang="ts">
  // One Person's disc: their photo when they have one, else their first letter, white
  // on the fixed colour for their id. The size is the small disc the Debts bar, its
  // cards and the record sheet use.
  import { photoSrc } from "$lib/photos";
  import { personColor, personInitial } from "$lib/personColor";

  let {
    name,
    id,
    photoPath = null,
    size = 32,
    class: className = "",
  }: {
    name: string;
    id: string;
    /** `photos/<id>.jpg`, or null for the coloured initial (ADR 0015). */
    photoPath?: string | null;
    /** The disc's width and height in pixels. */
    size?: number;
    class?: string;
  } = $props();

  const src = $derived(photoSrc(photoPath));
</script>

{#if src}
  <img
    {src}
    alt=""
    class="inline-block shrink-0 rounded-full object-cover {className}"
    style="width: {size}px; height: {size}px;"
    aria-hidden="true"
  />
{:else}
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
{/if}
