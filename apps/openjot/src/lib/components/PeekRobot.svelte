<script lang="ts">
  import { asset } from "$lib/assets";
  import { PEEK_BOB_LIFT, peekDrop } from "$lib/peek";

  // The robot leans over an edge. Purely decorative: it takes no taps and no focus.
  // `placement` picks the edge: `hero` is absolute inside a hero's bottom edge, and
  // `nav` is fixed above the bottom navigation, which hides its lower body.
  let {
    variant,
    placement = "hero",
  }: { variant: "info" | "work"; placement?: "hero" | "nav" } = $props();

  const INFO_SRC = asset("/mascot/robot/peek-info.webp");
  const WAVE_SRC = asset("/mascot/robot/peek-wave.webp");
  const WORK_SRC = asset("/mascot/robot/peek-work.webp");

  // `info` swaps to the waving pose for 1.6s every 7s; `work` loops in CSS only.
  let waving = $state(false);

  $effect(() => {
    if (variant !== "info") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let waveOff: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      waving = true;
      waveOff = setTimeout(() => (waving = false), 1600);
    }, 7000);
    return () => {
      clearInterval(timer);
      clearTimeout(waveOff);
      waving = false;
    };
  });

  const src = $derived(variant === "info" ? (waving ? WAVE_SRC : INFO_SRC) : WORK_SRC);

  // The navigation's height, so the robot rises from behind its top edge on a phone
  // with or without a gesture bar. Measured, because the safe-area inset is in it.
  let navHeight = $state(0);

  $effect(() => {
    if (placement !== "nav") return;
    const nav = document.querySelector<HTMLElement>("[data-app-nav]");
    if (!nav) return;
    const measure = () => (navHeight = nav.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  });

  // The picture drops below the edge, so its body meets the edge instead of ending short
  // of it: `peekDrop` is the picture's own transparent bottom margin plus the bob's lift.
  const drop = $derived(peekDrop(variant));
  const offset = $derived(
    placement === "nav" ? `bottom: ${navHeight - drop}px;` : `bottom: ${-drop}px;`,
  );
</script>

<div
  class="pointer-events-none w-24 select-none {placement === 'nav'
    ? 'fixed right-3 z-20'
    : 'absolute right-3'}"
  style="{offset} --peek-bob-lift: {PEEK_BOB_LIFT}px;"
  aria-hidden="true"
>
  <div class="peek-rise">
    {#if variant === "info"}
      <div class="peek-bob">
        <img {src} alt="" draggable="false" class="block h-auto w-full" />
      </div>
    {:else}
      <div class="peek-sway">
        <div class="peek-type">
          <img {src} alt="" draggable="false" class="block h-auto w-full" />
          <span class="peek-coin"></span>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .peek-rise {
    animation: peek-rise 500ms ease-out both;
  }

  .peek-bob {
    transform-origin: 50% 100%;
    animation: peek-bob 2.4s ease-in-out infinite;
  }

  .peek-sway {
    animation: peek-sway 3s ease-in-out infinite;
  }

  .peek-type {
    position: relative;
    animation: peek-type 0.35s steps(2, end) infinite;
  }

  .peek-coin {
    position: absolute;
    right: 14px;
    bottom: 16px;
    width: 9px;
    height: 9px;
    border-radius: 9999px;
    background: var(--brand);
    opacity: 0;
    animation: peek-coin 2.5s ease-out infinite;
  }

  @keyframes peek-rise {
    from {
      transform: translateY(100%);
    }
    to {
      transform: translateY(0);
    }
  }

  @keyframes peek-bob {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      /* Only upward, by at most the lift `peekDrop` already hides behind the edge. */
      transform: translateY(calc(-1 * var(--peek-bob-lift)));
    }
  }

  @keyframes peek-sway {
    0%,
    100% {
      transform: translateX(-1.5px);
    }
    50% {
      transform: translateX(1.5px);
    }
  }

  @keyframes peek-type {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-2px);
    }
  }

  @keyframes peek-coin {
    0% {
      transform: translateY(0) scale(0.9);
      opacity: 0;
    }
    15% {
      opacity: 1;
    }
    70% {
      opacity: 1;
    }
    100% {
      transform: translateY(-26px) scale(1);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .peek-rise,
    .peek-bob,
    .peek-sway,
    .peek-type {
      animation: none;
    }

    .peek-coin {
      display: none;
    }
  }
</style>
