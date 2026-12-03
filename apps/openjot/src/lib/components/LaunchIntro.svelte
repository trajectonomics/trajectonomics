<script module lang="ts">
  /**
   * The launch animation is a cold start's greeting, so it is skipped when the person
   * asked for less motion and when a test or screenshot run sets the escape hatch.
   * `localStorage` uses the `openjot_` prefix for a new key (AGENTS.md rule 6).
   */
  export function launchIntroSkipped(): boolean {
    if (typeof window === "undefined") return true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
    try {
      return window.localStorage.getItem("openjot_skip_intro") === "1";
    } catch {
      return false;
    }
  }

  /** Hide the static first paint in app.html now that the real overlay is on screen. */
  function removeStaticPaint() {
    if (typeof document === "undefined") return;
    document.documentElement.removeAttribute("data-launch");
    document.getElementById("launch-paint")?.remove();
  }
</script>

<script lang="ts">
  // One continuous shot: the splash is Home's hero stretched to the full screen, it shrinks
  // to the hero's rectangle while Home rises underneath, and the robot walks (or pops) to
  // the spot the real PeekRobot takes over. `launchPlan.ts` owns every number; this file
  // only paints the frame it returns.
  import { onMount } from "svelte";
  import { asset } from "$lib/assets";
  import MooMascot from "$lib/components/MooMascot.svelte";
  import type { Expression } from "$lib/robotFace";
  import {
    POP_DONE_MS,
    WALK_DONE_MS,
    launchFrame,
    pictureHeight,
    type LaunchFrame,
    type LaunchGeometry,
    type LaunchVariant,
  } from "$lib/launchPlan";

  let {
    variant,
    geometry,
    onDone,
    onFrame,
  }: {
    /** `boot` keeps the pre-walk intro for a launch that opens the welcome tour. */
    variant: LaunchVariant | "boot";
    geometry: () => LaunchGeometry;
    onDone: () => void;
    /** Every painted frame, so the page can rise its Home content in step. */
    onFrame?: (frame: LaunchFrame) => void;
  } = $props();

  const WALK_SRC = asset("/mascot/robot/walk.webp");
  const PEEK_INFO_SRC = asset("/mascot/robot/peek-info.webp");

  let frame = $state<LaunchFrame | null>(null);
  let bootExpression = $state<Expression>("off");
  let bootRocking = $state(false);
  let bootExiting = $state(false);

  // A tap anywhere jumps to the end state and finishes at once.
  let skipIntro = () => {};

  onMount(() => {
    if (variant === "boot") {
      // A first-run launch keeps today's greeting: the robot lands, switches on, blinks,
      // rocks, and the overlay leaves before the welcome tour takes over (PR 2 changes
      // this). Nothing about Home's content is touched.
      removeStaticPaint();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        onDone();
      };
      const timers = [
        setTimeout(() => (bootExpression = "boot"), 350),
        setTimeout(() => (bootExpression = "blink"), 650),
        setTimeout(() => {
          bootExpression = "happy";
          bootRocking = true;
        }, 770),
        setTimeout(() => (bootExiting = true), 1170),
        setTimeout(finish, 1470),
      ];
      return () => {
        for (const timer of timers) clearTimeout(timer);
      };
    }

    let disposed = false;
    let finished = false;
    let raf = 0;
    const start = performance.now();
    let geo = geometry();
    const measure = () => {
      geo = geometry();
    };
    window.addEventListener("resize", measure);

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      // A tap can finish before the first frame removed the static paint.
      removeStaticPaint();
      onDone();
    };

    const apply = (next: LaunchFrame) => {
      frame = next;
      onFrame?.(next);
    };

    apply(launchFrame(variant, 0, geo));

    // The static paint is the same hero at t=0. It stays one frame, until this overlay has
    // painted, so removing it can never leave an empty screen.
    let paintRemoved = false;
    const tick = (now: number) => {
      if (disposed || finished) return;
      const next = launchFrame(variant, now - start, geo);
      apply(next);
      if (!paintRemoved) {
        paintRemoved = true;
        removeStaticPaint();
      }
      if (next.done) {
        finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    skipIntro = () => {
      apply(launchFrame(variant, variant === "walk" ? WALK_DONE_MS : POP_DONE_MS, geo));
      finish();
    };

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
    };
  });

  /** How much of the picture is behind the overlay hero's bottom edge, px. */
  function clipInset(f: LaunchFrame): number {
    if (!f.clipped) return 0;
    const heroBottom = f.hero.top + f.hero.height;
    return Math.min(pictureHeight(f.picture, f.width), Math.max(0, f.feet - f.lift - heroBottom));
  }
