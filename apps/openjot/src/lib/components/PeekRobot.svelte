<script lang="ts">
  import { asset } from "$lib/assets";
  import { PEEK_BOB_LIFT, PEEK_WIDTH, peekDropAt } from "$lib/peek";

  // The robot leans over an edge. Purely decorative: it takes no taps and no focus.
  // `placement` picks the edge: `hero` is absolute inside a hero's bottom edge, `nav` is
  // fixed above the bottom navigation, which hides its lower body, and `top` is absolute
  // above a solid card's top edge (the card, drawn in front, hides its lower body).
  // `visible` buries part of the body behind the edge (the Compare head shows 40%).
  let {
    variant,
    placement = "hero",
    side = "right",
    width = PEEK_WIDTH,
    edgeOffset = 12,
    visible = 1,
    enter = "rise",
    leaving = false,
    exit = "drop",
  }: {
    variant: "info" | "work";
    placement?: "hero" | "nav" | "top";
    side?: "left" | "right";
    width?: number;
    edgeOffset?: number;
    visible?: number;
    enter?: "rise" | "pop";
    leaving?: boolean;
    exit?: "drop" | "fall";
  } = $props();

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
  // of it: `peekDropAt` is the picture's own transparent bottom margin plus the bob's lift,
  // and `visible` adds however much of the body stays buried behind a solid edge.
  const drop = $derived(peekDropAt(variant, width, visible));
  const offset = $derived(
    placement === "top"
      ? `bottom: calc(100% - ${drop}px);`
      : placement === "nav"
        ? `bottom: ${navHeight - drop}px;`
        : `bottom: ${-drop}px;`,
  );
</script>

<div
  class="pointer-events-none select-none {placement === 'nav'
    ? 'fixed z-20'
    : placement === 'top'
      ? 'absolute z-0'
      : 'absolute'}"
  style="{side}: {edgeOffset}px; width: {width}px; {offset} --peek-bob-lift: {PEEK_BOB_LIFT}px;"
  aria-hidden="true"
>
  <div
    class={leaving ? (exit === "fall" ? "peek-fall" : "peek-drop") : enter === "pop" ? "peek-pop" : "peek-rise"}
  >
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

  /* Pops up from behind the edge and overshoots a little (the budget robot moving home). */
  .peek-pop {
    animation: peek-pop 400ms ease-out both;
  }

  /* Drops out of sight behind the edge (the budget robot moving away). */
  .peek-drop {
    animation: peek-drop 300ms ease-in both;
  }

  /* Falls off an edge with a lean and a fade (the Compare head). */
  .peek-fall {
    animation: peek-fall 600ms ease-in both;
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

  @keyframes peek-pop {
    0% {
      transform: translateY(100%);
    }
    70% {
      transform: translateY(-6px);
    }
    100% {
      transform: translateY(0);
    }
  }

  @keyframes peek-drop {
    from {
      transform: translateY(0);
    }
    to {
      transform: translateY(100%);
    }
  }

  @keyframes peek-fall {
    from {
      transform: translateY(0) rotate(0deg);
      opacity: 1;
    }
    to {
      transform: translateY(120%) rotate(20deg);
      opacity: 0;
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
    .peek-pop,
    .peek-drop,
    .peek-fall,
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
