<script lang="ts">
  import { asset } from "$lib/assets";
  import { activeMascot } from "$lib/themeStore";
  import RobotFace from "$lib/components/RobotFace.svelte";
  import type { Expression } from "$lib/robotFace";
  import { nextBlinkDelayMs, nextGlance, nextGlanceDelayMs } from "$lib/robotFace";
  import {
    prefersReducedMotion,
    trickAnimationClass,
    type TrickName,
  } from "$lib/mascotTricks";

  // "scan" is a slip scan in progress, "think" is a pull waiting to become a scan: both
  // play the robot's own animated WebP (a moving picture is not a face on top of a pose).
  export type MascotMood = "idle" | "scan" | "happy" | "think";

  let {
    mood = "idle",
    size = "md",
    interactive = true,
    alt = "OpenJot mascot",
    onTap,
    expression = "neutral",
    trick = null,
    onTrickEnd,
    ambient = false,
  }: {
    mood?: MascotMood;
    size?: "sm" | "md" | "hero" | "lg";
    interactive?: boolean;
    alt?: string;
    onTap?: () => void;
    /** The robot's face; ignored while Moo is showing. */
    expression?: Expression;
    /** A move from mascotTricks.ts, played on the robot's wrapper. */
    trick?: TrickName | null;
    /** Fired when the move's animation ends, so the caller can clear it. */
    onTrickEnd?: () => void;
    /** Blink and glance on their own while the robot is idle and visible. */
    ambient?: boolean;
  } = $props();

  let popping = $state(false);
  let fallback = $state(false);
  let ambientExpression = $state<Expression | null>(null);

  // The Mascot setting shows either the brand's cream robot or Moo. The robot poses are
  // copied from apps/site/public/mascot/ (the Site's mascot renders) into
  // static/mascot/robot/ so the offline app bundles them. Only full-body poses: the Site's
  // `hello` and `peek` lean over an edge and look cut off on their own. Idle `wave-blank`
  // is `wave` with the baked eyes removed: the face is drawn live on top of it.
  const robot = $derived($activeMascot === "robot");
  const robotIdle = $derived(robot && mood === "idle" && !fallback);
  // Reduced motion keeps the still pose: the animated WebPs move on their own, and there is
  // no still frame of them in the bundle.
  const reducedMotion = $derived(prefersReducedMotion());
  const robotMoving = $derived(
    robot && !reducedMotion && !fallback && (mood === "scan" || mood === "think")
  );

  const src = $derived.by(() => {
    if (fallback) return asset("/app-icon.png");
    if (robot) {
      if (mood === "scan") {
        return asset(reducedMotion ? "/mascot/robot/open.webp" : "/mascot/robot/scanning.webp");
      }
      if (mood === "think") {
        return asset(reducedMotion ? "/mascot/robot/open.webp" : "/mascot/robot/thinking.webp");
      }
      if (mood === "happy") return asset("/mascot/robot/same.webp");
      return asset("/mascot/robot/wave-blank.webp");
    }
    // Moo has no thinking pose, so the pull shows its scan pose.
    if (mood === "scan" || mood === "think") return asset("/mascot/mascot-scan.webp");
    if (mood === "happy") return asset("/mascot/mascot-happy.webp");
    return asset("/mascot/mascot-idle.webp");
  });

  const sizeClass = $derived(
    size === "sm"
      ? "size-14"
      : size === "hero"
        ? "size-36"
        : size === "lg"
          ? "size-40"
          : "size-20"
  );

  // A trick belongs to the robot; Moo keeps its own tap pop and poses. The animated scan
  // and think pictures already move, so no trick is layered on them.
  const moveClass = $derived(robot && !robotMoving ? trickAnimationClass(trick) : null);
  const strolling = $derived(robot && trick === "stroll" && !robotMoving);
  const face = $derived(
    expression !== "neutral" || trick ? expression : (ambientExpression ?? expression)
  );

  $effect(() => {
    const live = ambient && robotIdle && !prefersReducedMotion();
    if (!live) {
      ambientExpression = null;
      return;
    }
    let disposed = false;
    let blinkTimer: ReturnType<typeof setTimeout>;
    let glanceTimer: ReturnType<typeof setTimeout>;
    let blinkReset: ReturnType<typeof setTimeout>;
    let glanceReset: ReturnType<typeof setTimeout>;

    const scheduleBlink = () => {
      blinkTimer = setTimeout(() => {
        if (disposed) return;
        if (document.visibilityState === "visible" && !trick) {
          ambientExpression = "blink";
          blinkReset = setTimeout(() => {
            if (!disposed) ambientExpression = null;
          }, 130);
        }
        scheduleBlink();
      }, nextBlinkDelayMs(Math.random));
    };
    const scheduleGlance = () => {
      glanceTimer = setTimeout(() => {
        if (disposed) return;
        if (document.visibilityState === "visible" && !trick) {
          ambientExpression = nextGlance(Math.random);
          glanceReset = setTimeout(() => {
            if (!disposed) ambientExpression = null;
          }, 900);
        }
        scheduleGlance();
      }, nextGlanceDelayMs(Math.random));
    };
    scheduleBlink();
    scheduleGlance();

    return () => {
      disposed = true;
      clearTimeout(blinkTimer);
      clearTimeout(glanceTimer);
      clearTimeout(blinkReset);
      clearTimeout(glanceReset);
      ambientExpression = null;
    };
  });

  function handleTap() {
    if (!interactive) return;
    // Moo, and a robot with no tap handler (Info, onboarding), answer a tap with the pop;
    // on Home the robot answers through its tricks instead.
    if (!robot || !onTap) {
      popping = false;
      requestAnimationFrame(() => {
        popping = true;
      });
      setTimeout(() => (popping = false), 550);
    }
    onTap?.();
  }

  function handleAnimationEnd(event: AnimationEvent) {
    // Ignore animations inside the face (the boot eyes) bubbling up.
    if (event.target !== event.currentTarget || !moveClass) return;
    onTrickEnd?.();
  }
</script>

{#if interactive}
  <button
    type="button"
    onclick={handleTap}
    aria-label={alt}
    class="relative shrink-0 bg-transparent p-0 border-0 active:scale-95 transition-transform {sizeClass} {popping
      ? 'animate-moo-pop'
      : ''} {strolling ? 'pointer-events-none' : ''}"
  >
    <div class="relative size-full {moveClass ?? ''}" onanimationend={handleAnimationEnd}>
      <img
        {src}
        {alt}
        onerror={() => (fallback = true)}
        class="size-full object-contain select-none pointer-events-none"
      />
      {#if robotIdle}
        <RobotFace expression={face} />
      {/if}
    </div>
  </button>
{:else}
  <div class="relative shrink-0 {sizeClass}">
    <div class="relative size-full {moveClass ?? ''}" onanimationend={handleAnimationEnd}>
      <img
        {src}
        {alt}
        onerror={() => (fallback = true)}
        class="size-full object-contain select-none pointer-events-none"
      />
      {#if robotIdle}
        <RobotFace expression={face} />
      {/if}
    </div>
  </div>
{/if}
