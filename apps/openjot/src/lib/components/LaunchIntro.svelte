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
</script>

<script lang="ts">
  // The robot lands, its visor switches on, it blinks once, then it rocks a hello
  // before the overlay leaves. The timings are one short sequence, not a data wait:
  // Home renders underneath from the first frame.
  import { onMount } from "svelte";
  import MooMascot from "$lib/components/MooMascot.svelte";
  import type { Expression } from "$lib/robotFace";

  let { onDone }: { onDone: () => void } = $props();

  let expression = $state<Expression>("off");
  let rocking = $state(false);
  let exiting = $state(false);

  onMount(() => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onDone();
    };
    const timers = [
      setTimeout(() => (expression = "boot"), 350),
      setTimeout(() => (expression = "blink"), 650),
      setTimeout(() => {
        expression = "happy";
        rocking = true;
      }, 770),
      setTimeout(() => (exiting = true), 1170),
      setTimeout(finish, 1470),
    ];
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  });
</script>

<div
  class="launch-overlay fixed inset-0 z-[80] flex items-center justify-center overflow-hidden {exiting
    ? 'launch-exit'
    : ''}"
  style="background: linear-gradient(180deg, var(--hero-from), var(--hero-to));"
  aria-hidden="true"
>
  <div class="launch-drop {rocking ? 'launch-rock' : ''}">
    <MooMascot mood="idle" size="lg" interactive={false} alt="" {expression} />
  </div>
</div>

<style>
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
     this keeps the component still if it is ever mounted by another path. */
  @media (prefers-reduced-motion: reduce) {
    .launch-drop,
    .launch-rock,
    .launch-exit {
      animation: none;
    }
  }
</style>
