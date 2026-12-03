<script lang="ts">
  import { asset } from "$lib/assets";
  import { prefersReducedMotion } from "$lib/mascotTricks";
  import {
    HOME_PEEK_WIDTH,
    PEEK_BOB_LIFT,
    PEEK_WIDTH,
    homeMovingDrop,
    peekDropAt,
  } from "$lib/peek";

  // The robot leans over an edge. Purely decorative: it takes no taps and no focus.
  // `placement` picks how it sits: `hero` is absolute inside a hero's bottom edge, `nav` is
  // fixed above the bottom navigation, which hides its lower body, `top` is absolute above
  // a solid card's top edge (the card, drawn in front, hides its lower body), and `side`
  // leans in from a screen side, measured from the nearest positioned ancestor.
  // `variant="home"` is the Home hero's peek: a wider bust at rest, and the animated
  // full-body pull and scan poses with their legs behind the edge. `variant="side"` is the
  // side art, a bust cropped at the edge it leans from.
  // `enter`/`leaving` animate the robot arriving at or leaving its edge.
  let {
    variant,
    placement = "hero",
    side = "right",
    pose = "idle",
    flip = false,
    width,
    edgeOffset,
    enter = "rise",
    leaving = false,
    wave = false,
  }: {
    variant: "info" | "work" | "home" | "side";
    placement?: "hero" | "nav" | "top" | "side";
    side?: "left" | "right";
    pose?: "idle" | "scan" | "think";
    /** Mirror the art, for a peek on the right that faces into the screen. */
    flip?: boolean;
    /** The drawn width; defaults to the Home hero's 112, else `PEEK_WIDTH`. */
    width?: number;
    /** How far in from the chosen side edge; defaults to Home's 16, else 12. */
    edgeOffset?: number;
    enter?: "rise" | "pop";
    leaving?: boolean;
    /** Hold the waving pose (the launch greeting), on top of the idle 7s wave. */
    wave?: boolean;
  } = $props();

  const peekWidth = $derived(width ?? (variant === "home" ? HOME_PEEK_WIDTH : PEEK_WIDTH));
  const peekEdgeOffset = $derived(edgeOffset ?? (variant === "home" ? 16 : 12));

  const INFO_SRC = asset("/mascot/robot/peek-info.webp");
  const WAVE_SRC = asset("/mascot/robot/peek-wave.webp");
  const WORK_SRC = asset("/mascot/robot/peek-work.webp");
  const THINKING_SRC = asset("/mascot/robot/thinking.webp");
  const SCANNING_SRC = asset("/mascot/robot/scanning.webp");
  const SIDE_SRC = asset("/mascot/robot/side-wave.webp");

  // `info` and the idle Home peek swap to the waving pose for 1.6s every 7s; `work`
  // loops in CSS only, and the side art stays still.
  let waving = $state(false);

  const reducedMotion = $derived(prefersReducedMotion());

  $effect(() => {
    if (variant === "work" || variant === "side") return;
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

  // The animated WebPs have no still frame in the bundle, so reduced motion keeps the
  // Home peek's still bust and the pull and scan never replace it.
  const homeMoving = $derived(variant === "home" && !reducedMotion && pose !== "idle");

  const src = $derived.by(() => {
    const showingWave = waving || wave;
    if (variant === "side") return SIDE_SRC;
    if (variant === "home") {
      if (homeMoving) return pose === "scan" ? SCANNING_SRC : THINKING_SRC;
      return showingWave ? WAVE_SRC : INFO_SRC;
    }
    if (variant === "info") return showingWave ? WAVE_SRC : INFO_SRC;
    return WORK_SRC;
  });

  const containerClass = $derived(
    [
      "pointer-events-none select-none",
      placement === "nav"
        ? "fixed z-20"
        : placement === "side"
          ? "absolute z-20"
          : placement === "top"
            ? "absolute z-0"
            : variant === "home"
              ? "absolute z-10"
              : "absolute",
    ].join(" ")
  );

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
  // of it: `peekDropAt` is the picture's own transparent bottom margin plus the bob's lift.
  // The full-body Home poses are clipped below their upper body instead.
  // A side peek has no edge to meet; it centres itself on the nearest positioned
  // ancestor. side-wave.webp is 157x279, so its height follows from the drawn width.
  const sideHeight = $derived((peekWidth * 279) / 157);
  const drop = $derived.by(() => {
    if (variant === "side") return 0;
    if (variant === "home" && homeMoving) return homeMovingDrop(peekWidth);
    return peekDropAt(variant === "home" ? "info" : variant, peekWidth);
  });
  const offset = $derived(
    placement === "side"
      ? `top: 50%; margin-top: ${-sideHeight / 2}px;`
      : placement === "top"
        ? `bottom: calc(100% - ${drop}px);`
        : placement === "nav"
          ? `bottom: ${navHeight - drop}px;`
          : `bottom: ${-drop}px;`
  );
</script>

<div
  class={containerClass}
  style="{side}: {peekEdgeOffset}px; width: {peekWidth}px; {offset} --peek-bob-lift: {PEEK_BOB_LIFT}px;"
  aria-hidden="true"
>
  <div
    class={leaving
      ? "peek-drop"
      : enter === "pop"
        ? "peek-pop"
        : "peek-rise"}
  >
    {#if variant === "home"}
      <div class={homeMoving ? "" : "peek-bob"}>
        <div class={homeMoving ? "" : "peek-tilt"}>
          <img
            {src}
            alt=""
            draggable="false"
            class="block h-auto w-full {flip ? 'peek-flip' : ''}"
          />
        </div>
      </div>
    {:else if variant === "info"}
      <div class="peek-bob">
        <img {src} alt="" draggable="false" class="block h-auto w-full" />
      </div>
    {:else if variant === "side"}
      <img {src} alt="" draggable="false" class="block h-auto w-full {flip ? 'peek-flip' : ''}" />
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

  .peek-bob {
    transform-origin: 50% 100%;
    animation: peek-bob 2.4s ease-in-out infinite;
  }

  /* The Home peek's slow lean, under the bob. */
  .peek-tilt {
    transform-origin: 50% 100%;
    animation: peek-tilt 4.8s ease-in-out infinite;
  }

  .peek-flip {
    transform: scaleX(-1);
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

  @keyframes peek-tilt {
    0%,
    100% {
      transform: rotate(-1.2deg);
    }
    50% {
      transform: rotate(1.2deg);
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
    .peek-bob,
    .peek-tilt,
    .peek-sway,
    .peek-type {
      animation: none;
    }

    .peek-coin {
      display: none;
    }
  }
</style>
