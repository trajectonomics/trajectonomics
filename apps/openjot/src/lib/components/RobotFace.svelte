<script lang="ts">
  // Two glowing orange eyes drawn over the eyeless copy of the robot's idle pose.
  // The image and this SVG share the 239×340 box, so the eyes land exactly where
  // wave.webp's baked ones were. Every expression is a group that fades in and
  // out; the visor itself is part of the image.
  import type { Expression } from "$lib/robotFace";

  let { expression = "neutral" }: { expression?: Expression } = $props();

  const EYE_FILL = "#ff8a1f";

  const roundEyes = $derived(expression === "neutral" || expression === "lookLeft" || expression === "lookRight");
  const glanceShift = $derived(expression === "lookLeft" ? -7 : expression === "lookRight" ? 7 : 0);
</script>

<svg
  class="pointer-events-none absolute inset-0 size-full overflow-visible"
  viewBox="0 0 239 340"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  aria-hidden="true"
  focusable="false"
>
  <g style="filter: drop-shadow(0 0 3px #ff8a1f);">
    <!-- neutral, and the two glances: the same eyes, slid 7px either way -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {roundEyes ? 1 : 0}; transform: translateX({glanceShift}px);"
    >
      <circle cx="102" cy="119" r="10" fill={EYE_FILL} />
      <circle cx="172.5" cy="119" r="10" fill={EYE_FILL} />
    </g>

    <!-- blink: the same circles, flattened for 120ms -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'blink' ? 1 : 0};"
    >
      <ellipse cx="102" cy="119" rx="10" ry="1.2" fill={EYE_FILL} />
      <ellipse cx="172.5" cy="119" rx="10" ry="1.2" fill={EYE_FILL} />
    </g>

    <!-- happy: two upward arcs -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'happy' ? 1 : 0};"
      stroke={EYE_FILL}
      stroke-width="5"
      stroke-linecap="round"
    >
      <path d="M91 123 Q102 108 113 123" />
      <path d="M161.5 123 Q172.5 108 183.5 123" />
    </g>

    <!-- surprised: wider eyes with a dark pupil hole -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'surprised' ? 1 : 0};"
    >
      <circle cx="102" cy="119" r="12" fill={EYE_FILL} />
      <circle cx="172.5" cy="119" r="12" fill={EYE_FILL} />
      <circle cx="102" cy="119" r="4" fill="#0b0b10" />
      <circle cx="172.5" cy="119" r="4" fill="#0b0b10" />
    </g>

    <!-- wink: the left eye stays round, the right becomes an arc -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'wink' ? 1 : 0};"
    >
      <circle cx="102" cy="119" r="10" fill={EYE_FILL} />
      <path
        d="M161.5 123 Q172.5 108 183.5 123"
        stroke={EYE_FILL}
        stroke-width="5"
        stroke-linecap="round"
      />
    </g>

    <!-- love: two small hearts -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'love' ? 1 : 0};"
    >
      <g transform="translate(102 121)">
        <path
          d="M0 5 C-1.5 3.5 -8 0.5 -8 -4 C-8 -8 -3 -9.5 0 -5.5 C3 -9.5 8 -8 8 -4 C8 0.5 1.5 3.5 0 5 Z"
          fill={EYE_FILL}
        />
      </g>
      <g transform="translate(172.5 121)">
        <path
          d="M0 5 C-1.5 3.5 -8 0.5 -8 -4 C-8 -8 -3 -9.5 0 -5.5 C3 -9.5 8 -8 8 -4 C8 0.5 1.5 3.5 0 5 Z"
          fill={EYE_FILL}
        />
      </g>
    </g>

    <!-- sleepy: short horizontal lines -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'sleepy' ? 1 : 0};"
      stroke={EYE_FILL}
      stroke-width="4"
      stroke-linecap="round"
    >
      <path d="M94 119 H110" />
      <path d="M164.5 119 H180.5" />
    </g>

    <!-- boot: thin lines grow into the round eyes -->
    <g
      class="transition duration-150 ease-out motion-reduce:transition-none"
      style="opacity: {expression === 'boot' ? 1 : 0};"
    >
      <g class={expression === "boot" ? "robot-boot-eye" : ""} style="transform-origin: 102px 119px;">
        <circle cx="102" cy="119" r="10" fill={EYE_FILL} />
      </g>
      <g
        class={expression === "boot" ? "robot-boot-eye" : ""}
        style="transform-origin: 172.5px 119px;"
      >
        <circle cx="172.5" cy="119" r="10" fill={EYE_FILL} />
      </g>
    </g>
  </g>
</svg>

<style>
  .robot-boot-eye {
    transform-box: view-box;
    animation: robot-eye-boot 300ms ease-out both;
  }

  @keyframes robot-eye-boot {
    from {
      transform: scaleY(0.1);
    }
    to {
      transform: scaleY(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .robot-boot-eye {
      animation: none;
    }
  }
</style>
