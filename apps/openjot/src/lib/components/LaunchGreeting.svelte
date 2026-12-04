<script lang="ts">
  // The hello after the launch: a white pill beside the Home peek, on its inner side so it
  // never runs off the screen, about 62px above the hero's bottom edge so the month
  // controls stay clear. The page owns how long it stays and hides it on a tap or scroll;
  // this component only draws it. Decoration with words, so `role="status"` lets TalkBack
  // read it once.
  let { line, sub, side }: { line: string; sub: string; side: "left" | "right" } = $props();
</script>

<div
  class="pointer-events-none absolute bottom-[62px] z-20 {side === 'left'
    ? 'left-[136px] right-4'
    : 'left-4 right-[136px]'}"
  role="status"
>
  <div class="launch-greeting relative mx-auto w-fit max-w-[184px] rounded-2xl bg-white px-3 py-2 text-left shadow-lg">
    <p class="text-[13px] font-bold leading-snug text-[#18181b]">{line}</p>
    <p class="text-[11px] leading-snug text-[var(--brand-text)]">{sub}</p>
    <!-- The tail points back at the robot: its left edge for a left peek, its right for
         the left-hand layout. -->
    <span
      class="absolute -bottom-1 size-2.5 rotate-45 bg-white {side === 'left' ? '-left-1' : '-right-1'}"
      aria-hidden="true"
    ></span>
  </div>
</div>

<style>
  .launch-greeting {
    animation: launch-greeting-pop 260ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
    transform-origin: 50% 100%;
  }

  @keyframes launch-greeting-pop {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.9);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .launch-greeting {
      animation: none;
    }
  }
</style>
