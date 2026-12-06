<script lang="ts">
  // First-run welcome tour: a few swipeable steps with the robot on a hero band that stays
  // on every page, light setup that writes through the existing settings/theme/hand
  // handlers, and an optional gallery permission prompt. Skippable at every step.
  //
  // The band is outside the sliding track, so it never slides; the robot on it is one
  // companion for the whole tour, painted from `onboardingStage.ts`'s pure frames. On a
  // first run the band starts as the launch's splash and hands over to the Home walk when
  // the tour finishes.
  import { onMount, tick, untrack } from "svelte";
  import { asset } from "$lib/assets";
  import Icon from "./Icon.svelte";
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";
  import RobotFace from "./RobotFace.svelte";
  import { hasAndroidBridge } from "$lib/api";
  import { FIRST_SCAN_MONTHS } from "$lib/firstScan";
  import { greetingName } from "$lib/platformAccount";
  import { track } from "$lib/analytics";
  import { t, type I18nKey } from "$lib/i18n";
  import type { AppTheme, HandMode } from "$lib/theme";
  import { prefersReducedMotion } from "$lib/mascotTricks";
  import {
    STAGE_WALK_MS,
    bandHeight,
    robotBox,
    stageStart,
    stepWalkFrame,
    type StageStart,
    type StageStep,
    type StageWalkFrame,
    type StageWalkStart,
    type WalkDirection,
  } from "$lib/onboardingStage";
  import type { AppSettings } from "$lib/types";

  let {
    settings,
    theme,
    hand,
    initialLanguage,
    replay = false,
    shareStats = false,
    displayName = "",
    accountName = "",
    introPending = false,
    finishWalk = false,
    onChangeTheme,
    onChangeHand,
    onChangeDisplayName,
    onChangeShareStats,
    onSaveSettings,
    onFinish,
    backHandler = $bindable<(() => void) | null>(null),
  }: {
    settings: AppSettings;
    theme: AppTheme;
    hand: HandMode;
    /** Language to show first (the device language on a first run). */
    initialLanguage: "en" | "th";
    /** Opened again from Info rather than on a first run. */
    replay?: boolean;
    /** Anonymous usage stats switch (opt-in, off by default), chosen on the "stats" step. */
    shareStats?: boolean;
    /** The person's name, typed on the "setup" step; the "done" step greets them with it. */
    displayName?: string;
    /** The signed-in account's name: the done step's fallback while no name is typed. */
    accountName?: string;
    /** The first-run launch is still playing: the band waits for it, then the page fades in. */
    introPending?: boolean;
    /** A first-run finish hands the band to the walk into Home instead of closing at once. */
    finishWalk?: boolean;
    onChangeTheme: (next: AppTheme) => void;
    onChangeHand: (next: HandMode) => void;
    /** Saves the name as it is typed, so the greeting and Info agree. */
    onChangeDisplayName: (next: string) => void;
    onChangeShareStats: (on: boolean) => void;
    onSaveSettings: (next: AppSettings) => Promise<void>;
    /** Called once at the end; the band's start when the first run walks into Home, else null. */
    onFinish: (start: StageStart | null) => void;
    /** Set by this component: what the Android back button should do. */
    backHandler?: (() => void) | null;
  } = $props();

  const STEPS: readonly StageStep[] = ["welcome", "private", "stats", "scan", "setup", "habits", "permission", "done"];
  const LAST = STEPS.length - 1;
  const SWIPE_MIN = 48;
  const PRIVATE_POINTS: ReadonlyArray<{ name: IconName; key: I18nKey }> = [
    { name: "user-x", key: "onbPrivatePoint1" },
    { name: "wifi-off", key: "onbPrivatePoint2" },
    { name: "download", key: "onbPrivatePoint3" },
  ];
  // What the usage stats send (two rows, ticked) and the promise of what they never send:
  // a separate row below a divider, with a shield instead of a cross, so it does not read
  // as an unticked option (#1291).
  const STATS_ROWS: ReadonlyArray<{ icon: IconName; promise: boolean; key: I18nKey }> = [
    { icon: "check", promise: false, key: "onbStatsYes1" },
    { icon: "check", promise: false, key: "onbStatsYes2" },
    { icon: "shield-check", promise: true, key: "onbStatsNo" },
  ];
  const SCAN_POINTS: ReadonlyArray<{ name: IconName; key: I18nKey }> = [
    { name: "arrow-down", key: "onbScanPoint1" },
    { name: "plus", key: "onbScanPoint2" },
  ];

  const STAND_SRC = asset("/mascot/robot/wave-blank.webp");
  const WALK_SRC = asset("/mascot/robot/walk.webp");
  const SCAN_SRC = asset("/mascot/robot/scanning.webp");
  const HAPPY_SRC = asset("/mascot/robot/same.webp");
  // The scan pose is an animated WebP: reduced motion draws the still open pose instead, the
  // way MooMascot does (AGENTS.md rule 7).
  const OPEN_SRC = asset("/mascot/robot/open.webp");
  const reducedMotion = $derived(prefersReducedMotion());

  let step = $state(0);
  let monthStart = $state(untrack(() => settings.monthStartDay));
  let lang = $state<"en" | "th">(untrack(() => initialLanguage));
  let personName = $state(untrack(() => displayName));
  let galleryGranted = $state(false);
  const onAndroid = hasAndroidBridge();
  let headings: (HTMLElement | null)[] = $state([]);
  let monthTimer: ReturnType<typeof setTimeout> | null = null;
  let saveChain: Promise<void> = Promise.resolve();
  let closing = false;
  // The first-run finish fades the page out before the band becomes Home's hero.
  let leaving = $state(false);

  // The band's own geometry. The viewport is read before the first paint (the app is a
  // client-only SPA), and the top bar is measured so the short steps' robot fits under it.
  let viewportH = $state(window.innerHeight);
  let topBarH = $state(0);
  let topBarEl = $state<HTMLDivElement | null>(null);

  // The step change's walk, one at a time: a new change cancels this one and starts from
  // the page it left, so two walks never stack. A first-run finish that lands mid-walk waits
  // for it to finish, so the band never jumps.
  let walkState = $state<{
    from: number;
    to: number;
    direction: WalkDirection;
    start: number;
    /** The interrupted frame's numbers when this walk replaced another one mid-flight. */
    restart: StageWalkStart | null;
  } | null>(null);
  let walkFrame = $state<StageWalkFrame | null>(null);
  let walkRaf = 0;
  let walkEndHooks: (() => void)[] = [];

  const stage = (): { viewport: { w: number; h: number }; topBarH: number } => ({
    viewport: { w: window.innerWidth, h: viewportH },
    topBarH,
  });

  // Between walks the companion sits in the step's rest pose; the derived frame is the same
  // function at the end of a walk, so a resize keeps matching the band.
  const restFrame = $derived(
    stepWalkFrame(STAGE_WALK_MS, STEPS[step], STEPS[step], "forward", stage())
  );
  const frame = $derived(walkFrame ?? restFrame);
  // The top bar and the page fade in after a first-run launch, and out on the way to Home.
  const pageOpacity = $derived(introPending || leaving ? 0 : 1);
  const pageTransition = $derived(`opacity ${leaving ? 250 : 450}ms ease-out`);

  function stopWalk() {
    if (walkRaf) cancelAnimationFrame(walkRaf);
    walkRaf = 0;
    walkState = null;
    walkFrame = null;
    settleWalk();
  }

  /** Resolves when the step walk in flight has finished (or at once when none is). */
  function whenWalkEnds(): Promise<void> {
    if (!walkState) return Promise.resolve();
    return new Promise((resolve) => walkEndHooks.push(resolve));
  }

  function settleWalk() {
    const hooks = walkEndHooks;
    walkEndHooks = [];
    for (const resolve of hooks) resolve();
  }

  function startStepWalk(from: number, to: number) {
    // A second change inside a walk continues from the frame on screen, so the band and the
    // robot keep their place instead of snapping back to the step's rest.
    const restart = walkFrame;
    stopWalk();
    if (prefersReducedMotion()) return;
    const direction: WalkDirection = to > from ? "forward" : "back";
    walkState = { from, to, direction, start: performance.now(), restart };
    walkFrame = stepWalkFrame(0, STEPS[from], STEPS[to], direction, stage(), restart ?? undefined);
    walkRaf = requestAnimationFrame(tickWalk);
  }

  function tickWalk(now: number) {
    const state = walkState;
    if (!state) return;
    const next = stepWalkFrame(
      now - state.start,
      STEPS[state.from],
      STEPS[state.to],
      state.direction,
      stage(),
      state.restart ?? undefined
    );
    walkFrame = next;
    if (next.done) {
      stopWalk();
      return;
    }
    walkRaf = requestAnimationFrame(tickWalk);
  }

  // Swipe tracking
  let dragStart: { x: number; y: number; id: number } | null = null;
  let dragX = $state(0);
  let dragging = $state(false);
  let suppressClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | null = null;

  const tr = (key: I18nKey, vars: Record<string, number | string> = {}) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => String(v)), t(lang, key));

  /** The name the greeting uses: the typed name, else the account's, normalized. */
  const namedGreeting = $derived(greetingName(personName, accountName || null));

  function save(patch: Partial<AppSettings>) {
    // Serialize writes and build each one from the latest saved settings, so a
    // slow save can't land after (or clobber) a newer one.
    saveChain = saveChain
      .then(() => {
        const cur = settings;
        const keys = Object.keys(patch) as (keyof AppSettings)[];
        if (keys.every((k) => cur[k] === patch[k])) return;
        return onSaveSettings({ ...cur, ownerNames: [...cur.ownerNames], ...patch });
      })
      .catch((e) => {
        console.warn("onboarding: could not save settings", e);
      });
    return saveChain;
  }

  function setLanguage(next: "en" | "th") {
    lang = next;
    void save({ language: next });
  }

  /** The stats page's two buttons: record the choice, then go on to the next step. */
  function chooseStats(on: boolean) {
    if (on !== shareStats) onChangeShareStats(on);
    void goTo(step + 1);
  }

  function setMonthStart(next: number) {
    monthStart = Math.min(28, Math.max(1, next));
    if (monthTimer) clearTimeout(monthTimer);
    monthTimer = setTimeout(flushMonthStart, 350);
  }

  function flushMonthStart() {
    if (monthTimer) clearTimeout(monthTimer);
    monthTimer = null;
    void save({ monthStartDay: monthStart });
  }

  async function finish() {
    if (closing) return;
    // The first-run splash is still playing: the tour is not the thing on screen yet, so Skip,
    // Back on the first step and Escape wait for it. The finish walk must never mount under
    // the tour's own intro.
    if (introPending) return;
    closing = true;
    track("onboarding_finished", { completed: step === LAST, last_step: STEPS[step], replay });
    if (monthTimer) flushMonthStart();
    // Keep the language the tour was shown in (the device language on a first run).
    await save({ language: lang });
    if (!replay && finishWalk) {
      // Let a step walk in flight land first, so the hand-over starts from the spot the
      // companion is actually drawn at. Then the content leaves, and the page takes the
      // band over and walks the robot into Home.
      await whenWalkEnds();
      leaving = true;
      await new Promise((resolve) => setTimeout(resolve, 250));
      onFinish(stageStart(STEPS[step], { w: window.innerWidth, h: window.innerHeight }, topBarH));
      return;
    }
    onFinish(null);
  }

  async function goTo(next: number) {
    if (closing) return;
    const target = Math.min(LAST, Math.max(0, next));
    if (target === step) return;
    const from = step;
    step = target;
    startStepWalk(from, target);
    stepViewed(target);
    await tick();
    headings[target]?.focus({ preventScroll: true });
  }

  function stepViewed(index: number) {
    track("onboarding_step_viewed", { step: STEPS[index], step_number: index + 1, replay });
  }

  function requestGallery() {
    window.MooJotAndroid?.requestGalleryPermission();
  }

  function onKeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el?.closest("input, select, textarea")) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      void goTo(step + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      void goTo(step - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      void finish();
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // A drag inside a text field moves the caret or selects text; it must not change step.
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea")) return;
    dragStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dragX = 0;
    suppressClick = false;
    if (suppressTimer) clearTimeout(suppressTimer);
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragStart || e.pointerId !== dragStart.id) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (!dragging) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) {
        if (Math.abs(dy) > 10) dragStart = null; // vertical scroll wins
        return;
      }
      dragging = true;
      // Keep getting move/up events if the finger or mouse leaves the slides.
      // Captured only once a swipe starts, so a plain tap still reaches its button.
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone
      }
    }
    // Resist at the ends.
    const atEdge = (step === 0 && dx > 0) || (step === LAST && dx < 0);
    dragX = atEdge ? dx / 3 : dx;
  }

  function onPointerUp(e: PointerEvent) {
    if (!dragStart || e.pointerId !== dragStart.id) return;
    const dx = dragX;
    const wasDragging = dragging;
    dragStart = null;
    dragging = false;
    dragX = 0;
    if (!wasDragging) return;
    // A swipe that ends on a button is not a tap. Some swipes produce no click at all,
    // so don't leave the guard armed for a later keyboard or assistive activation.
    suppressClick = true;
    if (suppressTimer) clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => (suppressClick = false), 400);
    if (dx <= -SWIPE_MIN) void goTo(step + 1);
    else if (dx >= SWIPE_MIN) void goTo(step - 1);
  }

  function onPointerCancel() {
    dragStart = null;
    dragging = false;
    dragX = 0;
  }

  onMount(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    headings[0]?.focus({ preventScroll: true });
    track("onboarding_started", { replay });
    stepViewed(0);
    if (onAndroid) galleryGranted = Boolean(window.MooJotAndroid?.hasGalleryPermission());
    const onPerm = (ev: Event) => {
      const detail = (ev as CustomEvent<{ granted: boolean }>).detail;
      if (detail) galleryGranted = Boolean(detail.granted);
    };
    window.addEventListener("moojot:permission", onPerm);
    // Save the language the tour opens in right away, so a tour resumed after the app
    // was closed comes back in the same language.
    if (settings.language !== lang) void save({ language: lang });
    backHandler = () => {
      if (step > 0) void goTo(step - 1);
      else void finish();
    };

    // The band's height follows the viewport, and the short steps' robot box follows the
    // top bar (whose height includes the safe-area inset).
    const measure = () => {
      viewportH = window.innerHeight;
      topBarH = topBarEl?.getBoundingClientRect().height ?? 0;
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = topBarEl ? new ResizeObserver(measure) : null;
    if (topBarEl) observer?.observe(topBarEl);

    return () => {
      window.removeEventListener("moojot:permission", onPerm);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
      if (monthTimer) clearTimeout(monthTimer);
      if (suppressTimer) clearTimeout(suppressTimer);
      stopWalk();
      backHandler = null;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  });

  const optionClass = (active: boolean) =>
    `flex-1 min-h-11 rounded-2xl px-3 py-2.5 text-xs font-bold border transition-colors ${
      active
        ? "bg-[var(--brand)] text-[var(--brand-contrast)] border-[var(--brand)]"
        : "bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-subtle)]"
    }`;

  // A phone in landscape or a small phone leaves the welcome step little room under the
  // tall band: the copy tightens so the Language buttons stay on screen without scrolling.
  const shortStage = $derived(viewportH < 720);

  /** The picture a resting companion draws; reduced motion keeps the still scan pose. */
  const restSrc = $derived.by(() => {
    if (frame.picture === "happy") return HAPPY_SRC;
    if (frame.picture === "scan") return reducedMotion ? OPEN_SRC : SCAN_SRC;
    return STAND_SRC;
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="fixed inset-0 z-[70] flex flex-col overscroll-contain bg-[var(--bg-canvas)] text-[var(--text-primary)]"
  role="dialog"
  aria-modal="true"
  aria-labelledby="onb-title-{step}"
  tabindex="-1"
  onkeydown={onKeydown}
>
  <!-- The hero band, the same one Home's hero draws, on every page. It is outside the
       sliding track, so the pages slide under it and the robot stays on it. The wave layer
       is 160px wider than the band, so its 40px slide against a walk never shows an edge. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="onb-band relative w-full shrink-0 overflow-hidden rounded-b-[28px]"
    style="height: {frame.bandHeight}px; background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; touch-action: pan-y;"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onlostpointercapture={(e) => {
      if (dragStart && e.pointerId === dragStart.id && dragging) onPointerCancel();
    }}
    onclickcapture={(e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    }}
    role="presentation"
  >
    <div
      class="pointer-events-none absolute inset-y-0"
      style="left: -80px; width: calc(100% + 160px); transform: translateX({frame.waveOffset}px);"
      aria-hidden="true"
    >
      <svg class="h-full w-full" viewBox="0 0 360 228" preserveAspectRatio="xMidYMax slice">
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

    <!-- Top bar: progress + skip, in white over the band. It fades with the page, so a
         first-run launch hands the band over without a block of chrome appearing mid-shot. -->
    <div
      bind:this={topBarEl}
      class="relative z-20 flex items-center justify-between gap-3 px-4 pb-2"
      style="padding-top: max(env(safe-area-inset-top), 16px); opacity: {pageOpacity}; transition: {pageTransition};"
    >
      <nav aria-label={tr("onbStepOf", { n: step + 1, total: STEPS.length })} class="flex items-center gap-1.5">
        {#each STEPS as id, i (id)}
          <button
            type="button"
            onclick={() => goTo(i)}
            aria-label={tr("onbGoToStep", { n: i + 1 })}
            aria-current={i === step ? "step" : undefined}
            class="flex size-6 items-center justify-center"
          >
            <span
              class="block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none {i === step
                ? 'w-6 bg-white'
                : i < step
                  ? 'w-2 bg-white/60'
                  : 'w-2 bg-white/50'}"
            ></span>
          </button>
        {/each}
      </nav>
      {#if step < LAST}
        <button
          type="button"
          onclick={finish}
          class="min-h-10 rounded-full px-4 text-sm font-bold text-white active:bg-white/15"
        >
          {tr("onbSkip")}
        </button>
      {/if}
    </div>

    <!-- The one companion for the whole tour. It waits for a first-run launch, then appears
         exactly where the launch's robot stopped (no enter animation). -->
    {#if !introPending}
      <div
        class="onb-robot pointer-events-none absolute z-10"
        style="left: 50%; top: {frame.feet - frame.lift}px; width: {frame.width}px; transform: translate(-50%, -100%);"
        aria-hidden="true"
      >
        <div class="onb-pose" style="transform: scale({frame.sx}, 1);">
          {#if frame.picture === "walk"}
            <img
              src={WALK_SRC}
              alt=""
              draggable="false"
              class="block h-auto w-full select-none"
              style="transform: scaleX({frame.mirror ? -1 : 1});"
            />
          {:else}
            <div class="relative" style="width: {frame.width}px; height: {frame.width}px;">
              <img
                src={restSrc}
                alt=""
                draggable="false"
                class="block size-full select-none object-contain"
              />
              {#if frame.picture === "stand"}
                <RobotFace expression={frame.expression} />
              {/if}
            </div>
          {/if}
        </div>
      </div>
    {/if}

    <!-- The done step's sparkles, around the robot on the band. They leave with the page
         when a first-run finish hands the band to the walk into Home. -->
    {#if step === LAST && walkFrame === null}
      <div
        class="pointer-events-none absolute z-10"
        style="left: 50%; top: {frame.feet - frame.width}px; width: {frame.width}px; height: {frame.width}px; transform: translateX(-50%); opacity: {leaving
          ? 0
          : 1}; transition: opacity 250ms ease-out;"
        aria-hidden="true"
      >
        <span class="absolute -left-6 top-2 text-2xl motion-safe:animate-[moo-twinkle_1.6s_ease-in-out_infinite]">✨</span>
        <span class="absolute -right-5 top-10 text-xl motion-safe:animate-[moo-twinkle_1.6s_ease-in-out_0.5s_infinite]">🎉</span>
        <span class="absolute -left-2 bottom-3 text-lg motion-safe:animate-[moo-twinkle_1.6s_ease-in-out_1s_infinite]">💖</span>
      </div>
    {/if}
  </div>

  <!-- The page content, on the canvas below the band. It fades in after a first-run launch
       and out before the band becomes Home's hero. -->
  <div class="flex min-h-0 flex-1 flex-col" style="opacity: {pageOpacity}; transition: {pageTransition};">
    <!-- Slides -->
    <div
      class="relative min-h-0 flex-1 overflow-hidden"
      style="touch-action: pan-y;"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerCancel}
      onlostpointercapture={(e) => {
        if (dragStart && e.pointerId === dragStart.id && dragging) onPointerCancel();
      }}
      onclickcapture={(e) => {
        if (!suppressClick) return;
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      role="presentation"
    >
      <div
        class="flex h-full {dragging ? '' : 'transition-transform duration-300 ease-out motion-reduce:transition-none'}"
        style="transform: translateX(calc({-step * 100}% + {dragX}px));"
      >
        {#each STEPS as id, i (id)}
          <section
            class="h-full w-full shrink-0 overflow-y-auto px-6 pb-4"
            inert={i !== step}
            aria-hidden={i !== step}
          >
            <div
              class="mx-auto flex min-h-full max-w-md flex-col items-center justify-center text-center {id === 'welcome' && shortStage ? 'gap-3 py-2' : id === 'welcome' || id === 'done' ? 'gap-5 py-4' : 'gap-3 py-3'}"
            >
              {#if id === "welcome"}
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="font-extrabold tracking-tight outline-none {shortStage ? 'text-2xl' : 'text-3xl'}">
                  {tr("onbWelcomeTitleRobot")}
                </h2>
                <p class="max-w-xs text-base text-[var(--text-secondary)] {shortStage ? 'leading-tight' : 'leading-relaxed'}">{tr("onbWelcomeBody")}</p>
                <!-- Language comes first, so the rest of the tour is in the language people read (#48). -->
                <fieldset class="w-full max-w-xs rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left shadow-xs">
                  <legend class="sr-only">{t(lang, "language")}</legend>
                  <div class="mb-2.5 flex items-center gap-2 text-sm font-bold" aria-hidden="true">
                    <Icon name="globe" class="size-4 text-[var(--brand)]" />{t(lang, "language")}
                  </div>
                  <div class="flex gap-2">
                    <button type="button" aria-pressed={lang === "th"} onclick={() => setLanguage("th")} class={optionClass(lang === "th")}>ภาษาไทย</button>
                    <button type="button" aria-pressed={lang === "en"} onclick={() => setLanguage("en")} class={optionClass(lang === "en")}>English</button>
                  </div>
                </fieldset>
              {:else if id === "private"}
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                  {tr("onbPrivateTitle")}
                </h2>
                <p class="max-w-xs text-sm leading-relaxed text-[var(--text-secondary)]">{tr("onbPrivateBody")}</p>
                <ul class="w-full space-y-2 text-left">
                  {#each PRIVATE_POINTS as point (point.key)}
                    <li class="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 shadow-xs">
                      <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                        <Icon name={point.name} class="size-4" />
                      </span>
                      <span class="text-sm font-semibold">{tr(point.key)}</span>
                    </li>
                  {/each}
                </ul>
              {:else if id === "stats"}
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                  {tr("onbStatsTitle")}
                </h2>
                <div class="w-full space-y-2.5 rounded-3xl border-2 border-[var(--brand)] bg-[var(--brand-soft)] p-4 text-left">
                  {#each STATS_ROWS as row (row.key)}
                    <div
                      class="flex items-center gap-3 {row.promise ? 'border-t border-[var(--brand-border)] pt-2.5' : ''}"
                    >
                      <span
                        class="flex size-8 shrink-0 items-center justify-center rounded-full {row.promise
                          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                          : 'bg-[var(--brand)] text-[var(--brand-contrast)]'}"
                        aria-hidden="true"
                      >
                        <Icon name={row.icon} class="size-4" />
                      </span>
                      <span class="text-sm font-semibold">{tr(row.key)}</span>
                    </div>
                  {/each}
                </div>
                <p class="text-xs text-[var(--text-muted)]">{tr("onbStatsNote")}</p>
              {:else if id === "scan"}
                <div class="relative w-full max-w-[16rem] rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 shadow-sm">
                  <div
                    class="flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-white"
                    style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px;"
                  >
                    <Icon name="arrow-down" class="size-5 motion-safe:animate-bounce" />
                    <Icon name="receipt" class="size-6 opacity-90" />
                  </div>
                  <span
                    class="absolute -bottom-2 right-4 flex size-11 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] shadow-lg"
                    aria-hidden="true"
                  >
                    <Icon name="plus" class="size-5" />
                  </span>
                </div>
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                  {tr("onbScanTitle")}
                </h2>
                <p class="max-w-xs text-sm leading-relaxed text-[var(--text-secondary)]">{tr("onbScanBody")}</p>
                <ul class="w-full space-y-2 text-left">
                  {#each SCAN_POINTS as point (point.key)}
                    <li class="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 shadow-xs">
                      <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                        <Icon name={point.name} class="size-4" />
                      </span>
                      <span class="text-sm font-semibold">{tr(point.key)}</span>
                    </li>
                  {/each}
                </ul>
              {:else if id === "setup"}
                <div class="text-center">
                  <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                    {tr("onbSetupTitle")}
                  </h2>
                  <p class="text-xs text-[var(--text-muted)]">{tr("onbSetupBody")}</p>
                </div>
                <div class="w-full space-y-2 text-left">
                  <div class="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xs">
                    <label for="onb-name" class="mb-2 flex items-center gap-2 text-sm font-bold">
                      <Icon name="user" class="size-4 text-[var(--brand)]" />{tr("onbNameLabel")}
                    </label>
                    <input
                      id="onb-name"
                      type="text"
                      value={personName}
                      maxlength="30"
                      autocomplete="given-name"
                      enterkeyhint="done"
                      placeholder={tr("onbNamePlaceholder")}
                      oninput={(e) => {
                        personName = e.currentTarget.value;
                        onChangeDisplayName(personName);
                      }}
                      class="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
                    />
                    <p class="mt-1.5 text-[11px] text-[var(--text-muted)]">{tr("onbNameHint")}</p>
                  </div>

                  <fieldset class="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xs">
                    <legend class="sr-only">{tr("onbTheme")}</legend>
                    <div class="mb-2.5 flex items-center gap-2 text-sm font-bold" aria-hidden="true">
                      <Icon name="palette" class="size-4 text-[var(--brand)]" />{tr("onbTheme")}
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                      {#each [{ id: "pink-white", key: "onbThemePink", descKey: "themeLightMode", a: "#D81B6A", b: "#ffffff" }, { id: "orange-black", key: "onbThemeOrange", descKey: "themeDarkMode", a: "#FF6B1A", b: "#0a0a0c" }] as opt (opt.id)}
                        <button
                          type="button"
                          aria-pressed={theme === opt.id}
                          onclick={() => onChangeTheme(opt.id as AppTheme)}
                          class="flex min-h-11 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2.5 text-[10px] font-bold text-[var(--text-primary)] transition-colors {theme === opt.id
                            ? 'border-[var(--brand)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-input)]'}"
                        >
                          <span class="flex -space-x-1.5" aria-hidden="true">
                            <span class="size-4 rounded-full ring-2 ring-white/80" style="background: {opt.a};"></span>
                            <span class="size-4 rounded-full ring-2 ring-zinc-400/60" style="background: {opt.b};"></span>
                          </span>
                          <span>{tr(opt.key as I18nKey)}</span>
                          <span class="text-[9px] font-medium text-[var(--text-muted)]">{tr(opt.descKey as I18nKey)}</span>
                        </button>
                      {/each}
                    </div>
                  </fieldset>
                </div>
              {:else if id === "habits"}
                <div class="text-center">
                  <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                    {tr("onbHabitsTitle")}
                  </h2>
                </div>
                <div class="w-full space-y-3 text-left">
                  <fieldset class="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs">
                    <legend class="sr-only">{tr("onbHand")}</legend>
                    <div class="flex items-center gap-2 text-sm font-bold" aria-hidden="true">
                      <Icon name="hand" class="size-4 text-[var(--brand)]" />{tr("onbHand")}
                    </div>
                    <p class="mb-2.5 mt-0.5 text-[11px] text-[var(--text-muted)]">{tr("onbHandHint")}</p>
                    <div class="flex gap-2">
                      <button type="button" aria-pressed={hand === "left"} onclick={() => onChangeHand("left")} class={optionClass(hand === "left")}>{tr("onbHandLeft")}</button>
                      <button type="button" aria-pressed={hand === "right"} onclick={() => onChangeHand("right")} class={optionClass(hand === "right")}>{tr("onbHandRight")}</button>
                    </div>
                  </fieldset>

                  <div class="flex items-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-2 text-sm font-bold" id="onb-month-label">
                        <Icon name="calendar" class="size-4 text-[var(--brand)]" />{t(lang, "monthStartDay")}
                      </div>
                      <p class="mt-0.5 text-[11px] text-[var(--text-muted)]">{tr("onbMonthStartHint")}</p>
                    </div>
                    <div class="flex shrink-0 items-center gap-1" role="group" aria-labelledby="onb-month-label">
                      <button
                        type="button"
                        onclick={() => setMonthStart(monthStart - 1)}
                        disabled={monthStart <= 1}
                        aria-label={tr("onbDecrease")}
                        class="flex size-10 items-center justify-center rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)] disabled:opacity-40"
                      >
                        <Icon name="minus" class="size-4" />
                      </button>
                      <output class="w-9 text-center text-lg font-extrabold tabular-nums" aria-live="polite">{monthStart}</output>
                      <button
                        type="button"
                        onclick={() => setMonthStart(monthStart + 1)}
                        disabled={monthStart >= 28}
                        aria-label={tr("onbIncrease")}
                        class="flex size-10 items-center justify-center rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)] disabled:opacity-40"
                      >
                        <Icon name="plus" class="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              {:else if id === "permission"}
                <span class="relative flex size-24 items-center justify-center rounded-[2rem] bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Icon name="images" class="size-12" />
                  {#if galleryGranted}
                    <span class="absolute -right-1 -top-1 flex size-8 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
                      <Icon name="check" class="size-5" />
                    </span>
                  {/if}
                </span>
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="text-2xl font-extrabold tracking-tight outline-none">
                  {tr("onbPermTitle")}
                </h2>
                <p class="max-w-xs text-sm leading-relaxed text-[var(--text-secondary)]">{tr("onbPermBody")}</p>
                {#if !onAndroid}
                  <p class="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-secondary)]">
                    {tr("onbPermWeb")}
                  </p>
                {:else if galleryGranted}
                  <p class="flex items-center gap-2 rounded-full bg-emerald-500/12 px-4 py-2 text-sm font-bold text-emerald-600" role="status">
                    <Icon name="check" class="size-4" />{tr("onbPermGranted")}
                  </p>
                {:else}
                  <button
                    type="button"
                    onclick={requestGallery}
                    class="w-full max-w-xs rounded-full bg-[var(--brand)] py-3.5 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
                  >
                    {tr("onbPermAllow")}
                  </button>
                  <p class="max-w-xs text-xs text-[var(--text-muted)]">{tr("onbPermLater")}</p>
                {/if}
              {:else}
                <h2 id="onb-title-{i}" bind:this={headings[i]} tabindex="-1" class="max-w-full text-3xl font-extrabold tracking-tight outline-none [overflow-wrap:anywhere]">
                  {namedGreeting ? tr("onbDoneTitleNamed", { name: namedGreeting }) : tr("onbDoneTitle")}
                </h2>
                <p class="max-w-xs text-base leading-relaxed text-[var(--text-secondary)]">{tr("onbDoneBody")}</p>
                {#if onAndroid && galleryGranted && !replay}
                  <p class="flex max-w-xs items-start gap-2 rounded-2xl bg-[var(--brand-soft)] px-4 py-3 text-left text-sm font-semibold text-[var(--brand-text)]">
                    <Icon name="images" class="mt-0.5 size-4 shrink-0" />{tr("onbDoneScan", { n: FIRST_SCAN_MONTHS })}
                  </p>
                {/if}
              {/if}
            </div>
          </section>
        {/each}
      </div>
    </div>

    <!-- Bottom actions -->
    <div
      class="flex shrink-0 items-center gap-3 px-5 pt-2"
      style="padding-bottom: max(env(safe-area-inset-bottom), 20px);"
    >
      {#if step === LAST}
        <button
          type="button"
          onclick={finish}
          class="w-full rounded-full bg-[var(--brand)] py-4 text-base font-extrabold text-[var(--brand-contrast)] shadow-lg active:bg-[var(--brand-deep)]"
          style="box-shadow: 0 10px 24px -8px var(--hero-shadow);"
        >
          {tr("onbStart")}
        </button>
      {:else if STEPS[step] === "stats"}
        <button
          type="button"
          onclick={() => goTo(step - 1)}
          aria-label={t(lang, "back")}
          class="flex size-12 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] active:bg-[var(--brand-soft)]"
        >
          <Icon name="chevron-left" class="size-5" />
        </button>
        <button
          type="button"
          onclick={() => chooseStats(false)}
          class="min-h-12 rounded-full px-4 text-sm font-bold text-[var(--text-secondary)] active:bg-[var(--brand-soft)]"
        >
          {tr("onbStatsNotNow")}
        </button>
        <button
          type="button"
          onclick={() => chooseStats(true)}
          class="ml-auto flex min-h-12 items-center gap-1.5 rounded-full bg-[var(--brand)] px-6 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
        >
          {#if shareStats}<Icon name="check" class="size-4" />{/if}{tr("onbStatsShare")}
        </button>
      {:else}
        <button
          type="button"
          onclick={() => goTo(step - 1)}
          disabled={step === 0}
          class="flex min-h-12 items-center gap-1 rounded-full px-4 text-sm font-bold text-[var(--text-secondary)] active:bg-[var(--brand-soft)] disabled:invisible"
        >
          <Icon name="chevron-left" class="size-4" />{t(lang, "back")}
        </button>
        <button
          type="button"
          onclick={() => goTo(step + 1)}
          class="ml-auto flex min-h-12 items-center gap-1 rounded-full bg-[var(--brand)] px-7 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
        >
          {t(lang, "next")}<Icon name="chevron-right" class="size-4" />
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .onb-robot,
  .onb-pose {
    transform-origin: 50% 100%;
    will-change: transform;
  }

  .onb-band {
    will-change: height;
  }
</style>
