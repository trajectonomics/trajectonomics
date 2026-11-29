<script lang="ts">
  import "@fontsource/noto-sans-thai/400.css";
  import "@fontsource/noto-sans-thai/500.css";
  import "@fontsource/noto-sans-thai/600.css";
  import "@fontsource/noto-sans-thai/700.css";
  import "../app.css";

  let { children } = $props();

  // The Demo build is a preview with synthetic data: it must never be indexed (ADR 0007).
  const demo = __OPENJOT_DEMO__;
</script>

<svelte:head>
  {#if demo}
    <meta name="robots" content="noindex" />
  {/if}
</svelte:head>

{@render children()}