</script>

{#if variant === "boot"}
  <div
    class="launch-overlay fixed inset-0 z-[80] flex items-center justify-center overflow-hidden {bootExiting
      ? 'launch-exit'
      : ''}"
    style="background: linear-gradient(180deg, var(--hero-from), var(--hero-to));"
    aria-hidden="true"
  >
    <div class="launch-drop {bootRocking ? 'launch-rock' : ''}">
      <MooMascot mood="idle" size="lg" interactive={false} alt="" expression={bootExpression} />
    </div>
  </div>
{:else if frame}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="launch-overlay launch-stage pointer-events-auto fixed inset-0 z-[80] overflow-hidden"
    style="touch-action: none;"
    aria-hidden="true"
    onclick={() => skipIntro()}
  >
    <div
      class="launch-hero pointer-events-none absolute overflow-hidden"
      style="opacity: {frame.overlayOpacity}; top: {frame.hero.top}px; left: {frame.hero.left}px; width: {frame.hero.width}px; height: {frame.hero
        .height}px; background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; border-radius: 0 0 28px 28px;"
    >
      <svg
        class="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 360 228"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <path
          d="M0 150 C90 118 150 176 230 146 C290 126 330 160 360 140 L360 228 L0 228 Z"
          fill="#ffffff"
          opacity="0.2"
        />
        <path
          d="M0 184 C100 158 170 206 250 178 C300 160 330 186 360 172 L360 228 L0 228 Z"
          fill="#ffffff"
          opacity="0.34"
        />
      </svg>
    </div>

    <!-- Only the hero shape fades (to show the real hero's copy under it). The robot never
         fades: it steps down behind the edge in full view, and the real PeekRobot rises from
         the same spot, so it never just vanishes and reappears. -->
    <div
      class="launch-robot pointer-events-none absolute"
      style="left: {frame.x}px; top: {frame.feet - frame.lift}px; width: {frame.width}px; transform: translate(-50%, -100%); clip-path: inset(0 0 {clipInset(
        frame
      )}px 0);"
    >
      <div
        class="launch-pose"
        style="transform: scale({frame.sx}, {frame.sy});"
      >
        {#if frame.picture === "stand"}
          <MooMascot
            mood="idle"
            size="lg"
            interactive={false}
            alt=""
            expression={frame.expression}
          />
        {:else}
          <img
            src={frame.picture === "walk" ? WALK_SRC : PEEK_INFO_SRC}
            alt=""
            draggable="false"
            class="block h-auto w-full select-none"
            style="transform: scaleX({frame.mirror ? -1 : 1});"
          />
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .launch-stage {
    /* The stage owns the tap; nothing inside it needs the pointer. */
    -webkit-tap-highlight-color: transparent;
  }

  .launch-robot,
  .launch-pose {
    transform-origin: 50% 100%;
    will-change: transform;
  }

  .launch-drop {
    animation: launch-drop 350ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes launch-drop {
    0% {
      transform: translateY(-40px);
    }
    70% {
      transform: translateY(3px);
    }
    100% {
      transform: translateY(0);
    }
  }

  .launch-rock {
    animation: launch-rock 400ms ease-in-out both;
  }

  @keyframes launch-rock {
    0%,
    100% {
      transform: rotate(0deg);
    }
    25% {
      transform: rotate(-6deg);
    }
    75% {
      transform: rotate(6deg);
    }
  }

  .launch-exit {
    animation: launch-exit 300ms ease-in both;
  }

  @keyframes launch-exit {
    from {
      transform: translateY(0);
      opacity: 1;
    }
    to {
      transform: translateY(-24px);
      opacity: 0;
    }
  }

  /* The overlay is not mounted under reduced motion (launchIntroSkipped), and
     this keeps the boot variant still if it is ever mounted by another path. */
  @media (prefers-reduced-motion: reduce) {
    .launch-drop,
    .launch-rock,
    .launch-exit {
      animation: none;
    }
  }
</style>
