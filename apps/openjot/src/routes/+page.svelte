<script lang="ts" module>
  // The launch animation plays once per app process: returning from the background
  // keeps the module alive, so it does not replay on resume.
  let launchIntroPlayed = false;
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import CategoryIcon from "$lib/components/CategoryIcon.svelte";
  import EmptyMonthArt from "$lib/components/EmptyMonthArt.svelte";
  import MooMascot from "$lib/components/MooMascot.svelte";
  import PeekRobot from "$lib/components/PeekRobot.svelte";
  import LaunchIntro, { launchIntroSkipped } from "$lib/components/LaunchIntro.svelte";
  import LaunchGreeting from "$lib/components/LaunchGreeting.svelte";
  import SwipeRecordRow from "$lib/components/SwipeRecordRow.svelte";
  import TransferRoute from "$lib/components/TransferRoute.svelte";
  import RecordSheet from "$lib/components/RecordSheet.svelte";
  import SalarySheet from "$lib/components/SalarySheet.svelte";
  import { isSalary } from "$lib/salary";
  import SplitView from "$lib/components/SplitView.svelte";
  import { isSplit, partCount } from "$lib/split";
  import SummaryView from "$lib/components/SummaryView.svelte";
  import DebtsView from "$lib/components/DebtsView.svelte";
  import WalletView from "$lib/components/WalletView.svelte";
  import SettingsView, { type SettingsSubPage } from "$lib/components/SettingsView.svelte";
  import RulesModal from "$lib/components/RulesModal.svelte";
  import ThumbSheet from "$lib/components/ThumbSheet.svelte";
  import Onboarding from "$lib/components/Onboarding.svelte";
  import WhatsNewItems from "$lib/components/WhatsNewItems.svelte";
  import SlipFeedbackCard from "$lib/components/SlipFeedbackCard.svelte";
  import SlipRereadCard from "$lib/components/SlipRereadCard.svelte";
  import FeedbackSheet from "$lib/components/FeedbackSheet.svelte";
  import DonationSheet from "$lib/components/DonationSheet.svelte";
  import GuideSheet from "$lib/components/GuideSheet.svelte";
  import HomeAnnouncements from "$lib/components/HomeAnnouncements.svelte";
  import LockScreen from "$lib/components/LockScreen.svelte";
  import SearchOverlay from "$lib/components/SearchOverlay.svelte";
  import { lockOnReturn, lockSwitchOutcome, requestUnlock } from "$lib/appLock";
  import { appUnlocked } from "$lib/clipboardOffer";
  import { claimBack } from "$lib/backClaims";
  import { get } from "svelte/store";
  import SyncHomeCard from "$lib/components/SyncHomeCard.svelte";
  import { createSyncController, syncRunEnabled, windowKeystore, type SyncState } from "$lib/syncController.ts";
  import { createSyncRunner } from "$lib/syncRunner.ts";
  import { syncNeedsAttention } from "$lib/sync.ts";
  import { LOCAL_WRITE_EVENT } from "$lib/syncWrites.ts";
  import {
    countLabel,
    slipRereadAttachedToast,
    slipRereadRemovedToast,
  } from "$lib/countLabel";
  import {
    analyticsEnabled,
    setAnalyticsContext,
    setAnalyticsEnabled,
    startAnalytics,
    track,
    trackScreen,
  } from "$lib/analytics";
  import {
    deviceLanguage,
    markOnboardingDone,
    markOnboardingPending,
    onboardingState,
  } from "$lib/onboarding";
  import { FIRST_SCAN_MONTHS } from "$lib/firstScan";
  import {
    api,
    hasAndroidBridge,
    triggerAndroidDownloadOrShare,
  } from "$lib/api";
  import {
    autoScanDue,
    autoScanSinceSec,
    loadLastScanAt,
    saveLastScanAt,
  } from "$lib/autoScan";
  import { formatBaht } from "$lib/format";
  import { homeGestureStart } from "$lib/homeGesture";
  import { localDateKey, reminderConfig } from "$lib/reminder";
  import {
    loadFeedbackCard,
    saveFeedbackCard,
    shouldShowFeedbackCard,
    type FeedbackCardState,
  } from "$lib/feedback";
  import { openFeedbackMail } from "$lib/feedbackClient";
  import { INTAKE_LIVE } from "$lib/intake";
  import {
    bannerReleases,
    loadBannerHidden,
    loadWhatsNewSeen,
    saveBannerHidden,
    releasesToShow,
    saveWhatsNewSeen,
    type WhatsNewAction,
    type WhatsNewRelease,
  } from "$lib/whatsNew";
  import { getVersion } from "@tauri-apps/api/app";
  import { parseWidgetAction, requestPinWidget, widgetCount, widgetSnapshot, type WidgetAction } from "$lib/widget";
  import {
    dismissGuide,
    featureGuidesFor,
    guideById,
    guideForScreen,
    jotDetailsChanged,
    markReminderPrompted,
    mayOpenGuide,
    readGuideStore,
    reminderWasPrompted,
    shouldPromptDailyReminder,
    shouldShowWidgetGuide,
    writeGuideStore,
    type GuideId,
    type GuideStore,
    type JotDetails,
  } from "$lib/guides";
  import {
    homeAnnouncements,
    markInviteDone,
    readAnnouncementStore,
    writeAnnouncementStore,
    type AnnouncementId,
  } from "$lib/announcements";
  import {
    APP_UPDATE_EVENT,
    completeAppUpdate,
    readAppUpdateState,
    readDismissedVersion,
    showUpdateCard,
    startAppUpdate,
    writeDismissedVersion,
    type AppUpdateState,
  } from "$lib/appUpdate";
  import { loadOpenStreak, recordOpen, saveOpenStreak, type OpenStreak } from "$lib/openStreak";
  import {
    chooseGreeting,
    dayPart,
    greetingKind,
    type DayPart,
    type GreetingKind,
  } from "$lib/launchGreeting";
  import {
    chooseLaunchVariant,
    loadLastWalkDay,
    saveLastWalkDay,
    WALK_GLANCE_MS,
    type LaunchFrame,
    type LaunchGeometry,
  } from "$lib/launchPlan";
  import type { StageStart } from "$lib/onboardingStage";
  import { monthPickerOffsets } from "$lib/monthPicker";
  import { HOME_PEEK_WIDTH, STICKY_PEEK_WIDTH, stickyPeekLeft } from "$lib/peek";
  import {
    clampMonthStartDay,
    monthPeriod,
    periodForKey,
    periodKeysSince,
    periodRangeLabel,
    type MonthPeriod,
  } from "$lib/period";
  import { applyDocumentLanguage, t } from "$lib/i18n";
  import { dayLabel } from "$lib/dayLabel";
  import { transferCountLabel } from "$lib/transferCount";
  import { defaultRecordSlot } from "$lib/defaultWallet";
  import { loadSession, shouldReopen } from "$lib/balanceSession";
  import {
    holdingPayFrom,
    lastRecordSlot,
    lastTransferPair,
    newHoldingId,
    rememberHoldingPayFrom,
    rememberLastRecordSlot,
    rememberLastTransferPair,
    usableSlot,
    usableTransfer,
    type TransferPair,
  } from "$lib/rememberedSlots";
  import { prunePhotos } from "$lib/photos";
  import { omitFromCompare, omitFromSummary, omitRecord, setRecordCategoryInHome } from "$lib/ledgerPatch";
  import { filterHomeGroups, homeDisplaySpendingSatang } from "$lib/homeFilter";
  import { PULL_SCAN_MINIMUM_MS, remainingMinimumMs } from "$lib/scanTiming";
  import { spendingByDay, type SpendDay } from "$lib/spendingStrip";
  import { loadSavedHand, loadSavedTheme, saveHand, saveTheme, type AppTheme, type HandMode } from "$lib/theme";
  import { loadSavedMascot, saveMascot, syncMascotToNative, type Mascot } from "$lib/mascot";
  import { prefersReducedMotion } from "$lib/mascotTricks";
  import { loadDisplayName, saveDisplayName } from "$lib/displayName";
  import {
    PLATFORM_AUTH_EVENT,
    greetingName,
    openPlatformPage,
    readPlatformState,
    signOutOfPlatform,
    startPlatformSignIn,
    type PlatformState,
  } from "$lib/platformAccount";
  import { activeMascot } from "$lib/themeStore";
  import type {
    Account,
    AppSettings,
    BudgetItem,
    BuyHoldingInput,
    Category,
    CategorySuggestion,
    ComparePayload,
    HoldingItem,
    HomePayload,
    PayeeRule,
    PocketItem,
    RecordInput,
    RecordItem,
    RecordKind,
    RecordSheetPreset,
    SalaryPreset,
    SlipScanCandidate,
    SlipScanReport,
    SummaryPayload,
    Tag,
    WalletSlot,
    WalletsPayload,
  } from "$lib/types";

  // Read before the theme effect saves its keys: see onboardingState().
  const firstRunState = onboardingState();
  let showOnboarding = $state(false);
  let onboardingReplay = $state(false);
  let onboardingLanguage = $state<"en" | "th">("en");
  // The first-run check has decided whether to show the tour, and the tour is marked done.
  // An automatic scan waits for both, so it never runs before or behind a welcome tour.
  let firstRunCheckDone = $state(false);
  let onboardingDone = $state(false);

  // Cold start only: LaunchIntro is skipped under reduced motion and by the
  // screenshot fixture's `openjot_skip_intro`, and never replays on resume.
  const coldStart = !launchIntroPlayed;
  const introAllowed = coldStart && !launchIntroSkipped();
  launchIntroPlayed = true;
  let showLaunchIntro = $state(introAllowed);

  // Which launch plays: on a first run the splash hands over to the welcome tour's band, and
  // otherwise the first cold start of the day walks while every later cold start that day
  // pops. The walk day is only spent when the intro will play.
  const launchToday = localDateKey(new Date());
  const welcomeTourOnLaunch = firstRunState === "new" || firstRunState === "pending";
  const launchVariant = welcomeTourOnLaunch
    ? ("tour" as const)
    : chooseLaunchVariant(launchToday, loadLastWalkDay());

  // The first-run tour's finish walk: the band the tour ended on, so Home's walk can start
  // from the very spot the companion stands on. It plays as a second LaunchIntro, opened on
  // the walk's glance.
  let homeWalkStart = $state<StageStart | null>(null);

  // A finish walk can start from a band shorter than the real hero (a short step on a short
  // screen): the real hero would show its lower edge and its month buttons under the overlay.
  // While the overlay's hero is smaller, the real one is hidden; `realHeroHeight` is measured
  // once per launch, at its first frame.
  let launchHeroHidden = $state(false);
  let realHeroHeight: number | null = null;

  // Home's content below the hero, the bottom navigation and Add Record rise and fade in
  // with the intro. The launch callback writes these every frame; 0/1 is Home at rest. The
  // tour never touches Home (it covers it), but its finish walk does.
  let launchContentOffset = $state(introAllowed && launchVariant !== "tour" ? 60 : 0);
  let launchContentOpacity = $state(introAllowed && launchVariant !== "tour" ? 0 : 1);
  const launchContentAnimates = $derived(
    homeWalkStart !== null || (showLaunchIntro && launchVariant !== "tour")
  );

  // The greeting after the robot reaches its Home spot. The kind is captured from the
  // streak *before* today's open is recorded; the line is drawn once, when it is shown.
  let launchGreeting = $state<{ line: string; sub: string } | null>(null);
  let launchPeekWave = $state(false);
  // A hello has been scheduled and is waiting for Home: see `scheduleLaunchGreeting`.
  let launchGreetingPending = $state(false);
  let launchGreetingKind = $state<GreetingKind | null>(null);
  let launchGreetingPart: DayPart = "morning";
  let launchGreetingDays = 1;
  let launchGreetingTimers: ReturnType<typeof setTimeout>[] = [];
  let launchGreetingHide: (() => void) | null = null;

  function clearLaunchGreeting() {
    for (const timer of launchGreetingTimers) clearTimeout(timer);
    launchGreetingTimers = [];
    launchGreeting = null;
    launchPeekWave = false;
    if (launchGreetingHide) {
      window.removeEventListener("pointerdown", launchGreetingHide);
      window.removeEventListener("scroll", launchGreetingHide);
      launchGreetingHide = null;
    }
  }

  function showLaunchGreeting() {
    if (launchGreetingKind === null) return;
    launchGreeting = chooseGreeting({
      kind: launchGreetingKind,
      part: launchGreetingPart,
      days: launchGreetingDays,
      name: displayGreeting,
      lang,
      rand: Math.random,
    });
    if (!prefersReducedMotion()) {
      launchPeekWave = true;
      launchGreetingTimers.push(setTimeout(() => (launchPeekWave = false), 900));
    }
    launchGreetingHide = () => clearLaunchGreeting();
    window.addEventListener("pointerdown", launchGreetingHide);
    window.addEventListener("scroll", launchGreetingHide, { passive: true });
    launchGreetingTimers.push(setTimeout(clearLaunchGreeting, 2400));
  }

  /**
   * The hello waits for Home: the first scan can run for seconds after the tour, and its
   * bubble sits where the greeting would. The flag is set after the intro's delay and shown
   * by the effect below once nothing else owns the spot, so a long scan cannot drop it.
   */
  function scheduleLaunchGreeting(delay: number) {
    launchGreetingTimers.push(setTimeout(() => (launchGreetingPending = true), delay));
  }

  /** The intro is over: Home takes its final place and the real PeekRobot takes over. */
  function finishLaunch() {
    showLaunchIntro = false;
    launchContentOffset = 0;
    launchContentOpacity = 1;
    launchHeroHidden = false;
    realHeroHeight = null;
    // The welcome tour is not Home arriving: its band stays up, so no robot enters and no
    // greeting shows until the tour (or its finish walk) is done.
    if (launchVariant === "tour") return;
    heroRobotEnter = launchVariant === "walk" ? "rise" : "pop";
    // The screenshot fixture's escape hatch also suppresses the greeting, so no baseline
    // ever contains it even if some other path mounted the intro.
    if (skipIntroFlag()) return;
    scheduleLaunchGreeting(300);
  }

  /** The first-run finish walk has arrived: the peek rises and the first greeting shows. */
  function finishHomeWalk() {
    homeWalkStart = null;
    launchContentOffset = 0;
    launchContentOpacity = 1;
    heroRobotEnter = "rise";
    // The walk is this day's walk, so a later cold start today pops rather than walking again.
    saveLastWalkDay(launchToday);
    launchHeroHidden = false;
    realHeroHeight = null;
    if (skipIntroFlag()) return;
    scheduleLaunchGreeting(300);
  }

  /** The screenshot fixture's and e2e tests' `openjot_skip_intro`; blocked storage reads as unset. */
  function skipIntroFlag(): boolean {
    try {
      return window.localStorage.getItem("openjot_skip_intro") === "1";
    } catch {
      return false;
    }
  }

  function applyLaunchFrame(frame: LaunchFrame) {
    if (!launchContentAnimates) return;
    launchContentOffset = frame.contentOffset;
    launchContentOpacity = frame.contentOpacity;
    // Hide the real hero while the overlay's hero is smaller than it, so its lower part and
    // the month buttons never show under a short band's rounded edge.
    if (realHeroHeight === null) {
      const height = heroEl?.getBoundingClientRect().height ?? 0;
      if (height > 0) realHeroHeight = height;
    }
    launchHeroHidden = realHeroHeight !== null && frame.hero.height < realHeroHeight - 0.5;
  }

  /** The real Home hero's rect and the Home peek's spot, for the launch's geometry. */
  function launchGeometry(): LaunchGeometry {
    const viewport = { w: window.innerWidth, h: window.innerHeight };
    const rect = heroEl?.getBoundingClientRect();
    const hero = rect
      ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
      : { top: 0, left: 0, width: viewport.w, height: 228 };
    const peekSide = hand === "left" ? "right" : "left";
    const peekCentreX =
      peekSide === "left"
        ? hero.left + 16 + HOME_PEEK_WIDTH / 2
        : hero.left + hero.width - 16 - HOME_PEEK_WIDTH / 2;
    // The finish walk starts on the band the tour ended on; the cold-start walk starts on
    // the splash.
    return { viewport, hero, peekSide, peekCentreX, ...(homeWalkStart ? { start: homeWalkStart } : {}) };
  }

  // The first Home draw shows placeholder rows for at least 900ms, even when the
  // backend answers immediately, then hands over to the real rows once.
  const homeFirstMountAt = Date.now();
  let skeletonVisible = $state(true);
  // The first load failed: end the placeholders and show whatever Home can draw.
  let firstLoadFailed = $state(false);
  let rowsEntering = $state(false);
  const SKELETON_ROWS = [0, 1, 2, 3];

  // Anonymous usage stats are opt-in (see $lib/analytics): nothing loads or sends until the
  // user turns them on in the welcome tour or in Info.
  let shareStats = $state(analyticsEnabled());
  void startAnalytics();
  track("app_opened", { first_run: firstRunState === "new" });

  function changeShareStats(on: boolean, where: "onboarding" | "settings") {
    shareStats = on;
    setAnalyticsEnabled(on, where);
  }

  /** Saves the name and re-reads it, so the greeting shows the normalized value. */
  function changeDisplayName(next: string) {
    saveDisplayName(next);
    displayName = loadDisplayName();
  }
  let onboardingBack = $state<(() => void) | null>(null);

  // "What's new" after an update (#104). A brand-new install (or one still in the welcome tour)
  // has nothing new to read, so it only records the version it started on.
  const whatsNewFreshInstall = firstRunState === "new" || firstRunState === "pending";
  let appVersion = $state<string | null>(null);
  let whatsNewSeen = $state<string | null>(loadWhatsNewSeen());
  // The releases to show on this launch, fixed once the app version is known (null until then).
  let whatsNewLaunch = $state<WhatsNewRelease[] | null>(null);
  let showWhatsNew = $state(false);
  let whatsNewOpened = false;
  const whatsNewSheet = { current: null as (() => void) | null };

  const whatsNewUnseen = $derived(
    appVersion !== null &&
      releasesToShow({ lastSeen: whatsNewSeen, current: appVersion, freshInstall: false }).length > 0,
  );

  function markWhatsNewSeen() {
    if (appVersion === null) return;
    whatsNewSeen = appVersion;
    saveWhatsNewSeen(appVersion);
  }

  // The banner under the hero that keeps the latest release's news on Home until it is closed,
  // so someone who tapped "Turn on" in the sheet can come back to the rest.
  let whatsNewBannerHidden = $state<string | null>(loadBannerHidden());
  // Newest first; it can span several releases (an update from 1.2.x shows 1.4.0 and 1.3.0).
  const whatsNewBanner = $derived(
    showOnboarding ? [] : bannerReleases({ current: appVersion, hiddenFor: whatsNewBannerHidden }),
  );

  function hideWhatsNewBanner(version: string) {
    whatsNewBannerHidden = version;
    saveBannerHidden(version);
  }

  function openWhatsNewPage() {
    activeTab = "settings";
    settingsSubPage = "whatsnew";
  }

  $effect(() => {
    void (async () => {
      let version: string | null = null;
      try {
        version = await getVersion();
      } catch {
        // A plain browser or dev build has no app version: nothing to announce.
      }
      appVersion = version;
      whatsNewLaunch = version
        ? releasesToShow({ lastSeen: whatsNewSeen, current: version, freshInstall: whatsNewFreshInstall })
        : [];
      // A fresh install starts "up to date", with no news banner for the release it came with.
      if (version && whatsNewFreshInstall && whatsNewSeen === null) {
        markWhatsNewSeen();
        if (whatsNewBannerHidden === null) hideWhatsNewBanner(version);
      }
    })();
  });

  // Open the sheet once everything above it is out of the way: no tour, no lock card.
  $effect(() => {
    if (whatsNewOpened || !whatsNewLaunch?.length || showOnboarding || lockState !== "open") return;
    whatsNewOpened = true;
    showWhatsNew = true;
  });

  function closeWhatsNew() {
    showWhatsNew = false;
    markWhatsNewSeen();
  }

  /** The Info rows a "Turn on" button points at (ids set in SettingsView). */
  const WHATS_NEW_ROW_IDS = { "app-lock": "settings-row-app-lock", reminder: "settings-row-reminder" } as const;

  async function whatsNewAction(action: Exclude<WhatsNewAction, "widget-help">) {
    if (action === "feedback") {
      await sendFeedbackFromCard();
      return;
    }
    closeWhatsNew();
    activeTab = "settings";
    settingsSubPage = null;
    await tick();
    // SettingsView scrolls to the top as it mounts; wait for that before scrolling to the row.
    setTimeout(() => {
      const row = document.getElementById(WHATS_NEW_ROW_IDS[action]);
      if (!row) return;
      row.scrollIntoView({ block: "center", behavior: "smooth" });
      row.classList.add("moo-row-flash");
      setTimeout(() => row.classList.remove("moo-row-flash"), 1900);
    }, 80);
  }

  // One-time "send feedback" card (#90). It shows after 2 successful slip scans
  // or on the 3rd day of use, never during onboarding, and never again once used or closed.
  let feedbackCard = $state<FeedbackCardState>(loadFeedbackCard(localDateKey(new Date())));
  // The card waits for a later launch when the "What's new" sheet shows on this one (#104), and
  // until we know whether it will (the app version is read a moment after launch). The carousel
  // holds this card beside the news banner.
  const showFeedbackCard = $derived.by(
    () =>
      !showOnboarding &&
      whatsNewLaunch !== null &&
      whatsNewLaunch.length === 0 &&
      shouldShowFeedbackCard(feedbackCard, localDateKey(new Date()), periodRecords.length > 0),
  );

  function updateFeedbackCard(patch: Partial<FeedbackCardState>) {
    feedbackCard = { ...feedbackCard, ...patch };
    saveFeedbackCard(feedbackCard);
  }

  /** A gallery scan or a picked slip photo that finished without an error. PDF imports don't count. */
  function noteSuccessfulScan() {
    updateFeedbackCard({ successfulScans: feedbackCard.successfulScans + 1 });
  }

  async function sendFeedbackFromCard() {
    if (INTAKE_LIVE) {
      feedbackSheetOpen = true;
      return;
    }
    updateFeedbackCard({ used: true });
    const result = await openFeedbackMail(lang);
    if (result === "copied") {
      scanBanner = t(lang, "feedbackNoEmailApp");
      setTimeout(() => (scanBanner = null), 4500);
    }
  }
  let feedbackSheetOpen = $state(false);
  let donationSheetOpen = $state(false);
  let theme = $state<AppTheme>(loadSavedTheme());
  let hand = $state<HandMode>(loadSavedHand());
  let mascot = $state<Mascot>(loadSavedMascot());
  // The name the Info greeting and the intro's done step use; "" until it is set.
  let displayName = $state(loadDisplayName());
  // The optional Trajectonomics account. Native code owns it; this is the last read of it.
  let platform = $state<PlatformState>(readPlatformState());
  const platformAvailable = hasAndroidBridge();
  /** The name shown wherever the app greets: the typed name first, the account else. */
  const displayGreeting = $derived(greetingName(displayName, platform.name ?? null));
  let activeTab = $state<"home" | "wallet" | "summary" | "debts" | "settings">("home");
  let settingsSubPage = $state<SettingsSubPage>(null);
  let periodOffset = $state<number>(0);
  let summaryKind = $state<RecordKind>("spending");
  // The Summary tick (ADR 0013): money owed back and paybacks join the totals. Saved on
  // this phone; every storage access is guarded so the page still works without it.
  function loadIncludeNonBudget(): boolean {
    try {
      return window.localStorage.getItem("openjot_summary_non_budget") === "1";
    } catch {
      return false;
    }
  }
  function saveIncludeNonBudget(next: boolean) {
    try {
      window.localStorage.setItem("openjot_summary_non_budget", next ? "1" : "0");
    } catch {
      // Storage is unavailable; the choice still applies for this session.
    }
  }
  let includeNonBudget = $state<boolean>(loadIncludeNonBudget());
  // Home's "not in budget" hide switch (ADR 0019). Saved on this phone, reads and writes
  // guarded so the page still works when storage is unavailable.
  function loadHomeHideNonBudget(): boolean {
    try {
      return window.localStorage.getItem("openjot_home_hide_nonbudget") === "1";
    } catch {
      return false;
    }
  }
  function saveHomeHideNonBudget(next: boolean) {
    try {
      window.localStorage.setItem("openjot_home_hide_nonbudget", next ? "1" : "0");
    } catch {
      // Storage is unavailable; the choice still applies for this session.
    }
  }
  let homeHideNonBudget = $state<boolean>(loadHomeHideNonBudget());
  function toggleHomeHideNonBudget() {
    homeHideNonBudget = !homeHideNonBudget;
    saveHomeHideNonBudget(homeHideNonBudget);
  }
  // The sub-view Summary opens on: the Home quick buttons set it, every other way resets it.
  let summaryStartView = $state<"overview" | "budgets">("overview");
  let filterAccountIds = $state<string[]>([]);

  // The Language to paint before the saved settings load. A brand-new install starts in the
  // Language the shared rule chooses (the device's Language, else Thai), so its first frame is
  // already right. An existing install keeps starting in English exactly as it did before this
  // rule, so an update never flashes a different Language for it.
  const startupLanguage = firstRunState === "new" ? deviceLanguage() : "en";

  let settings = $state<AppSettings>({
    language: startupLanguage,
    monthStartDay: 1,
    weekStartDay: 0,
    defaultView: "monthly",
    allowSharedAlbum: false,
    ownerNames: [],
    aksonOcrApiKey: "",
    aksonOcrModel: "AksonOCR-preview",
    englishOcrEngine: "mlkit_latin",
    appLockEnabled: false,
    reminderEnabled: false,
    reminderTime: "20:00",
    priceFeedEnabled: true,
    editSplitTransactions: false,
  });
  // The saved settings have been read once (the reminder sync waits for this).
  let settingsReady = $state(false);

  // Settings AND scanned months are loaded: refreshAll sets settingsReady earlier.
  let appDataReady = $state(false);

  // Sync (docs/sync-screens.md, section 6). The controller holds what the screens show and the
  // actions they call; the runner decides when a run starts. Each names the other only inside a
  // function, so the two may be made in either order.
  const syncAvailable =
    typeof window !== "undefined" && typeof window.MooJotAndroid?.syncLoadKeys === "function";
  const syncController = createSyncController({
    api,
    keystore: windowKeystore(),
    runner: { now: (manual) => syncRunner.now(manual) },
    // Records were written by a run, so the screens read them again.
    onApplied: () => {
      refreshAll().catch((error: unknown) => console.error("sync refresh", error));
    },
  });
  const syncRunner = createSyncRunner({
    run: () => syncController.sync(),
    enabled: () => syncRunEnabled(get(syncController)),
    blocked: () => document.querySelector('[role="dialog"]') !== null,
    onResult: (status) => syncController.record(status),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (timer) => window.clearTimeout(timer),
  });
  let syncState = $state<SyncState>(get(syncController));
  $effect(() => syncController.subscribe((next) => (syncState = next)));
  const syncAttention = $derived(
    syncAvailable && syncNeedsAttention(syncState.status, syncState.recoveryKey !== null),
  );
  let syncStarted = false;
  // Once the first screens are in place, Sync is read and runs while the app is in front.
  $effect(() => {
    if (!appDataReady || syncStarted || !syncAvailable) return;
    syncStarted = true;
    void syncController.boot().then(() => {
      if (!document.hidden) syncRunner.visible();
    });
    const onVisibility = () => (document.hidden ? syncRunner.hidden() : syncRunner.visible());
    const onLocalWrite = () => syncRunner.localWrite();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(LOCAL_WRITE_EVENT, onLocalWrite);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(LOCAL_WRITE_EVENT, onLocalWrite);
    };
  });

  /**
   * Apply a settings read. Until the first-run check has saved a brand-new install's Language,
   * keep the Language the app started in, so a read that left the backend before that save cannot
   * flip the screen back to the old default while the welcome tour is being prepared.
   */
  function applySettings(s: AppSettings) {
    settings =
      firstRunState === "new" && !firstRunCheckDone ? { ...s, language: settings.language } : s;
  }

  // Opt-in app lock (#79), see $lib/appLock. On Android the app starts "checking" (a plain cover)
  // until the saved setting is read, so records never show before the prompt.
  //   checking: setting not read yet  · open: no cover  · away: in the background, covered
  //   locked: the lock card, waiting for the fingerprint or phone PIN
  let lockState = $state<"checking" | "open" | "away" | "locked">(hasAndroidBridge() ? "checking" : "open");
  // The copied-amount chip reads the clipboard only once the lock is gone (#1341).
  // "away" counts as locked: on return the page settles open or locked, and the chip waits for "open".
  $effect(() => appUnlocked.set(lockState === "open"));
  let unlocking = $state(false);
  let lockMessage = $state<string | null>(null);
  let hiddenAt: number | null = null;
  let accounts = $state<Account[]>([]);
  // The record filter hides an investment app the person has not added, so the 58 seeded
  // apps never crowd it (ADR 0014). Everything else keeps the full `accounts`, so a record
  // still names a Wallet that was removed later; WalletPicker hides disabled accounts itself.
  const visibleAccounts = $derived(
    accounts.filter((account) => account.kind !== "invest" || account.enabled),
  );
  // Only for a transfer row's pocket icon; the rows carry pocket ids, not names.
  let pockets = $state<PocketItem[]>([]);
  // A transfer row's buying side names the holding (ADR 0017), from the same wallets read.
  let holdings = $state<HoldingItem[]>([]);
  let categories = $state<Category[]>([]);
  let tags = $state<Tag[]>([]);
  let home = $state<HomePayload | null>(null);
  // Home's day groups after the "not in budget" switch. The rows, the hero, the pinned
  // header, the strip and each day's total all follow the switch (ADR 0019).
  const homeDayGroups = $derived(
    home === null ? [] : filterHomeGroups(home.dayGroups, homeHideNonBudget)
  );
  const homeHasNonBudget = $derived(
    (home?.dayGroups ?? []).some((group) =>
      group.records.some((record) =>
        record.kind === "spending"
          ? (record.outOfBudget === true || (record.nonBudgetSatang ?? 0) > 0)
          : record.kind === "income" && record.countsAsIncome === false
      )
    )
  );
  let summary = $state<SummaryPayload | null>(null);
  let compare = $state<ComparePayload | null>(null);
  let budgets = $state<BudgetItem[]>([]);

  let futureExpanded = $state<boolean>(false);
  let showFabMenu = $state<boolean>(false);
  let showRecordSheet = $state<boolean>(false);
  let recordLightboxOpen = $state<boolean>(false);
  let editingRecord = $state<RecordItem | null>(null);
  // A split opens read-only while Settings → Advanced → Edit split transactions is off (ADR 0022),
  // whichever list opened it: Home, search, a Summary list or Debts.
  const splitReadOnly = $derived(
    showRecordSheet && editingRecord !== null && isSplit(editingRecord) && !settings.editSplitTransactions,
  );
  let recordPreset = $state<RecordSheetPreset | null>(null);
  // A new salary, opened from the record sheet's Payslip button (ADR 0022). Editing a salary uses
  // showRecordSheet with the salary as editingRecord, and the page shows the Salary form for it.
  let showSalarySheet = $state<boolean>(false);
  let salarySheetPreset = $state<SalaryPreset | null>(null);
  // Where the sheet starts: a preset's own slot, else the last wallet used (or Cash). Each open
  // reads what was remembered again (showRecordSheet is the trigger), so a save shows on the next open.
  const sheetStart = $derived.by<WalletSlot>(() => {
    void showRecordSheet;
    return recordPreset?.accountId === undefined
      ? defaultRecordSlot(accounts, lastRecordSlot(), pockets)
      : { accountId: recordPreset.accountId, pocketId: recordPreset.pocketId };
  });
  // A new transfer with no wallet of its own starts on the pair it was last saved with (#1340).
  const startTransfer = $derived.by<TransferPair | null>(() => {
    void showRecordSheet;
    const bill = recordPreset?.payBill;
    if (bill !== undefined) return { from: sheetStart, to: { accountId: bill.cardId, pocketId: null } };
    return recordPreset?.accountId === undefined ? freshTransferPair() : null;
  });
  function freshTransferPair(): TransferPair | null {
    const last = lastTransferPair();
    return last === null ? null : usableTransfer(last, accounts, pockets);
  }
  /** The wallet a buy into this holding was last paid from, while that wallet is still usable. */
  function holdingStartSlot(holdingId: string): WalletSlot | null {
    const slot = holdingPayFrom(holdingId);
    return slot === null ? null : usableSlot(slot, accounts, pockets);
  }
  // The record sheet opens with the owed-back section already on (Debts, ADR 0013).
  let recordStartOwed = $state<boolean>(false);
  // ... or with "I need to pay this back" on (ADR 0015).
  let recordStartOwe = $state<boolean>(false);
  // Home reads the Debts screen again after a record's debts changed in its sheet.
  let debtsRefresh = $state<number>(0);
  let walletRefresh = $state<number>(0);
  // WalletView closes its own detail, reconcile and add-wallet panels on Android's Back.
  const walletBack = { current: null as (() => boolean) | null };
  // DebtsView closes its own sheets, menu and history section on Back before the tab changes.
  const debtsBack = { current: null as (() => boolean) | null };
  // SummaryView closes its category/tag records list on Back before the tab changes.
  const drilldownBack = { current: null as (() => boolean) | null };
  let showFilterSheet = $state<boolean>(false);
  let showRulesModal = $state<boolean>(false);
  let payeeRules = $state<PayeeRule[]>([]);
  let showSearch = $state<boolean>(false);
  let searchQuery = $state<string>("");
  let searchResults = $state<RecordItem[]>([]);
  // Guesses from the person's own confirmed history (src-tauri/src/suggest.rs), keyed by record.
  let categorySuggestions = $state<Map<string, CategorySuggestion>>(new Map());
  let suggestionPopup = $state<{
    record: RecordItem;
    suggestion: CategorySuggestion;
    top: number | null;
    bottom: number | null;
  } | null>(null);
  // The button that opened the popover, so focus can go back to the row when it closes.
  let suggestionTrigger: HTMLElement | null = null;
  // The row and day group the popover belongs to. After "Use it" or "Not this" the trigger is
  // removed with the guess, so focus moves to the row's own activation button instead.
  let suggestionRow: HTMLElement | null = null;
  let suggestionDayGroup: HTMLElement | null = null;
  let suggestionUseButton = $state<HTMLButtonElement | null>(null);
  // "Not this" hides a guess until the app closes; nothing is written to storage.
  const dismissedSuggestions = new Set<string>();
  // The quick category picker: the icon tap on a Home row, anchored like the guess popup.
  let categoryPicker = $state<{
    record: RecordItem;
    top: number | null;
    bottom: number | null;
  } | null>(null);
  // The icon button that opened the picker, so focus can go back to the row.
  let categoryPickerTrigger: HTMLElement | null = null;
  let categoryPickerDialog = $state<HTMLDivElement | null>(null);

  type ScanTrigger = "album" | "photo" | "auto";
  let isScanning = $state<boolean>(false);
  // A slip imported during this app session, so Home can offer the slips guide once the scan
  // has finished. It never resets: the guide opens when there is something new to explain.
  let slipsImportedThisSession = $state(false);
  // True only while an album scan owns the bridge, so a cancelled photo pick
  // (or a photo/shared import) cannot clear a different scan's state.
  let albumScanActive = $state(false);
  // Each entry (cold launch or returning to the app) asks for one auto scan.
  let pendingAutoScan = $state(true);
  let scanBanner = $state<string | null>(null);
  let stickyVisible = $state(false);
  // The Home peek lives in the hero until the compact header is pinned, then follows it.
  // Only one is on screen at a time: the first drops out of sight before the second pops up
  // (PeekRobot's `leaving` and `enter`), so the handover never shows two robots at once.
  let heroRobot = $state<"in" | "leaving" | "out">("in");
  let stickyRobot = $state<"out" | "in" | "leaving">("out");
  // The hero's copy has already handed over once, so it pops back rather than rises again.
  let heroRobotEnter = $state<"rise" | "pop">("rise");
  let robotSwapTimer: ReturnType<typeof setTimeout> | null = null;
  let lastStickyVisible = false;
  // The compact header's peek sits in the empty stretch between the month/total block and the
  // Summary button. The label, the total and the language change that stretch's width, so the
  // row is measured; `stickyPeekLeft` returns null when there is no room and the robot hides.
  let stickyRowEl = $state<HTMLDivElement | null>(null);
  let stickyMonthEl = $state<HTMLDivElement | null>(null);
  let stickySummaryEl = $state<HTMLDivElement | null>(null);
  let stickyPeekOffset = $state<number | null>(null);
  const stickyPeekSide = $derived<"left" | "right">(hand === "left" ? "right" : "left");
  let heroEl = $state<HTMLDivElement | null>(null);
  let openSwipeId = $state<string | null>(null);
  let pdfPrompt = $state<{ pdfBase64: string; wrong: boolean } | null>(null);
  let pdfPassword = $state("");
  let pdfBusy = $state(false);
  let scanStartPrompt = $state(false);
  let monthPicker = $state(false);
  let scannedMonths = $state<string[]>([]);
  let scanSinceSec = 0;
  let scanTotals = { imported: 0, duplicates: 0 };
  let scanTrigger: ScanTrigger = "album";
  const monthSheet = { current: null as (() => void) | null };
  const filterSheet = { current: null as (() => void) | null };
  const scanSheet = { current: null as (() => void) | null };
  let undoDelete = $state<{
    recordId: string;
    /** Which control asked for the delete, for the analytics event. */
    via: "swipe" | "sheet";
    home: HomePayload;
    summary: SummaryPayload | null;
    compare: ComparePayload | null;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  let deleteChain: Promise<void> = Promise.resolve();
  let scanChain: Promise<void> = Promise.resolve();
  let scanChainFailed = false;

  // A pull-to-refresh scan keeps its spinner, scan pose and "scanning" text up for
  // PULL_SCAN_MINIMUM_MS, so a scan that finds nothing still looks like it ran. Other scans
  // keep their native duration. `scanEpoch` is the scan's request counter: a wait that a
  // newer scan (or unmount) overtook must not clear the newer scan's state.
  let pullScanWanted = false;
  let scanStartedAt = 0;
  let scanMinimumMs = 0;
  let scanEpoch = 0;

  // The peek robot is decoration; the speech bubble only carries app messages such as
  // "Imported 3 new slips".
  let mascotSpeech = $state<string | null>(null);
  let mascotTimer: ReturnType<typeof setTimeout> | null = null;

  // Pull-to-refresh & hold state on Home
  let pullStartY = $state<number | null>(null);
  let pullDistance = $state<number>(0);
  let pullArmed = $state<boolean>(false);
  const PULL_THRESHOLD = 68;
  const SCAN_RING_RADIUS = 16;
  const SCAN_RING_LENGTH = 2 * Math.PI * SCAN_RING_RADIUS;
  // The ring fills between an 8px pull and the threshold; the circle follows the
  // finger but stops before the total's line.
  const pullProgress = $derived(
    Math.min(1, Math.max(0, (pullDistance - 8) / (PULL_THRESHOLD - 8)))
  );
  const pullIndicatorOffset = $derived(Math.min(24, Math.round(pullDistance * 0.35)));

  const lang = $derived(settings.language);

  // Guide sheets. `guidesSeen` is this app session only: closing without the tick shows the
  // guide again on the next launch, and never again in this one.
  type GuideMode = "auto" | "replay" | "prompt";
  let activeGuide = $state<{ id: GuideId; mode: GuideMode } | null>(null);
  let guidePinFailed = $state(false);
  let guideNotice = $state<string | null>(null);
  const guidesSeen = new Set<GuideId>();
  // The screen visit whose one automatic guide has already opened (see guideVisitKey).
  // Plain, not state: setting it must not re-run the guide effects.
  let autoGuideVisitKey: string | null = null;
  let guideVisitScreen = "";
  let guideVisitCount = 0;
  const guideCloser = { current: null as (() => void) | null };

  const anyModalOpen = $derived(
    showRecordSheet ||
    showSalarySheet ||
    showRulesModal ||
    showSearch ||
    showFilterSheet ||
    pdfPrompt !== null ||
    scanStartPrompt ||
    suggestionPopup !== null ||
    categoryPicker !== null ||
    monthPicker ||
    showOnboarding ||
    showWhatsNew ||
    activeGuide !== null ||
    lockState !== "open"
  );

  // The hero total keeps its old 30px line box and lets the bigger type overflow into the
  // orange space below it, so the header's height does not change. A long total shrinks to
  // fit the column instead of wrapping or running under the search and wallet buttons.
  let totalRowEl = $state<HTMLDivElement | null>(null);
  let totalAmountEl = $state<HTMLSpanElement | null>(null);
  let totalFontPx = $state(38);
  const TOTAL_FONT_MAX = 38;
  const TOTAL_FONT_MIN = 22;
  const totalText = $derived(
    formatBaht(homeDisplaySpendingSatang(home?.dayGroups ?? [], homeHideNonBudget), true)
  );

  // One strip bar per day of the period Home shows. The pure function owns the walking
  // and summing; this only hands it the period's records and today's local date. Showing
  // what is outside the budget counts the whole of each record, matching the rows.
  const spendingDays = $derived.by(() => {
    const h = home;
    if (h === null) return [];
    return spendingByDay(
      h.dayGroups.flatMap((group) => group.records),
      h.period.startDate,
      h.period.endDate,
      new Date(),
      !homeHideNonBudget
    );
  });
  const maxDaySatang = $derived(Math.max(1, ...spendingDays.map((day) => day.satang)));
  const todaySpend = $derived.by(() => {
    const day = spendingDays.find((entry) => entry.isToday);
    return day === undefined ? null : day.satang;
  });
  const spendStripAria = $derived(
    todaySpend === null
      ? t(lang, "spendStripAriaPast")
      : t(lang, "spendStripAria").replace("{amount}", formatBaht(todaySpend, true))
  );

  /** A bar's height in the 36px strip; a day with no spending keeps a 2px stub. */
  function barHeight(day: SpendDay): number {
    if (day.satang <= 0) return 2;
    return Math.max(3, Math.round((day.satang / maxDaySatang) * 36));
  }

  async function fitTotal() {
    const row = totalRowEl;
    const amount = totalAmountEl;
    if (row === null || amount === null) return;
    totalFontPx = TOTAL_FONT_MAX;
    await tick();
    const available = row.clientWidth;
    const natural = amount.scrollWidth;
    if (available > 0 && natural > available) {
      totalFontPx = Math.max(
        TOTAL_FONT_MIN,
        Math.floor((TOTAL_FONT_MAX * available) / natural) - 1
      );
    }
  }

  $effect(() => {
    void totalText;
    void totalRowEl;
    void totalAmountEl;
    // The eye button appears or disappears beside the total, changing the column's width.
    void homeHasNonBudget;
    void fitTotal();
  });

  $effect(() => {
    const onResize = () => void fitTotal();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  // First Home draw: placeholders until this period's data is in (or the load failed) AND
  // at least 900ms have passed, then the real rows enter once with the same drop. Fetching
  // is never delayed; waiting for `home` avoids flashing the empty month on a slow load.
  $effect(() => {
    if (!skeletonVisible || !((appDataReady && home !== null) || firstLoadFailed)) return;
    const wait = Math.max(0, 900 - (Date.now() - homeFirstMountAt));
    const timer = setTimeout(() => (skeletonVisible = false), wait);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (skeletonVisible) return;
    rowsEntering = true;
    const timer = setTimeout(() => (rowsEntering = false), 1200);
    return () => clearTimeout(timer);
  });

  // The scan indicator stays mounted for its 200ms fade when the scan ends.
  const scanBusy = $derived(isScanning || skeletonVisible || pullDistance > 8);
  const scanLoop = $derived(isScanning || skeletonVisible);
  let scanIndicatorShown = $state(false);
  $effect(() => {
    if (scanBusy) {
      scanIndicatorShown = true;
      return;
    }
    if (!scanIndicatorShown) return;
    const timer = setTimeout(() => (scanIndicatorShown = false), 200);
    return () => clearTimeout(timer);
  });

  // Apply theme attribute & sync Android status bar icon contrast cleanly per screen!
  $effect(() => {
    saveTheme(theme);
    saveHand(hand);
    // Android 12+: the system splash's background follows the saved theme on the next
    // cold start, so it hands over to app.html's static paint without a colour jump.
    window.MooJotAndroid?.setLaunchTheme?.(theme);
    const hasColoredTopBar =
      activeTab === "wallet" ||
      activeTab === "summary" ||
      activeTab === "debts" ||
      activeTab === "settings" ||
      showRecordSheet ||
      showSalarySheet ||
      showRulesModal ||
      showSearch ||
      recordLightboxOpen;
    const isLightStatusBar =
      theme === "pink-white" &&
      (lockState !== "open" || (!hasColoredTopBar && activeTab !== "home"));
    window.MooJotAndroid?.setStatusBarLight?.(isLightStatusBar);
  });

  // TalkBack reads Thai text with an English voice until the document language follows
  // the app's language. Runs on mount and whenever the saved language changes; app.html
  // keeps lang="en" only as the pre-hydration fallback.
  $effect(() => {
    applyDocumentLanguage(lang);
  });

  // The launcher icon follows the mascot, not the theme it was derived from before this
  // setting existed. On an upgraded install, match it once at startup; while Moo is hidden
  // this hands over the robot, so an install that saved Moo gets the robot icon on next onStop.
  onMount(() => syncMascotToNative($activeMascot));

  $effect(() => {
    setAnalyticsContext({ ui_language: lang, theme });
  });

  // One screen view per tab or Info page. The welcome tour tracks its own steps.
  $effect(() => {
    if (showOnboarding) return;
    trackScreen(activeTab === "settings" && settingsSubPage ? `settings/${settingsSubPage}` : activeTab);
  });

  // Pin the compact header once the monthly hero has left the viewport.
  // At scrollY === 0 the hero is on screen, so pull-to-refresh keeps the top.
  $effect(() => {
    if (activeTab !== "home") {
      stickyVisible = false;
      return;
    }
    const el = heroEl;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        stickyVisible = !!entry && !entry.isIntersecting && window.scrollY > 8;
      },
      { threshold: 0 }
    );
    observer.observe(el);
    const onScroll = () => {
      if (window.scrollY <= 2) stickyVisible = false;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  });

  $effect(() => {
    const el = homeMain;
    if (!el) return;
    const move = (event: TouchEvent) => onHomeTouchMove(event);
    el.addEventListener("touchmove", move, { passive: false });
    return () => el.removeEventListener("touchmove", move);
  });

  // PeekRobot's `peek-drop` runs for 300ms; the hero's copy is gone before the header's copy
  // pops up, and the other way round on the way back to the top.
  const ROBOT_HANDOVER_MS = 300;

  function cancelRobotSwap() {
    if (robotSwapTimer === null) return;
    clearTimeout(robotSwapTimer);
    robotSwapTimer = null;
  }

  $effect(() => {
    const shown = stickyVisible;
    if (shown === lastStickyVisible) return;
    lastStickyVisible = shown;
    cancelRobotSwap();
    // The header's copy pops up only once the hero's copy has dropped out of sight.
    const handOver = () => {
      heroRobot = "out";
      heroRobotEnter = "pop";
      stickyRobot = "in";
      robotSwapTimer = null;
    };
    if (shown) {
      stickyRobot = "out";
      if (prefersReducedMotion()) {
        handOver();
        return;
      }
      heroRobot = "leaving";
      robotSwapTimer = setTimeout(handOver, ROBOT_HANDOVER_MS);
      return cancelRobotSwap;
    }
    heroRobot = "in";
    if (prefersReducedMotion()) {
      stickyRobot = "out";
      return;
    }
    stickyRobot = "leaving";
    robotSwapTimer = setTimeout(() => {
      stickyRobot = "out";
      robotSwapTimer = null;
    }, ROBOT_HANDOVER_MS);
    return cancelRobotSwap;
  });

  // The compact header's peek is placed from the row as laid out: the month/total block and
  // the Summary group (Summary, plus the not-in-budget eye when it shows) set how wide the
  // empty stretch between them is, and both change with the period, the amount and the language.
  $effect(() => {
    const row = stickyRowEl;
    const text = stickyMonthEl;
    const button = stickySummaryEl;
    if (!row || !text || !button) return;
    const measure = () => {
      const style = getComputedStyle(row);
      const padLeft = Number.parseFloat(style.paddingLeft) || 0;
      const padRight = Number.parseFloat(style.paddingRight) || 0;
      const left = stickyPeekLeft({
        width: row.clientWidth - padLeft - padRight,
        textWidth: text.getBoundingClientRect().width,
        buttonWidth: button.getBoundingClientRect().width,
      });
      stickyPeekOffset = left === null ? null : (hand === "left" ? padRight : padLeft) + left;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(text);
    observer.observe(button);
    return () => observer.disconnect();
  });

  async function goToPeriod(offset: number) {
    monthPicker = false;
    if (offset === periodOffset) return;
    periodOffset = offset;
    stickyVisible = false;
    monthDrag = 0;
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    const request = ++periodRequest;
    const [h, sum, cmp, bdgs] = await Promise.all([
      api.getHomeData(offset, filterAccountIds),
      api.getSummaryData(offset, summaryKind, filterAccountIds, includeNonBudget),
      api.getCompareData(offset, summaryKind, 6, filterAccountIds, includeNonBudget),
      api.getBudgets(offset, filterAccountIds),
    ]);
    if (request !== periodRequest) return;
    takeHome(h, request);
    summary = sum;
    compare = cmp;
    budgets = bdgs;
  }

  function changePeriod(delta: number) {
    void goToPeriod(periodOffset + delta);
  }

  // The Home quick buttons decide Summary's first sub-view. Budgets only exist under
  // Spending, so asking for them returns Summary to Spending first.
  function openSummaryQuick(view: "overview" | "budgets") {
    summaryStartView = view;
    if (view === "budgets" && summaryKind !== "spending") {
      summaryKind = "spending";
      void refreshPeriodData();
    }
    activeTab = "summary";
  }

  function openMonthPicker() {
    monthPicker = true;
  }

  function celebrateMascot(msgEn: string, msgTh: string, durationMs = 3200) {
    // The peek robot is decoration; the bubble carries the app's message.
    mascotSpeech = lang === "th" ? msgTh : msgEn;
    if (mascotTimer) clearTimeout(mascotTimer);
    mascotTimer = setTimeout(() => {
      mascotSpeech = null;
    }, durationMs);
  }

  let homeMain = $state<HTMLElement | null>(null);
  let monthDrag = $state(0);
  let monthDragging = $state(false);
  let gesture: {
    x: number;
    y: number;
    axis: "undecided" | "h" | "v";
    pull: boolean;
    monthSwipe: boolean;
  } | null = null;
  let periodRequest = 0;

  function onHomeTouchStart(e: TouchEvent) {
    if (activeTab !== "home" || anyModalOpen) return;
    // A pull is decided by where the finger went down, not by where it ends up.
    const start = homeGestureStart(
      e.target instanceof Element ? e.target : null,
      window.scrollY <= 4
    );
    if (!start.pull && !start.monthSwipe) return;
    if (e.touches.length !== 1) return;
    gesture = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      axis: "undecided",
      pull: start.pull,
      monthSwipe: start.monthSwipe,
    };
    pullDistance = 0;
    pullArmed = false;
    monthDrag = 0;
    monthDragging = false;
  }

  function onHomeTouchMove(e: TouchEvent) {
    if (!gesture || anyModalOpen || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - gesture.x;
    const dy = e.touches[0].clientY - gesture.y;
    if (gesture.axis === "undecided") {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (gesture.axis === "h" && !gesture.monthSwipe) {
        // The drag began on a record row, button or link: its own horizontal
        // swipe-to-delete owns it, and the month must not move.
        gesture = null;
        return;
      }
    }
    if (gesture.axis === "h") {
      monthDragging = true;
      monthDrag = Math.max(-96, Math.min(96, dx));
      if (e.cancelable) e.preventDefault();
      return;
    }
    // The framed Demo leaves a vertical swipe to the page around it (ADR 0007).
    if (__OPENJOT_DEMO__ && window.self !== window.top) return;
    // A running scan disables only the pull: the month swipe above still works.
    if (!gesture.pull || isScanning) {
      pullDistance = 0;
      pullArmed = false;
      return;
    }
    if (dy <= 8) {
      pullDistance = 0;
      pullArmed = false;
      return;
    }
    pullDistance = Math.min(148, (dy - 8) * 0.5);
    pullArmed = pullDistance >= PULL_THRESHOLD;
    if (e.cancelable) e.preventDefault();
  }

  function onHomeTouchEnd() {
    if (gesture?.axis === "h") {
      const dx = monthDrag;
      gesture = null;
      monthDragging = false;
      monthDrag = 0;
      if (dx <= -48) void changePeriod(1);
      else if (dx >= 48) void changePeriod(-1);
      return;
    }
    const shouldScan = pullArmed && !isScanning;
    gesture = null;
    pullDistance = 0;
    pullArmed = false;
    if (shouldScan) {
      // Only the pull gesture asks for the minimum: every other entry keeps its own timing.
      pullScanWanted = true;
      void triggerSlipScan();
    }
  }

  function onHomeTouchCancel() {
    gesture = null;
    monthDragging = false;
    monthDrag = 0;
    pullDistance = 0;
    pullArmed = false;
  }

  function openOnboarding(firstRun: boolean) {
    // Only a brand-new install starts in the device language. A tour resumed after the
    // app was closed (or replayed) keeps the language already saved, including one the
    // user picked in Quick setup before closing.
    onboardingLanguage =
      firstRun && firstRunState === "new" ? deviceLanguage() : settings.language;
    if (firstRun) markOnboardingPending();
    onboardingReplay = !firstRun;
    showOnboarding = true;
  }

  function closeOnboarding(start: StageStart | null) {
    const firstRun = !onboardingReplay;
    markOnboardingDone();
    onboardingDone = true;
    // The first tour is the end of a fresh install: it has no "what's new" to catch up on.
    if (firstRun) markWhatsNewSeen();
    showOnboarding = false;
    activeTab = "home";
    settingsSubPage = null;
    // A widget button waits to open its sheet: the walk would cover it, so Home opens plainly
    // and no finish walk (nor its first greeting) runs.
    if (start && !pendingWidgetAction) {
      // The band becomes Home's hero and the robot walks to its peek, with Home's content
      // held hidden (the walk's own first frame) until that shot paints.
      launchContentOffset = 60;
      launchContentOpacity = 0;
      homeWalkStart = start;
    }
    // The first tour ends by reading the slips it just got access to, so nobody has to
    // start the scan again (#47). A replayed tour leaves scanning alone. That scan is
    // this entry's scan: do not follow it with another as soon as it finishes.
    if (firstRun && !isScanning && hasAndroidBridge() && window.MooJotAndroid?.hasGalleryPermission()) {
      pendingAutoScan = false;
      void startSlipScan(monthStartSec(1 - FIRST_SCAN_MONTHS));
    }
  }

  // First run: show the welcome tour unless this install already has data.
  $effect(() => {
    if (firstRunState === "done" || firstRunState === "returning") {
      if (firstRunState === "returning") markOnboardingDone();
      onboardingDone = true;
      firstRunCheckDone = true;
      return;
    }
    void (async () => {
      try {
        const [s, h, months] = await Promise.all([
          api.getSettings(),
          api.getHomeData(0),
          api.listScannedMonths(),
        ]);
        applySettings(s);
        const hasData = h.dayGroups.length > 0 || h.futureRecords.length > 0 || months.length > 0;
        if (firstRunState === "new" && hasData) {
          // Not a fresh install after all (its storage was cleared or restored): keep the
          // settings it saved instead of the rule's Language.
          settings = s;
          markOnboardingDone();
          onboardingDone = true;
          firstRunCheckDone = true;
          return;
        }
        if (firstRunState === "new") {
          // A brand-new install keeps the Language the rule chose, even if the welcome tour is
          // skipped or closed at once. Save it before the tour opens, so it survives a reload
          // and a later replay; from then on the person's choice owns it.
          const language = deviceLanguage();
          const next = { ...s, language };
          settings = next;
          try {
            await api.updateSettings(next);
          } catch (e) {
            console.warn("onboarding: could not save the startup language", e);
          }
        }
      } catch (e) {
        console.warn("onboarding: could not check existing data", e);
      }
      openOnboarding(true);
      firstRunCheckDone = true;
    })();
  });


  // ---- App lock (#79) ----
  function setRecentsHidden(hidden: boolean) {
    window.MooJotAndroid?.setRecentsHidden?.(hidden);
  }

  async function unlockApp() {
    if (unlocking) return;
    unlocking = true;
    lockMessage = null;
    const result = await requestUnlock({ reason: t(lang, "appLockReason"), title: "OpenJot" });
    unlocking = false;
    hiddenAt = null;
    if (result === "unlocked") {
      lockState = "open";
    } else if (result === "no-screen-lock") {
      // The phone's screen lock was removed after the app lock was turned on. There is nothing
      // to check against, so open rather than lock the person out of their only copy.
      await saveAppLock(false);
      lockState = "open";
      scanBanner = t(lang, "appLockTurnedOff");
      setTimeout(() => (scanBanner = null), 6000);
    } else {
      lockMessage = result === "lockout" ? t(lang, "appLockLockout") : null;
    }
  }

  /** Saves the lock switch on top of the stored settings, never on top of a stale copy. */
  async function saveAppLock(on: boolean) {
    const current = await api.getSettings();
    const next = { ...current, appLockEnabled: on };
    await api.updateSettings(next);
    settings = { ...settings, appLockEnabled: on };
    setRecentsHidden(on);
  }

  /**
   * The Info switch. Turning the lock on or off needs one successful unlock first; returns
   * why not, if not.
   */
  async function changeAppLock(on: boolean): Promise<string | null> {
    if (unlocking) return null;
    unlocking = true;
    hiddenAt = null;
    const result = await requestUnlock({
      reason: t(lang, on ? "appLockEnableReason" : "appLockDisableReason"),
      title: "OpenJot",
    });
    unlocking = false;
    const outcome = lockSwitchOutcome(on, result);
    if (!on && !outcome.save) {
      // Turning the lock off was not confirmed. If the app went away while the prompt was up,
      // do not leave it open for whoever picks the phone up next: lock on the way back.
      if (document.visibilityState === "hidden") {
        hiddenAt ??= Date.now();
        lockState = "away";
      } else if (lockOnReturn(settings.appLockEnabled, hiddenAt, Date.now())) {
        hiddenAt = null;
        lockState = "locked";
        void unlockApp();
      } else {
        hiddenAt = null;
      }
    }
    if (outcome.message) return t(lang, outcome.message);
    if (!outcome.save) return null;
    hiddenAt = null;
    try {
      await saveAppLock(on);
    } catch (error) {
      console.error("save app lock", error);
      return t(lang, on ? "appLockFailed" : "appLockOffFailed");
    }
    track("setting_changed", { setting: "app_lock", value: on ? "on" : "off" });
    return null;
  }

  /** Settings screens keep their own draft; the lock switch is saved separately, so keep it. */
  function withAppLock(next: AppSettings): AppSettings {
    return { ...next, appLockEnabled: settings.appLockEnabled };
  }

  // Launch: read the setting, then lock or open.
  $effect(() => {
    if (lockState !== "checking") return;
    void (async () => {
      try {
        const s = await api.getSettings();
        applySettings(s);
        setRecentsHidden(s.appLockEnabled);
        if (s.appLockEnabled) {
          lockState = "locked";
          void unlockApp();
          return;
        }
      } catch (error) {
        console.error("app lock: could not read settings", error);
      }
      lockState = "open";
    })();
  });

  // Background and back: cover when leaving; ask again only after more than a minute away.
  $effect(() => {
    const onLockVisibility = () => {
      if (!settings.appLockEnabled || lockState === "checking") return;
      // Android's prompt can pause the app; that alone is not "leaving". Remember when it went
      // away, though, so a failed turn-off prompt cannot leave the app unlocked on return.
      if (unlocking) {
        if (document.visibilityState === "hidden") hiddenAt ??= Date.now();
        return;
      }
      if (document.visibilityState === "hidden") {
        if (lockState === "open") {
          hiddenAt = Date.now();
          lockState = "away";
        }
        return;
      }
      if (lockState === "locked") {
        // Left while the lock card was up: offer the prompt again on the way back.
        void unlockApp();
        return;
      }
      if (lockState !== "away") return;
      if (lockOnReturn(settings.appLockEnabled, hiddenAt, Date.now())) {
        lockState = "locked";
        void unlockApp();
      } else {
        hiddenAt = null;
        lockState = "open";
      }
    };
    document.addEventListener("visibilitychange", onLockVisibility);
    return () => document.removeEventListener("visibilitychange", onLockVisibility);
  });

  // ---- Daily reminder (#80) ----
  // Keep Android's copy (DailyReminder.kt) in step with the saved setting and the language.
  $effect(() => {
    if (!settingsReady) return;
    const c = reminderConfig(settings);
    window.MooJotAndroid?.configureReminder?.(c.enabled, c.hour, c.minute, c.title, c.body);
  });

  /** Something was jotted or scanned today: the reminder stays quiet until tomorrow. */
  function noteJotted() {
    window.MooJotAndroid?.markJotted?.(localDateKey(new Date()));
  }

  /** Android 13+ asks for notification permission; older versions already allow it. */
  function ensureNotificationPermission(): Promise<boolean> {
    const bridge = window.MooJotAndroid;
    if (!bridge?.requestNotificationPermission) return Promise.resolve(false);
    if (bridge.hasNotificationPermission?.()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const onAnswer = (ev: Event) => {
        window.removeEventListener("moojot:notification-permission", onAnswer);
        resolve(Boolean((ev as CustomEvent<{ granted?: boolean }>).detail?.granted));
      };
      window.addEventListener("moojot:notification-permission", onAnswer);
      bridge.requestNotificationPermission?.();
    });
  }

  /** The Info reminder switch and time. Returns why it couldn't change, or null. */
  async function changeReminder(enabled: boolean, time: string): Promise<string | null> {
    if (enabled && !(await ensureNotificationPermission())) return t(lang, "reminderNoPermission");
    try {
      // On top of the stored settings, never on top of a stale copy.
      const current = await api.getSettings();
      await api.updateSettings({ ...current, reminderEnabled: enabled, reminderTime: time });
    } catch (error) {
      console.error("save daily reminder", error);
      return t(lang, "error");
    }
    if (enabled !== settings.reminderEnabled) {
      track("setting_changed", { setting: "daily_reminder", value: enabled ? "on" : "off" });
    }
    settings = { ...settings, reminderEnabled: enabled, reminderTime: time };
    return null;
  }

  /** Settings screens keep their own draft; the reminder is saved separately, so keep it. */
  function withReminder(next: AppSettings): AppSettings {
    return { ...next, reminderEnabled: settings.reminderEnabled, reminderTime: settings.reminderTime };
  }

  // ---- Home-screen widget (#81) ----
  // The widget shows one thing: the streak of days OpenJot was opened, which is the habit that
  // brings people in (an open scans new slips). Opening the app counts on start and whenever it
  // comes back to the foreground, even while the lock screen is up; the Info hub shows it too,
  // so it is reactive.
  let openStreak = $state<OpenStreak | null>(loadOpenStreak());

  // Recording an open only reads the clock and storage, so this runs once on mount; the widget is
  // written once settings have loaded (below), so it is drawn in the person's language.
  onMount(() => {
    const markOpen = () => {
      if (document.visibilityState !== "visible") return;
      const today = localDateKey(new Date());
      const first = launchGreetingKind === null;
      if (first) {
        // Read the streak before today's open: that is what tells a first open from the
        // next day and from a return after a gap.
        launchGreetingKind = greetingKind(openStreak, today);
        launchGreetingPart = dayPart(new Date().getHours());
      }
      openStreak = recordOpen(openStreak, today);
      if (first) launchGreetingDays = openStreak.days;
      saveOpenStreak(openStreak);
      if (untrack(() => settingsReady)) void syncWidget(openStreak);
    };
    markOpen();
    document.addEventListener("visibilitychange", markOpen);
    return () => document.removeEventListener("visibilitychange", markOpen);
  });

  // The intro owns the static paint while it runs (LaunchIntro removes it on mount); when
  // it does not play, the page clears the attribute the inline script in app.html set.
  onMount(() => {
    if (!showLaunchIntro) document.documentElement.removeAttribute("data-launch");
  });

  // The launch waits for the app to be open: on Android the lock setting is read first
  // (lockState "checking", a plain cover), and with the app lock on, the intro would
  // otherwise play unseen behind the lock card and spend today's walk. Until then the static
  // paint stays up over the checking cover; a lock card removes it, or it would cover the card.
  let launchStarted = $state(false);
  $effect(() => {
    if (lockState === "locked" || lockState === "away") {
      document.documentElement.removeAttribute("data-launch");
      document.getElementById("launch-paint")?.remove();
    }
    if (lockState !== "open" || launchStarted) return;
    launchStarted = true;
    if (showLaunchIntro && launchVariant === "walk") saveLastWalkDay(launchToday);
    // Reduced motion plays no intro, but the hello is words, not motion: it still shows,
    // without the wave or the pop. The screenshot fixture's escape hatch suppresses it.
    if (coldStart && !introAllowed && launchVariant !== "tour" && !skipIntroFlag()) {
      scheduleLaunchGreeting(600);
    }
  });

  // The hello waits for Home and for the spot to be free: the first tour's scan or an import
  // message can still be up for seconds. Leaving Home before it shows drops it.
  $effect(() => {
    if (!launchGreetingPending) return;
    if (activeTab !== "home") {
      launchGreetingPending = false;
      return;
    }
    if (isScanning || scanBanner || mascotSpeech) return;
    launchGreetingPending = false;
    showLaunchGreeting();
  });

  // A widget button opened the app ("+ Jot", "Scan"): go straight to it, no launch.
  $effect(() => {
    if (!pendingWidgetAction || !showLaunchIntro || launchStarted) return;
    showLaunchIntro = false;
    launchContentOffset = 0;
    launchContentOpacity = 1;
    document.documentElement.removeAttribute("data-launch");
    document.getElementById("launch-paint")?.remove();
  });

  // Settings loaded, or the language or theme changed: redraw the widget's words and colours.
  $effect(() => {
    if (!settingsReady) return;
    void syncWidget(openStreak);
  });

  async function syncWidget(streak: OpenStreak | null) {
    const bridge = window.MooJotAndroid;
    if (!bridge?.updateWidget) return;
    try {
      bridge.updateWidget(JSON.stringify(widgetSnapshot(streak, { lang, theme })));
    } catch (error) {
      console.error("widget sync", error);
    }
  }

  function guideStorage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  // Home's two slip cards ride in the announcements carousel as its first slides. Each card
  // reports whether it draws anything right now, so the slide hides when it does not and the
  // dots count only the cards on screen.
  let slipRereadShown = $state(false);
  let slipFeedbackShown = $state(false);
  const announcementLeadCount = $derived(
    (slipRereadShown ? 1 : 0) + (slipFeedbackShown ? 1 : 0),
  );

  let announcementStore = $state(readAnnouncementStore(guideStorage()));

  // Google Play's update is native state. "Not now", or declining Play's dialog, hides the card
  // for that version; a download or a finished one dismissed here stays hidden for this launch.
  let appUpdate = $state<AppUpdateState>({ state: "none" });
  let appUpdateDismissed = $state(readDismissedVersion(guideStorage()));
  let appUpdateHiddenState = $state<"downloading" | "downloaded" | null>(null);
  const updateCardShown = $derived(
    showUpdateCard(appUpdate, appUpdateDismissed) && appUpdateHiddenState !== appUpdate.state,
  );
  $effect(() => {
    const onChange = (event: Event) => {
      const declined = (event as CustomEvent<{ declined?: boolean } | null>).detail?.declined === true;
      appUpdate = readAppUpdateState();
      if (declined && appUpdate.state === "available") {
        writeDismissedVersion(guideStorage(), appUpdate.versionCode);
        appUpdateDismissed = appUpdate.versionCode;
      }
    };
    appUpdate = readAppUpdateState();
    window.addEventListener(APP_UPDATE_EVENT, onChange);
    return () => window.removeEventListener(APP_UPDATE_EVENT, onChange);
  });

  // Nothing until Home and the settings have loaded: a debt or a reminder that is already on
  // would otherwise show its invitation for a moment and make the row jump.
  const announcements = $derived(
    !settingsReady || home === null
      ? []
      : homeAnnouncements({
          onboarding: showOnboarding,
          update: updateCardShown,
          whatsNew: whatsNewBanner.length > 0,
          feedback: showFeedbackCard,
          store: announcementStore,
          hasDebts: home.openDebtCount > 0 || home.oweDebtCount > 0,
          widgetPlaced: widgetCount() > 0,
          reminderOn: settings.reminderEnabled,
          phone: !__OPENJOT_DEMO__,
        }),
  );

  // An invitation is finished once its flow opens, from the card or from anywhere else.
  // The store is read without tracking so writing it cannot run this effect again.
  $effect(() => {
    const tab = activeTab;
    const guideId = activeGuide?.id;
    if (tab !== "wallet" && tab !== "debts" && guideId !== "widget" && guideId !== "reminder") return;
    untrack(() => {
      let next = announcementStore;
      if (tab === "wallet") next = markInviteDone(next, "wallet");
      if (tab === "debts") next = markInviteDone(next, "debts");
      if (guideId === "widget") next = markInviteDone(next, "widget");
      if (guideId === "reminder") next = markInviteDone(next, "reminder");
      if (next === announcementStore) return;
      announcementStore = next;
      writeAnnouncementStore(guideStorage(), next);
    });
  });

  /**
   * The tour, the launch shot and any other sheet. An open guide counts, so two never stack.
   * The Site's Demo never opens a guide or the reminder prompt by itself: a visitor is trying the
   * app, and Info › How to still opens each one.
   */
  function guidesBlocked(): boolean {
    return (
      __OPENJOT_DEMO__ ||
      showOnboarding ||
      showLaunchIntro ||
      homeWalkStart !== null ||
      launchContentAnimates ||
      anyModalOpen
    );
  }

  function openGuide(id: GuideId, mode: GuideMode) {
    if (mode === "auto") {
      guidesSeen.add(id);
      autoGuideVisitKey = guideVisitKey();
    }
    guidePinFailed = false;
    guideNotice = null;
    activeGuide = { id, mode };
  }

  /**
   * One key per screen visit: `${count}:${activeTab}:${summaryStartView}`. The count goes up
   * whenever the screen changes, so coming back to Home later is a new visit, not the one
   * whose guide already opened. Every guide effect reads it, so each screen change is seen.
   */
  function guideVisitKey(): string {
    const screen = `${activeTab}:${summaryStartView}`;
    if (screen !== guideVisitScreen) {
      guideVisitScreen = screen;
      guideVisitCount += 1;
    }
    return `${guideVisitCount}:${screen}`;
  }

  function autoGuideAllowed(id: GuideId, store: GuideStore): boolean {
    return mayOpenGuide({
      replay: false,
      dismissed: store.dismissed[id] === true,
      shownThisSession: guidesSeen.has(id),
      blocked: false,
    });
  }

  /** The first Home or Wallet feature guide that may open on this visit, or null. */
  function featureGuideToOpen(store: GuideStore): GuideId | null {
    const screenId = guideForScreen(activeTab, summaryStartView);
    return (
      featureGuidesFor({
        tab: activeTab,
        slipsImported: slipsImportedThisSession,
        scanning: isScanning,
        homeHasNonBudget,
        screenGuideWillOpen: screenId !== null && autoGuideAllowed(screenId, store),
      }).find((id) => autoGuideAllowed(id, store)) ?? null
    );
  }

  function openAnnouncement(id: AnnouncementId) {
    if (id === "update") {
      if (appUpdate.state === "downloaded") completeAppUpdate();
      else startAppUpdate();
      return;
    }
    if (id === "whats-new") {
      const version = whatsNewBanner[0]?.version;
      openWhatsNewPage();
      if (version) hideWhatsNewBanner(version);
      return;
    }
    if (id === "wallet") {
      activeTab = "wallet";
      return;
    }
    if (id === "debts") {
      activeTab = "debts";
      return;
    }
    if (id === "widget") {
      openGuide("widget", "replay");
      return;
    }
    if (id === "reminder") {
      openGuide("reminder", "prompt");
      return;
    }
    void sendFeedbackFromCard();
  }

  function dismissAnnouncement(id: AnnouncementId) {
    if (id === "update") {
      if (appUpdate.state === "available") {
        writeDismissedVersion(guideStorage(), appUpdate.versionCode);
        appUpdateDismissed = appUpdate.versionCode;
      } else if (appUpdate.state === "downloading" || appUpdate.state === "downloaded") {
        appUpdateHiddenState = appUpdate.state;
      }
      return;
    }
    if (id === "whats-new") {
      const version = whatsNewBanner[0]?.version;
      if (version) hideWhatsNewBanner(version);
      return;
    }
    if (id === "feedback") {
      updateFeedbackCard({ dismissed: true });
      return;
    }
    const next = markInviteDone(announcementStore, id);
    if (next === announcementStore) return;
    announcementStore = next;
    writeAnnouncementStore(guideStorage(), next);
  }

  function finishGuide(dontShowAgain: boolean) {
    const current = activeGuide;
    if (!current) return;
    if (dontShowAgain) {
      const storage = guideStorage();
      writeGuideStore(storage, dismissGuide(readGuideStore(storage), current.id));
    }
    if (current.mode === "prompt") markReminderPrompted(guideStorage());
    activeGuide = null;
    guideNotice = null;
  }

  /** The Demo and the browser cannot pin. A real phone can, until a tap reports otherwise. */
  const widgetPinOffered = $derived(
    !__OPENJOT_DEMO__ && typeof window.MooJotAndroid?.requestPinWidget === "function",
  );

  function guidePrimary(dontShowAgain: boolean) {
    const current = activeGuide;
    if (!current) return;
    if (current.mode === "prompt") {
      void acceptReminderPrompt(dontShowAgain);
      return;
    }
    if (current.id === "widget" && widgetPinOffered && !guidePinFailed) {
      if (requestPinWidget()) finishGuide(dontShowAgain);
      else guidePinFailed = true;
      return;
    }
    finishGuide(dontShowAgain);
  }

  async function acceptReminderPrompt(dontShowAgain: boolean) {
    markReminderPrompted(guideStorage());
    if (dontShowAgain) {
      const storage = guideStorage();
      writeGuideStore(storage, dismissGuide(readGuideStore(storage), "reminder"));
    }
    const time = /^\d{2}:\d{2}$/.test(settings.reminderTime) ? settings.reminderTime : "20:00";
    const reason = await changeReminder(true, time);
    if (reason) {
      guideNotice = reason;
      return;
    }
    activeGuide = null;
    guideNotice = null;
  }

  // A screen's guide, the first time it opens this session, unless the person ticked it away.
  $effect(() => {
    if (autoGuideVisitKey === guideVisitKey()) return;
    const id = guideForScreen(activeTab, summaryStartView);
    if (!id || guidesBlocked()) return;
    const store = readGuideStore(guideStorage());
    if (!autoGuideAllowed(id, store)) return;
    openGuide(id, "auto");
  });

  // A guide for something the person just met: imported slips or money outside the budget on
  // Home, investments on Wallet. The candidates are tried in order, so a dismissed guide falls
  // through to the next. The widget guide below is Home's last automatic guide.
  $effect(() => {
    if (autoGuideVisitKey === guideVisitKey() || guidesBlocked()) return;
    const store = readGuideStore(guideStorage());
    const id = featureGuideToOpen(store);
    if (id) openGuide(id, "auto");
  });

  // The widget guide, on a launch that already has a streak and no widget placed.
  $effect(() => {
    if (activeTab !== "home" || guidesBlocked()) return;
    if (autoGuideVisitKey === guideVisitKey()) return;
    const store = readGuideStore(guideStorage());
    if (featureGuideToOpen(store) !== null) return;
    if (
      !shouldShowWidgetGuide({
        streakDays: openStreak?.days ?? 0,
        widgetCount: widgetCount(),
        dismissed: store.dismissed.widget === true,
        shownThisSession: guidesSeen.has("widget"),
        blocked: false,
      })
    ) {
      return;
    }
    openGuide("widget", "auto");
  });

  // An unfinished balance session from a moment ago reopens on the Wallet tab, as Continue
  // would open it, once the launch shot, the tour and every sheet are out of the way. It is
  // checked once per page load; a widget tap keeps Home and skips the check.
  let sessionReopenChecked = false;
  let walletReopen = $state(false);
  $effect(() => {
    if (sessionReopenChecked) return;
    if (showLaunchIntro || homeWalkStart !== null || launchContentAnimates || anyModalOpen) return;
    if (!firstRunCheckDone || !onboardingDone || whatsNewLaunch === null || pendingWidgetAction !== null) return;
    sessionReopenChecked = true;
    // Only from Home: a What's new action or a tab the person already chose keeps its place.
    if (activeTab !== "home") return;
    const now = new Date();
    if (!shouldReopen(loadSession(now), now)) return;
    activeTab = "wallet";
    // This Wallet visit is the session's, so no guide opens over its step.
    autoGuideVisitKey = guideVisitKey();
    walletReopen = true;
  });
  // A reopen that never reached WalletView (the person left Wallet first) does not wait for
  // the next visit.
  $effect(() => {
    if (activeTab !== "wallet") walletReopen = false;
  });

  // A widget button opened the app: "+ Jot" opens a new record, "Scan" scans slips. It waits
  // until the app is open (after the lock, if it is on) and the welcome tour is closed.
  let pendingWidgetAction = $state<WidgetAction | null>(null);
  $effect(() => {
    const take = () => {
      const action = parseWidgetAction(window.MooJotAndroid?.takeWidgetAction?.());
      if (action) pendingWidgetAction = action;
    };
    take();
    window.addEventListener("moojot:widget-action", take);
    return () => window.removeEventListener("moojot:widget-action", take);
  });

  // The optional Trajectonomics account is native state, so every change and every return to
  // the app re-reads it. Signing in never touches the typed name or anything else here.
  $effect(() => {
    if (!platformAvailable) return;
    const read = () => {
      platform = readPlatformState();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    window.addEventListener(PLATFORM_AUTH_EVENT, read);
    document.addEventListener("visibilitychange", onVisible);
    read();
    return () => {
      window.removeEventListener(PLATFORM_AUTH_EVENT, read);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });
  $effect(() => {
    if (lockState !== "open" || showOnboarding || showWhatsNew || !pendingWidgetAction) return;
    const action = pendingWidgetAction;
    pendingWidgetAction = null;
    sessionReopenChecked = true;
    untrack(() => {
      activeTab = "home";
      if (action === "add") {
        editingRecord = null;
        recordLightboxOpen = false;
        recordPreset = null;
        recordStartOwed = false;
        recordStartOwe = false;
        showFabMenu = false;
        showRecordSheet = true;
      } else {
        void triggerSlipScan();
      }
    });
  });

  // Scan new slips on entry: cold launch, or coming back to a visible app. The flag
  // stays pending until everything that could cover Home has settled, then it is
  // consumed once, whether or not this entry turns out to be due for a scan.
  $effect(() => {
    if (!pendingAutoScan || !appDataReady || !firstRunCheckDone || !onboardingDone) return;
    // The app version is still being read, so the What's New sheet may be about to open.
    if (whatsNewLaunch === null) return;
    if (anyModalOpen || isScanning || pendingWidgetAction) return;
    pendingAutoScan = false;
    if (__OPENJOT_DEMO__ || !hasAndroidBridge() || !window.MooJotAndroid) return;
    if (!window.MooJotAndroid?.hasGalleryPermission?.()) return;
    if (!autoScanDue(loadLastScanAt(), Date.now())) return;
    const since = autoScanSinceSec(scannedMonths, settings.monthStartDay, Date.now());
    void startSlipScan(since, "auto");
  });

  // Post the recurring records that have come due, so Home shows them.
  async function postDueRecurring(): Promise<number> {
    try {
      return await api.postDueRecurringRecords();
    } catch (error) {
      console.error("post due recurring records", error);
      return 0;
    }
  }

  let photosPruned = false;

  /**
   * Once per app start, after the database is open: drop photo files nothing points at
   * (ADR 0015). Android keeps a file from the last day, so a just-picked photo survives.
   */
  async function pruneUnusedPhotos(): Promise<void> {
    if (photosPruned) return;
    if (typeof window.MooJotAndroid?.prunePhotos !== "function") return;
    photosPruned = true;
    try {
      prunePhotos(await api.photoPathsInUse());
    } catch (error) {
      console.error("prune photos", error);
    }
  }

  async function refreshAll() {
    await postDueRecurring();
    void pruneUnusedPhotos();
    const [s, accs, cats, tgs] = await Promise.all([
      api.getSettings(),
      api.getAccounts(),
      api.getCategories(),
      api.getTags(),
    ]);
    applySettings(s);
    settingsReady = true;
    accounts = accs;
    categories = cats;
    tags = tgs;
    await refreshPockets();
    scannedMonths = await api.listScannedMonths();
    appDataReady = true;
    await refreshPeriodData();
    // Once the app data is in place, fetch any due investment prices (ADR 0014) without waiting.
    void syncPrices();
  }

  /**
   * The pockets and holdings behind transfer rows, from the same `get_wallets` call
   * WalletView makes. Home reloads them when it comes back from the Wallet tab,
   * where a pocket can be added, renamed or recoloured, and a buy can add a holding.
   */
  function takeWalletRows(payload: WalletsPayload) {
    pockets = payload.wallets.flatMap((wallet) => wallet.pockets);
    holdings = payload.wallets.flatMap((wallet) => wallet.holdings);
  }

  async function refreshPockets() {
    try {
      takeWalletRows(await api.getWallets());
    } catch (error) {
      // A failed read only costs the pocket discs and holding names; rows still show their wallets.
      console.error("load wallets for transfer rows", error);
    }
  }

  /**
   * Asks the app for any due public price file (ADR 0014) and reloads the Wallet's own data when
   * newer prices arrived. It never throws and never blocks a screen: a failure leaves the last
   * stored prices in place.
   */
  async function syncPrices() {
    try {
      const report = await api.refreshPrices();
      if (report.stored > 0) walletRefresh += 1;
    } catch (error) {
      console.error("refresh prices", error);
    }
  }

  // The Wallet tab asks on every visit; the app's own six-hour check makes this cheap.
  $effect(() => {
    if (activeTab === "wallet" && appDataReady) void syncPrices();
  });

  async function refreshPeriodData() {
    // A scan finishing while someone swipes months must not write that month's
    // data over the new one: the same request counter as goToPeriod rules both.
    walletRefresh += 1;
    const request = ++periodRequest;
    const offset = periodOffset;
    const [h, sum, cmp, bdgs] = await Promise.all([
      api.getHomeData(offset, filterAccountIds),
      api.getSummaryData(offset, summaryKind, filterAccountIds, includeNonBudget),
      api.getCompareData(offset, summaryKind, 6, filterAccountIds, includeNonBudget),
      api.getBudgets(offset, filterAccountIds),
    ]);
    if (request !== periodRequest || offset !== periodOffset) return;
    takeHome(h, request);
    summary = sum;
    compare = cmp;
    budgets = bdgs;
  }

  // The Summary tick changes both totals and breakdowns; budgets never include the money.
  function changeIncludeNonBudget(next: boolean) {
    includeNonBudget = next;
    saveIncludeNonBudget(next);
    void refreshPeriodData();
  }

  async function handleCandidates(candidates: SlipScanCandidate[], trigger: "photo" | "shared") {
    try {
      const report: SlipScanReport = await api.importSlipCandidates(candidates);
      noteJotted();
      if (trigger === "photo") noteSuccessfulScan();
      track("slip_scan_finished", { trigger, imported: report.imported, duplicates: report.duplicates });
      if (report.imported > 0) slipsImportedThisSession = true;
      scanBanner =
        lang === "th"
          ? `สแกน ${report.scanned} · นำเข้า ${report.imported} · ซ้ำ ${report.duplicates}`
          : `Scanned ${report.scanned} · Imported ${report.imported} · Dup ${report.duplicates}`;
      await refreshPeriodData();
      celebrateMascot(
        report.imported > 0
          ? countLabel(report.imported, "en", "importedSlipsOne", "importedSlips")
          : "All slips are up to date!",
        report.imported > 0
          ? countLabel(report.imported, "th", "importedSlipsOne", "importedSlips")
          : "สลิปทั้งหมดอัปเดตล่าสุดแล้ว!",
      );
    } catch (e) {
      track("slip_scan_failed", { trigger });
      scanBanner = `Scan error: ${String(e)}`;
    } finally {
      // A photo or shared import is not an album scan: don't release a scan
      // that is still in flight behind it.
      if (!albumScanActive) isScanning = false;
      setTimeout(() => (scanBanner = null), 4500);
    }
  }

  // Month helpers follow the "Month starts on" period, like the backend. Scanned
  // months are stored as "YYYY-MM" keys: the calendar month a period starts in.
  function monthStartSec(offset: number): number {
    return Math.floor(monthPeriod(offset, settings.monthStartDay).start.getTime() / 1000);
  }

  function periodLabel(period: MonthPeriod): string {
    if (clampMonthStartDay(settings.monthStartDay) !== 1) return periodRangeLabel(period);
    return period.start.toLocaleDateString(lang === "th" ? "th-TH" : "en-US", {
      month: "short",
      year: "2-digit",
    });
  }

  function monthLabel(offset: number): string {
    return periodLabel(monthPeriod(offset, settings.monthStartDay));
  }

  function monthKey(offset: number): string {
    return monthPeriod(offset, settings.monthStartDay).key;
  }

  function formatMonthKey(key: string): string {
    const period = periodForKey(key, settings.monthStartDay);
    return period ? periodLabel(period) : key;
  }

  function monthKeysFromSince(sinceSec: number): string[] {
    return periodKeysSince(new Date(sinceSec * 1000), settings.monthStartDay);
  }

  async function triggerSlipScan() {
    showFabMenu = false;
    const fromPull = pullScanWanted;
    pullScanWanted = false;
    if (isScanning) return;
    if (!hasAndroidBridge() || !window.MooJotAndroid) {
      scanBanner =
        lang === "th"
          ? "การสแกนอัลบั้มสลิปใช้งานได้บนแอป Android"
          : "Gallery slip scanning runs on the Android app.";
      setTimeout(() => (scanBanner = null), 3500);
      return;
    }
    if (!window.MooJotAndroid.hasGalleryPermission()) {
      window.MooJotAndroid.requestGalleryPermission();
      return;
    }
    if (!scannedMonths.includes(monthKey(periodOffset))) {
      // The person is choosing how far back to scan: closing the sheet must not scan anyway.
      pendingAutoScan = false;
      scanStartPrompt = true;
      return;
    }
    await startSlipScan(
      monthStartSec(periodOffset),
      "album",
      fromPull ? PULL_SCAN_MINIMUM_MS : 0
    );
  }

  async function startSlipScan(sinceSec: number, trigger: ScanTrigger = "album", minimumMs = 0) {
    if (isScanning || !window.MooJotAndroid) return;
    scanEpoch += 1;
    scanStartedAt = performance.now();
    scanMinimumMs = minimumMs;
    scanSinceSec = sinceSec;
    scanStartPrompt = false;
    isScanning = true;
    albumScanActive = true;
    scanTotals = { imported: 0, duplicates: 0 };
    scanChainFailed = false;
    scanTrigger = trigger;
    track("slip_scan_started", { trigger });
    scanBanner = lang === "th" ? "กำลังสแกนสลิปใหม่..." : "Scanning new slips...";
    try {
      const [keywords, knownIds] = await Promise.all([
        api.getAlbumScanKeywords(),
        api.listKnownSlipMediaIds(),
      ]);
      window.MooJotAndroid.scanBankSlips(
        JSON.stringify(keywords),
        settings.allowSharedAlbum,
        sinceSec,
        JSON.stringify(knownIds)
      );
    } catch (error) {
      // The bridge never answered, so no batch `done` will clear the state.
      albumScanActive = false;
      isScanning = false;
      scanChainFailed = true;
      track("slip_scan_failed", { trigger });
      scanBanner = String(error);
      setTimeout(() => (scanBanner = null), 3500);
    }
  }

  function triggerPickPhoto() {
    showFabMenu = false;
    if (hasAndroidBridge() && window.MooJotAndroid) {
      isScanning = true;
      // Kotlin answers a cancelled pick with moojot:pick-ended. An album scan
      // keeps its own trigger, so a concurrent photo pick cannot relabel it.
      if (!albumScanActive) scanTrigger = "photo";
      track("slip_scan_started", { trigger: "photo" });
      window.MooJotAndroid.pickSlipPhoto(false);
    }
  }

  // Tapping the tab that is already selected scrolls back to the top of it.
  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  // Reset scroll position to top when switching bottom tabs
  $effect(() => {
    void activeTab;
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  });

  // Lock background body scroll whenever any fullscreen modal/sheet is open
  $effect(() => {
    if (typeof document !== "undefined") {
      document.body.style.overflow = anyModalOpen ? "hidden" : "";
    }
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.overflow = "";
      }
    };
  });

  // Wire Android hardware/gesture Back button handler
  $effect(() => {
    window.__moojotHandleBack = () => {
      // Back with the soft keyboard up closes the keyboard, not the screen behind it.
      // MainActivity hides the IME first; this covers a WebView whose inset check lags the
      // press, so a field still holding focus blurs and the screen stays put.
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
      ) {
        active.blur();
        return "handled";
      }
      // The lock card covers everything: Back only leaves the app, never moves the screen
      // under it, and never closes a guide or sheet hidden behind it.
      if (lockState !== "open") return `root:${lang}`;
      // A guide covers the screen. Back closes it the same way as Got it, tick included.
      if (guideCloser.current) {
        guideCloser.current();
        return "handled";
      }
      // An on-screen number pad covers the sheet it belongs to: Back closes the pad and
      // leaves the sheet up, exactly like its Done button.
      if (claimBack()) return "handled";
      // A category guess is a dialog over Home, so Back closes it before anything else.
      if (suggestionPopup !== null) {
        closeSuggestionPopup();
        return "handled";
      }
      // The quick category picker is the same kind of dialog, closed without saving.
      if (categoryPicker !== null) {
        closeCategoryPicker();
        return "handled";
      }
      // The tour covers everything else, so Back belongs to it first.
      if (showOnboarding) {
        onboardingBack?.();
        return "handled";
      }
      if (showWhatsNew) {
        whatsNewSheet.current?.();
        return "handled";
      }
      if (monthPicker) {
        monthSheet.current?.();
        return "handled";
      }
      if (scanStartPrompt) {
        scanSheet.current?.();
        return "handled";
      }
      if (pdfPrompt) {
        pdfPrompt = null;
        pdfPassword = "";
        return "handled";
      }
      if (recordLightboxOpen) {
        recordLightboxOpen = false;
        return "handled";
      }
      if (showRecordSheet) {
        showRecordSheet = false;
        editingRecord = null;
        recordStartOwed = false;
        recordStartOwe = false;
        return "handled";
      }
      if (showSalarySheet) {
        closeSalarySheet();
        return "handled";
      }
      if (showRulesModal) {
        showRulesModal = false;
        return "handled";
      }
      if (showSearch) {
        showSearch = false;
        return "handled";
      }
      if (showFilterSheet) {
        filterSheet.current?.();
        return "handled";
      }
      if (showFabMenu) {
        showFabMenu = false;
        return "handled";
      }
      if (walletBack.current?.()) return "handled";
      if (debtsBack.current?.()) return "handled";
      if (drilldownBack.current?.()) return "handled";
      if (activeTab === "settings" && settingsSubPage !== null) {
        settingsSubPage =
          settingsSubPage === "terms" || settingsSubPage === "privacy" || settingsSubPage === "licenses"
            ? "about"
            : null;
        return "handled";
      }
      if (activeTab !== "home") {
        activeTab = "home";
        return "handled";
      }
      return `root:${lang}`;
    };
    return () => {
      delete window.__moojotHandleBack;
    };
  });

  $effect(() => {
    refreshAll().catch((error) => {
      console.error("first load", error);
      firstLoadFailed = true;
    });

    const onCandidates = (ev: Event) => {
      const detail = (ev as CustomEvent<SlipScanCandidate[]>).detail;
      if (Array.isArray(detail)) handleCandidates(detail, "photo");
    };
    const onSharedSlips = (ev: Event) => {
      // A share launch keeps its import on Home; the session waits for Continue.
      sessionReopenChecked = true;
      walletReopen = false;
      const detail = (ev as CustomEvent<SlipScanCandidate[]>).detail;
      if (Array.isArray(detail)) handleCandidates(detail, "shared");
    };
    const onPerm = (ev: Event) => {
      const detail = (ev as CustomEvent<{ granted: boolean }>).detail;
      track("photo_permission_answered", { granted: Boolean(detail?.granted) });
      // During onboarding, granting access shouldn't start a scan behind it.
      if (detail?.granted && !showOnboarding) triggerSlipScan();
    };
    const onErr = (ev: Event) => {
      const detail = (ev as CustomEvent<{ error: string }>).detail;
      track("slip_scan_failed", { trigger: scanTrigger });
      scanChainFailed = true;
      albumScanActive = false;
      isScanning = false;
      scanBanner = detail?.error ?? "Scan error";
      setTimeout(() => (scanBanner = null), 3500);
    };
    const onPickEnded = () => {
      // Cancelled photo pick (or an unreadable image): nothing to import, nothing
      // to count. Never release an album scan that started from another entry.
      if (!albumScanActive) isScanning = false;
    };
    const onBackfill = async (ev: Event) => {
      const detail = (
        ev as CustomEvent<
          { contentSha256: string; imagePath: string | null; ocrText: string | null }[]
        >
      ).detail;
      if (Array.isArray(detail) && detail.length > 0) {
        await api.applySlipBackfill(detail);
      }
      const res = await api.reparseAllSlips();
      scanBanner = slipRereadAttachedToast(res.updated, res.transfersDetected, lang);
      await refreshPeriodData();
      isScanning = false;
      activeTab = "home";
      celebrateMascot("Slips refreshed & attached!", "อัปเดตและแนบสลิปเรียบร้อย!");
      setTimeout(() => (scanBanner = null), 5000);
    };

    const onScanBatch = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          candidates?: SlipScanCandidate[];
          seenIds?: string[];
          done?: boolean;
        }>
      ).detail;
      // The scan that produced this batch, so a wait that a newer scan overtook leaves the
      // newer scan's loading state alone. Captured when the event arrives, not after the
      // queued imports, which may take a while.
      const epoch = scanEpoch;
      const startedAt = scanStartedAt;
      const minimumMs = scanMinimumMs;
      scanChain = scanChain
        .then(async () => {
          const seen = detail?.seenIds ?? [];
          const candidates = detail?.candidates ?? [];
          if (candidates.length > 0) {
            const report = await api.importSlipCandidates(candidates);
            scanTotals.imported += report.imported;
            scanTotals.duplicates += report.duplicates;
            scanBanner =
              lang === "th"
                ? `นำเข้า ${report.imported} · ซ้ำ ${report.duplicates}`
                : `Imported ${report.imported} · duplicates ${report.duplicates}`;
            await refreshPeriodData();
            if (report.imported > 0) {
              celebrateMascot(
                countLabel(report.imported, "en", "importedSlipsOne", "importedSlips"),
                countLabel(report.imported, "th", "importedSlipsOne", "importedSlips"),
              );
            }
          }
          // Remembered only after the import, so slips from a failed import are read again.
          if (seen.length > 0) await api.rememberScannedMedia(seen);
          if (detail?.done) {
            if (scanTotals.imported > 0) slipsImportedThisSession = true;
            const worthNoting = scanTrigger !== "auto" || scanTotals.imported > 0;
            if (worthNoting) noteJotted();
            if (!scanChainFailed) {
              // Any successful album scan counts, manual or automatic, so the
              // next entry does not repeat it within the cooldown.
              saveLastScanAt(Date.now());
              if (worthNoting) noteSuccessfulScan();
            }
            track("slip_scan_finished", { trigger: scanTrigger, ...scanTotals });
            const covered = monthKeysFromSince(scanSinceSec);
            if (covered.length > 0) {
              await api.rememberScannedMonths(covered);
              scannedMonths = [...new Set([...covered, ...scannedMonths])].sort().reverse();
            }
            // A quick scan of the album would otherwise clear the spinner before anyone
            // saw it. Only the pull gesture asks for this hold; a newer scan owns the state.
            const hold = remainingMinimumMs(startedAt, performance.now(), minimumMs);
            if (hold > 0) await new Promise((resolve) => setTimeout(resolve, hold));
            if (epoch !== scanEpoch) return;
            albumScanActive = false;
            isScanning = false;
            if (!candidates.length) {
              scanBanner = lang === "th" ? "ไม่มีสลิปใหม่" : "No new slips";
            }
            setTimeout(() => (scanBanner = null), 4000);
          }
        })
        .catch((error) => {
          scanChainFailed = true;
          albumScanActive = false;
          isScanning = false;
          track("slip_scan_failed", { trigger: scanTrigger });
          scanBanner = String(error);
          setTimeout(() => (scanBanner = null), 3500);
        });
    };

    const onSharedPdf = (ev: Event) => {
      // A share launch keeps its import on Home; the session waits for Continue.
      sessionReopenChecked = true;
      walletReopen = false;
      const detail = (ev as CustomEvent<{ pdfBase64?: string }>).detail;
      const pdfBase64 = detail?.pdfBase64;
      if (pdfBase64) void importPdfBase64(pdfBase64, null);
    };
    const onVisibilityChange = async () => {
      if (document.visibilityState !== "visible") return;
      pendingAutoScan = true;
      if ((await postDueRecurring()) > 0) await refreshPeriodData();
    };

    window.addEventListener("moojot:scan-candidates", onCandidates);
    window.addEventListener("moojot:scan-batch", onScanBatch);
    window.addEventListener("moojot:shared-slips", onSharedSlips);
    window.addEventListener("moojot:permission", onPerm);
    window.addEventListener("moojot:scan-error", onErr);
    window.addEventListener("moojot:pick-ended", onPickEnded);
    window.addEventListener("moojot:backfill-done", onBackfill);
    window.addEventListener("moojot:shared-pdf", onSharedPdf);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("moojot:scan-candidates", onCandidates);
      window.removeEventListener("moojot:scan-batch", onScanBatch);
      window.removeEventListener("moojot:shared-slips", onSharedSlips);
      window.removeEventListener("moojot:permission", onPerm);
      window.removeEventListener("moojot:scan-error", onErr);
      window.removeEventListener("moojot:pick-ended", onPickEnded);
      window.removeEventListener("moojot:backfill-done", onBackfill);
      window.removeEventListener("moojot:shared-pdf", onSharedPdf);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  });

  // A held scan must not touch the state of a Home that is already gone.
  onDestroy(() => {
    scanEpoch += 1;
    clearLaunchGreeting();
  });

  // Flat row index across day groups, so the hand-over drop staggers the first 8 rows.
  const recordIndex = $derived.by(() => {
    const map = new Map<string, number>();
    for (const group of home?.dayGroups ?? []) {
      for (const record of group.records) map.set(record.id, map.size);
    }
    return map;
  });

  // Every record Home loaded for the period, which is what Summary's drilldown filters.
  const periodRecords = $derived(home?.dayGroups.flatMap((group) => group.records) ?? []);

  function categoryMeta(id: string | null) {
    return categories.find((c) => c.id === id) ?? null;
  }

  // The quick picker's grid: the record's own kind, in the order the category list keeps.
  const pickerCategories = $derived.by(() => {
    if (categoryPicker === null) return [];
    const kind = categoryPicker.record.kind === "income" ? "income" : "spending";
    return categories.filter((c) => c.kind === kind);
  });

  function accountMeta(id: string | null) {
    return accounts.find((a) => a.id === id) ?? null;
  }

  /** Asks the on-device model about the visible spending records that have no category yet. */
  async function loadCategorySuggestions(h: HomePayload, request: number) {
    const ids: string[] = [];
    for (const group of h.dayGroups) {
      for (const rec of group.records) {
        if (rec.kind === "spending" && rec.categoryId === null) ids.push(rec.id);
      }
    }
    if (ids.length === 0) {
      categorySuggestions = new Map();
      return;
    }
    try {
      const found = await api.suggestCategories(ids);
      if (request !== periodRequest) return;
      const next = new Map<string, CategorySuggestion>();
      for (const suggestion of found) {
        if (!dismissedSuggestions.has(suggestion.recordId)) next.set(suggestion.recordId, suggestion);
      }
      categorySuggestions = next;
    } catch (error) {
      // Suggestions are a convenience: an older build or a read error just draws no dots.
      console.warn("category suggestions", error);
      if (request === periodRequest) categorySuggestions = new Map();
    }
  }

  /** Sets the visible records and starts their suggestion request, so both stay in step. */
  function takeHome(h: HomePayload, request: number) {
    closeSuggestionPopup();
    home = h;
    // A record that now has a category must not keep showing its old guess while the new
    // request is still in flight.
    const uncategorized = new Set<string>();
    for (const group of h.dayGroups) {
      for (const rec of group.records) {
        if (rec.kind === "spending" && rec.categoryId === null) uncategorized.add(rec.id);
      }
    }
    const kept = new Map<string, CategorySuggestion>();
    for (const [id, suggestion] of categorySuggestions) {
      if (uncategorized.has(id)) kept.set(id, suggestion);
    }
    categorySuggestions = kept;
    void loadCategorySuggestions(h, request);
  }

  function openSuggestion(rec: RecordItem, suggestion: CategorySuggestion | null, button: HTMLElement) {
    if (suggestion === null) return;
    const anchor = button.getBoundingClientRect();
    suggestionTrigger = button;
    suggestionRow = button.closest<HTMLElement>("[data-record-row]");
    suggestionDayGroup = suggestionRow?.closest<HTMLElement>("[data-day-group]") ?? null;
    // The popover opens above a row in the bottom half of the screen, so it is never cut off.
    const above = anchor.top > window.innerHeight / 2;
    suggestionPopup = {
      record: rec,
      suggestion,
      top: above ? null : anchor.bottom + 6,
      bottom: above ? window.innerHeight - anchor.top + 6 : null,
    };
  }

  /**
   * Closes the popover. `focus` says where focus goes: `"trigger"` returns to the guess button
   * when it is still on screen (Escape, a tap outside), while `"row"` is for "Use it" and
   * "Not this", where the button disappears with the guess. An already-gone row falls back to
   * the day group's container.
   */
  function closeSuggestionPopup(focus: "trigger" | "row" = "trigger") {
    if (suggestionPopup === null) return;
    const trigger = suggestionTrigger;
    const row = suggestionRow;
    const group = suggestionDayGroup;
    suggestionPopup = null;
    suggestionTrigger = null;
    suggestionRow = null;
    suggestionDayGroup = null;
    if (focus === "trigger" && trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
      return;
    }
    if (row?.isConnected) {
      // The row's main activation button, not the delete button behind the swipe.
      row.querySelector<HTMLElement>("[data-swipe-row] > div > button")?.focus({ preventScroll: true });
      return;
    }
    if (group?.isConnected) group.focus({ preventScroll: true });
  }

  function dismissSuggestion(recordId: string) {
    dismissedSuggestions.add(recordId);
    closeSuggestionPopup("row");
    const next = new Map(categorySuggestions);
    next.delete(recordId);
    categorySuggestions = next;
  }

  async function confirmSuggestion() {
    const popup = suggestionPopup;
    if (popup === null) return;
    const { record, suggestion } = popup;
    closeSuggestionPopup("row");
    // The category-only setter learns the payee rule (db.rs, learn_payee_category) but leaves
    // parse_status and is_reviewed alone, so an unreviewed slip stays unreviewed.
    try {
      await api.setRecordCategory(record.id, suggestion.categoryId);
      dismissSuggestion(record.id);
      await refreshPeriodData();
    } catch (error) {
      if (String(error).includes("already categorized")) {
        // The row gained a category elsewhere: show the truth, without a failure banner.
        await refreshPeriodData();
        return;
      }
      console.warn("confirm category suggestion", error);
      scanBanner = t(lang, "suggestSaveFailed");
      setTimeout(() => (scanBanner = null), 3500);
    }
  }

  /**
   * The quick category picker, anchored over the row whose icon was tapped. It mirrors the
   * guess popover's placement (above a row in the bottom half of the screen), but the grid
   * is taller than the guess card, so it also moves above a row when it would not fit below.
   * The card's max-height keeps a long category list scrollable inside the screen.
   */
  function anchorCategoryPicker(record: RecordItem, anchor: DOMRect) {
    // The card's real height varies with the labels; this is the tall end (15 categories).
    const PICKER_ROOM = 392;
    const above =
      anchor.top > window.innerHeight / 2 ||
      (anchor.bottom + 6 + PICKER_ROOM > window.innerHeight - 12 &&
        anchor.top > PICKER_ROOM + 12);
    categoryPicker = {
      record,
      top: above ? null : anchor.bottom + 6,
      bottom: above ? window.innerHeight - anchor.top + 6 : null,
    };
  }

  function openCategoryPicker(record: RecordItem, button: HTMLElement) {
    categoryPickerTrigger = button;
    anchorCategoryPicker(record, button.getBoundingClientRect());
  }

  function closeCategoryPicker() {
    if (categoryPicker === null) return;
    const trigger = categoryPickerTrigger;
    const recordId = categoryPicker.record.id;
    categoryPicker = null;
    categoryPickerTrigger = null;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
      return;
    }
    // "Not this" removes the guess button it opened from: focus lands on the row instead.
    focusRecordRow(recordId);
  }

  /** Focus lands on a row's own activation button, not the delete button behind the swipe. */
  function focusRecordRow(recordId: string) {
    document
      .querySelector<HTMLElement>(
        `[data-record-row="${CSS.escape(recordId)}"] [data-swipe-row] > div > button`,
      )
      ?.focus({ preventScroll: true });
  }

  // "Not this" throws away the guess and asks the person to pick a category themselves.
  function dismissSuggestionAndPick() {
    const popup = suggestionPopup;
    if (popup === null) return;
    const trigger = suggestionTrigger;
    const anchor = trigger?.getBoundingClientRect() ?? null;
    dismissSuggestion(popup.record.id);
    if (anchor === null) return;
    categoryPickerTrigger = trigger;
    anchorCategoryPicker(popup.record, anchor);
  }

  /** The record sheet's own input shape, so an edit keeps every field the record has. */
  function categoryRecordInput(record: RecordItem, categoryId: string): RecordInput {
    return {
      id: record.id,
      kind: record.kind,
      amountSatang: record.amountSatang,
      localDate: record.localDate,
      localTime: record.localTime,
      accountId: record.accountId,
      categoryId,
      payeeRaw: record.payeeRaw,
      note: record.note,
      tagIds: record.tagIds,
      recurringFrequency: null,
      pocketId: record.pocketId,
      toAccountId: record.toAccountId,
      toPocketId: record.toPocketId,
      countsAsIncome: record.kind === "income" ? record.countsAsIncome : true,
    };
  }

  async function chooseCategory(categoryId: string) {
    const picker = categoryPicker;
    if (picker === null) return;
    const record = picker.record;
    const trigger = categoryPickerTrigger;
    // Picking the category it already has changes nothing.
    if (record.categoryId === categoryId) {
      closeCategoryPicker();
      return;
    }
    // A record with parts keeps them: its category is changed in the record sheet, not here.
    if ((record.legs ?? []).length > 0) {
      closeCategoryPicker();
      return;
    }
    categoryPicker = null;
    categoryPickerTrigger = null;
    try {
      if (record.kind === "spending" && record.categoryId === null) {
        // The category-only setter confirms the choice and teaches the payee rule, and
        // leaves an unreviewed slip unreviewed, exactly like the guess popover.
        await api.setRecordCategory(record.id, categoryId);
        const next = new Map(categorySuggestions);
        next.delete(record.id);
        categorySuggestions = next;
      } else {
        // Already categorised, or income: the record sheet's save path is the one that
        // accepts a category change there.
        await api.saveRecord(categoryRecordInput(record, categoryId));
      }
      // Show the pick before the database round-trip redraws the period.
      if (home) home = setRecordCategoryInHome(home, record.id, categoryId);
      await refreshPeriodData();
    } catch (error) {
      console.warn("quick category", error);
      scanBanner = t(lang, "suggestSaveFailed");
      setTimeout(() => (scanBanner = null), 3500);
      await refreshPeriodData();
    }
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else focusRecordRow(record.id);
  }

  // The picker is a dialog over Home: scrolling the page, resizing or Escape closes it
  // unsaved, but scrolling the category grid itself must keep it open.
  $effect(() => {
    if (categoryPicker === null) return;
    const picker = categoryPicker;
    void tick().then(() => {
      const current = picker.record.categoryId;
      const selected =
        current === null
          ? null
          : categoryPickerDialog?.querySelector<HTMLElement>(
              `[data-picker-category="${CSS.escape(current)}"]`,
            );
      (selected ?? categoryPickerDialog?.querySelector<HTMLElement>("[data-picker-category]"))?.focus({
        preventScroll: true,
      });
    });
    const close = () => closeCategoryPicker();
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && categoryPickerDialog?.contains(target)) return;
      closeCategoryPicker();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCategoryPicker();
      }
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  });

  // A fixed popover is anchored to a row, so scrolling or resizing dismisses it instead of
  // leaving it over the wrong record. Focus starts on "Use it" and Escape closes it.
  $effect(() => {
    if (suggestionPopup === null) return;
    suggestionUseButton?.focus({ preventScroll: true });
    const close = () => closeSuggestionPopup();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSuggestionPopup();
      }
    };
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  });

  async function runSearch(q: string) {
    searchQuery = q;
    if (!q.trim()) {
      searchResults = [];
      return;
    }
    searchResults = await api.searchRecords(q);
  }

  async function handleSaveRecord(
    input: RecordInput,
    buy: BuyHoldingInput | null = null,
    stayOpen = false,
  ) {
    const beforeDetails: JotDetails | null = editingRecord
      ? {
          kind: editingRecord.kind,
          categoryId: editingRecord.categoryId,
          payeeRaw: editingRecord.payeeRaw,
          note: editingRecord.note,
        }
      : null;
    const afterDetails: JotDetails = {
      kind: input.kind,
      categoryId: input.categoryId ?? null,
      payeeRaw: input.payeeRaw ?? null,
      note: input.note ?? null,
    };
    const askReminder = !__OPENJOT_DEMO__ && shouldPromptDailyReminder({
      onboardingDone,
      reminderEnabled: settings.reminderEnabled,
      alreadyPrompted: reminderWasPrompted(guideStorage()),
      isNew: !input.id,
      detailsChanged: beforeDetails !== null && jotDetailsChanged(beforeDetails, afterDetails),
    });
    if (buy === null) {
      await api.saveRecord(input);
    } else {
      // buy_holding answers with the wallets payload: use it for the row lists, and read
      // the accounts again because the buy may have enabled its investment app. A failed
      // account read only costs the new app's row until the next reload, never the buy.
      const payload = await api.buyHolding(buy);
      takeWalletRows(payload);
      if (!input.id) {
        const holdingId =
          buy.holdingId ?? (buy.newHolding ? newHoldingId(payload.wallets, buy.newHolding) : null);
        if (holdingId) {
          rememberHoldingPayFrom(holdingId, {
            accountId: input.accountId ?? null,
            pocketId: input.pocketId ?? null,
          });
        }
      }
      try {
        accounts = await api.getAccounts();
      } catch (error) {
        console.error("reload accounts after a buy", error);
      }
    }
    if (!input.id && (input.kind === "spending" || input.kind === "income") && input.accountId) {
      rememberLastRecordSlot({ accountId: input.accountId, pocketId: input.pocketId ?? null });
    }
    if (!input.id && buy === null && input.kind === "transfer" && input.accountId && input.toAccountId) {
      rememberLastTransferPair({
        from: { accountId: input.accountId, pocketId: input.pocketId ?? null },
        to: { accountId: input.toAccountId, pocketId: input.toPocketId ?? null },
      });
    }
    if (!input.id) noteJotted();
    track("record_saved", { kind: input.kind, is_new: !input.id, recurring: Boolean(input.recurringFrequency) });
    if (!stayOpen) {
      showRecordSheet = false;
      showSalarySheet = false;
      salarySheetPreset = null;
      recordLightboxOpen = false;
      editingRecord = null;
      recordPreset = null;
      recordStartOwed = false;
      recordStartOwe = false;
    }
    // The reminder prompt waits until the record sheet is gone, and only the first time.
    if (
      askReminder &&
      !stayOpen &&
      !showOnboarding &&
      !showLaunchIntro &&
      homeWalkStart === null &&
      !showWhatsNew &&
      lockState === "open"
    ) {
      openGuide("reminder", "prompt");
    }
    // The Debts screen reads its people and debts again after this record's sheet.
    debtsRefresh += 1;
    walletRefresh += 1;
    // A backdated recurring record may already have dates that are due.
    if (input.recurringFrequency) await postDueRecurring();
    await refreshPeriodData();
    celebrateMascot("Jotted! Nice job!", "จดเรียบร้อยแล้ว เยี่ยมมาก!");
  }

  async function handleDeleteRecord(id: string) {
    // The sheet's trash reuses Home's deferred delete (#1285): the row leaves Home at once
    // and the call waits behind the undo toast. A record Home does not hold still goes
    // straight away, because Undo could not bring it back into this list.
    const record =
      home?.dayGroups.flatMap((group) => group.records).find((candidate) => candidate.id === id) ??
      null;
    showSalarySheet = false;
    salarySheetPreset = null;
    if (record !== null && editingRecord?.id === id) {
      showRecordSheet = false;
      recordLightboxOpen = false;
      editingRecord = null;
      recordPreset = null;
      recordStartOwed = false;
      recordStartOwe = false;
      queueSwipeDelete(record, "sheet");
      return;
    }
    await api.deleteRecord(id);
    track("record_deleted", { via: "sheet" });
    showRecordSheet = false;
    recordLightboxOpen = false;
    editingRecord = null;
    recordPreset = null;
    recordStartOwed = false;
    recordStartOwe = false;
    debtsRefresh += 1;
    walletRefresh += 1;
    await refreshPeriodData();
  }

  /** The Payslip button: the record sheet closes and the Salary form opens with its amount, date and wallet. */
  function openSalarySheet(preset: SalaryPreset) {
    showRecordSheet = false;
    editingRecord = null;
    recordPreset = null;
    recordLightboxOpen = false;
    recordStartOwed = false;
    recordStartOwe = false;
    salarySheetPreset = preset;
    showSalarySheet = true;
  }

  function closeSalarySheet() {
    showSalarySheet = false;
    salarySheetPreset = null;
    showRecordSheet = false;
    recordLightboxOpen = false;
    editingRecord = null;
    recordPreset = null;
    recordStartOwed = false;
    recordStartOwe = false;
  }

  function openRecordSheet(
    preset: RecordSheetPreset | null = null,
    startOwed = false,
    startOwe = false,
  ) {
    editingRecord = null;
    recordLightboxOpen = false;
    recordPreset = preset;
    recordStartOwed = startOwed;
    recordStartOwe = startOwe;
    showFabMenu = false;
    showRecordSheet = true;
  }

  /** Duplicate: the sheet closes, and a new record opens with this one's values, unsaved until Save (#1340). */
  async function duplicateRecord(record: RecordItem) {
    showRecordSheet = false;
    editingRecord = null;
    recordLightboxOpen = false;
    recordStartOwed = false;
    recordStartOwe = false;
    await tick();
    recordPreset = {
      kind: record.toHoldingId ? "invest" : record.kind,
      accountId: record.accountId,
      pocketId: record.pocketId,
      holdingId: record.toHoldingId ?? null,
      copyOf: record,
    };
    showRecordSheet = true;
  }

  /** A debt's record, when Home's loaded period still holds it. */
  async function openDebtRecord(recordId: string) {
    // A debt can sit on a record from any month, not only the one Home shows.
    let record = periodRecords.find((candidate) => candidate.id === recordId) ?? null;
    if (record === null) {
      try {
        record = await api.getRecord(recordId);
      } catch (error) {
        console.warn("open debt record", error);
      }
    }
    if (record === null) return;
    editingRecord = record;
    recordPreset = null;
    recordStartOwed = false;
    recordStartOwe = false;
    recordLightboxOpen = false;
    showRecordSheet = true;
  }

  /** Picking an expense on the Debts screen: its sheet starts with owed-back on. */
  function openOwedRecord(record: RecordItem) {
    editingRecord = record;
    recordPreset = null;
    recordStartOwed = true;
    recordStartOwe = false;
    recordLightboxOpen = false;
    showRecordSheet = true;
  }

  /** A new spending record whose owed-back section is already on. */
  function openNewOwedExpense() {
    openRecordSheet({ kind: "spending", pocketId: null }, true);
  }

  /** Picking an income on the Debts screen: its sheet starts with "I need to pay this back" on. */
  function openOweRecord(record: RecordItem) {
    editingRecord = record;
    recordPreset = null;
    recordStartOwed = false;
    recordStartOwe = true;
    recordLightboxOpen = false;
    showRecordSheet = true;
  }

  /** A new income record whose "I need to pay this back" section is already on. */
  function openNewOweIncome() {
    openRecordSheet({ kind: "income", accountId: null, pocketId: null }, false, true);
  }

  function commitQueuedDelete(id: string, via: "swipe" | "sheet" = "swipe") {
    deleteChain = deleteChain
      .then(async () => {
        await api.deleteRecord(id);
        track("record_deleted", { via });
        debtsRefresh += 1;
        walletRefresh += 1;
      })
      .catch(() => {});
  }

  async function flushDeletes() {
    await deleteChain;
    if (undoDelete === null) await refreshPeriodData();
  }

  function queueSwipeDelete(rec: RecordItem, via: "swipe" | "sheet" = "swipe") {
    if (!home) return;
    if (undoDelete) {
      clearTimeout(undoDelete.timer);
      commitQueuedDelete(undoDelete.recordId, undoDelete.via);
      undoDelete = null;
    }
    const snapshot = {
      home: $state.snapshot(home),
      summary: summary ? $state.snapshot(summary) : null,
      compare: compare ? $state.snapshot(compare) : null,
    };
    home = omitRecord(home, rec.id);
    if (summary) summary = omitFromSummary(summary, rec, summaryKind, includeNonBudget);
    if (compare && rec.kind === summaryKind) {
      compare = omitFromCompare(compare, rec, includeNonBudget);
    }
    openSwipeId = null;
    const timer = setTimeout(() => {
      undoDelete = null;
      commitQueuedDelete(rec.id, via);
      void flushDeletes();
    }, 4500);
    undoDelete = {
      recordId: rec.id,
      via,
      home: snapshot.home,
      summary: snapshot.summary,
      compare: snapshot.compare,
      timer,
    };
  }

  function undoSwipeDelete() {
    if (!undoDelete) return;
    clearTimeout(undoDelete.timer);
    home = undoDelete.home;
    summary = undoDelete.summary;
    compare = undoDelete.compare;
    undoDelete = null;
  }

  async function importPdfBase64(pdfBase64: string, password: string | null) {
    pdfBusy = true;
    try {
      const report = await api.importStatementPdf(pdfBase64, password);
      if (report.needsPassword || report.wrongPassword) {
        pdfPrompt = { pdfBase64, wrong: report.wrongPassword };
        pdfPassword = "";
        return;
      }
      pdfPrompt = null;
      pdfPassword = "";
      track("statement_imported", { imported: report.imported, duplicates: report.duplicates });
      if (report.imported > 0) {
        slipsImportedThisSession = true;
        noteJotted();
      }
      await refreshPeriodData();
      activeTab = "home";
      const counts =
        lang === "th"
          ? `นำเข้า ${report.imported} รายการ · ซ้ำ ${report.duplicates}`
          : `Imported ${report.imported} · duplicates ${report.duplicates}`;
      scanBanner =
        report.imported === 0 && report.message
          ? report.message
          : report.matched > 0
            ? `${counts} · ${t(lang, "statementMatched").replace("{n}", String(report.matched))}`
            : counts;
      setTimeout(() => (scanBanner = null), 5000);
    } catch (error) {
      scanBanner = error instanceof Error ? error.message : t(lang, "error");
      setTimeout(() => (scanBanner = null), 4000);
    } finally {
      pdfBusy = false;
    }
  }
</script>

<div class="min-h-screen max-w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
  {#if activeTab === "home"}
    <header
      class="fixed inset-x-0 top-0 z-40 overflow-hidden text-white transition-transform duration-200 ease-out {stickyVisible
        ? 'translate-y-0'
        : '-translate-y-full pointer-events-none'}"
      style="padding-top: env(safe-area-inset-top); background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px;"
      aria-hidden={!stickyVisible}
    >
      <div
        bind:this={stickyRowEl}
        class="flex items-center justify-between gap-3 px-4 py-3 {hand === 'left' ? 'flex-row-reverse' : ''}"
      >
        <div bind:this={stickyMonthEl} class="min-w-0">
          <button
            type="button"
            class="truncate text-left text-sm font-extrabold"
            onclick={openMonthPicker}
          >
            {monthLabel(periodOffset)}
          </button>
          <div class="truncate text-xs font-semibold text-white/85">
            {t(lang, "totalSpending")}
            <span data-sticky-total>{totalText}</span>
          </div>
        </div>
        <!-- Summary and, when Home has records outside the budget, the eye on the outer edge,
             mirrored with the row. The peek's stretch is measured up to the whole group. -->
        <div
          bind:this={stickySummaryEl}
          class="flex shrink-0 items-center gap-2 {hand === 'left' ? 'flex-row-reverse' : ''}"
        >
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
            style="background-color: var(--hero-btn-bg); color: var(--hero-btn-text);"
            onclick={() => {
              summaryStartView = "overview";
              activeTab = "summary";
            }}
          >
            <Icon name="chart-pie" class="size-3.5" />
            <span>{t(lang, "summary")}</span>
          </button>
          {#if homeHasNonBudget}
            <!-- The hero's eye, still in reach once Home scrolls (ADR 0019). Its own hook, so a
                 scene clicking the hero's eye never lands on this one. -->
            <button
              type="button"
              data-sticky-hide-nonbudget
              class="relative flex size-8 shrink-0 items-center justify-center rounded-full"
              style="background-color: var(--hero-btn-bg); color: var(--hero-btn-text);"
              aria-pressed={homeHideNonBudget ? "true" : "false"}
              aria-label={t(lang, "hideNotInBudget")}
              onclick={toggleHomeHideNonBudget}
            >
              <Icon name={homeHideNonBudget ? "eye-off" : "eye"} class="size-3.5" />
              {#if homeHideNonBudget}
                <span class="absolute right-0 top-0 size-2 rounded-full bg-[var(--brand)]"></span>
              {/if}
            </button>
          {/if}
        </div>
      </div>

      <!-- Decorative: the hero's robot, smaller, peeking from the header's bottom edge in the
           empty stretch between the month/total block and the Summary button. It waits for
           the hero's copy to drop out of sight, and hides when that stretch is too narrow. -->
      {#if stickyPeekOffset !== null && stickyRobot !== "out"}
        <PeekRobot
          variant="home"
          width={STICKY_PEEK_WIDTH}
          side={stickyPeekSide}
          flip={hand === "left"}
          edgeOffset={stickyPeekOffset}
          pose={isScanning ? "scan" : pullArmed ? "think" : "idle"}
          enter="pop"
          leaving={stickyRobot === "leaving"}
        />
      {/if}
    </header>

    <main
      bind:this={homeMain}
      class="flex-1 overflow-x-clip pb-40 touch-pan-y"
      ontouchstart={onHomeTouchStart}
      ontouchend={onHomeTouchEnd}
      ontouchcancel={onHomeTouchCancel}
    >
      <div
        bind:this={heroEl}
        role="group"
        class="relative overflow-hidden shadow-xl"
        style="background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; border-radius: 0 0 28px 28px;"
        style:visibility={launchHeroHidden ? "hidden" : null}
      >
        <svg class="ds-hero-waves pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 360 228" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <path d="M0 150 C90 118 150 176 230 146 C290 126 330 160 360 140 L360 228 L0 228 Z" fill="#ffffff" opacity="0.2" />
          <path d="M0 184 C100 158 170 206 250 178 C300 160 330 186 360 172 L360 228 L0 228 Z" fill="#ffffff" opacity="0.34" />
        </svg>

        <!-- One pull-to-scan indicator at the top of the hero: a ring that fills as
             the pull grows, then a loop while the scan runs. The words live in the
             aria-live line below, never on the hero. -->
        {#if scanIndicatorShown}
          <div
            class="pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center transition-opacity duration-200 motion-reduce:transition-none {scanBusy
              ? 'opacity-100'
              : 'opacity-0'}"
            style="top: max(env(safe-area-inset-top), 6px); transform: translateY({scanLoop
              ? 0
              : pullIndicatorOffset}px);"
            aria-hidden="true"
          >
            <div class="relative flex size-9 items-center justify-center rounded-full bg-white text-[#18181b] shadow-md">
              {#if scanLoop}
                <span class="scan-slip-loop"><Icon name="receipt" class="size-4" /></span>
                <svg class="absolute inset-0 size-9 -rotate-90" viewBox="0 0 36 36" fill="none">
                  <circle cx="18" cy="18" r="16" stroke="#e4e4e7" stroke-width="2.5" />
                  <circle
                    class="scan-ring-spin"
                    cx="18"
                    cy="18"
                    r="16"
                    stroke="var(--brand)"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-dasharray="20 81"
                  />
                </svg>
              {:else}
                <Icon name="receipt" class="size-4" />
                <svg class="absolute inset-0 size-9 -rotate-90" viewBox="0 0 36 36" fill="none">
                  <circle cx="18" cy="18" r="16" stroke="#e4e4e7" stroke-width="2.5" />
                  <circle
                    cx="18"
                    cy="18"
                    r="16"
                    stroke="var(--brand)"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-dasharray={SCAN_RING_LENGTH}
                    stroke-dashoffset={SCAN_RING_LENGTH * (1 - pullProgress)}
                  />
                </svg>
              {/if}
            </div>
            {#if isScanning}
              <span class="mt-1 hidden rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#18181b] shadow-sm motion-reduce:block">
                {t(lang, "scanningEllipsis")}
              </span>
            {/if}
          </div>
        {/if}

        <div
          class="relative z-10 flex min-h-[228px] flex-col px-4 pb-3"
          style="padding-top: max(env(safe-area-inset-top), 28px);"
        >
          <span class="sr-only" aria-live="polite">
            {isScanning ? t(lang, "scanningSlips") : ""}
          </span>
          <div class="flex items-start justify-between gap-3 {hand === 'left' ? 'flex-row-reverse' : ''}">
            <div bind:this={totalRowEl} class="min-w-0 {hand === 'left' ? 'text-right' : ''}">
              <div class="w-fit rounded-full bg-black/30 px-2 py-0.5 text-xs font-bold leading-none text-white {hand === 'left' ? 'ml-auto' : ''}">
                {t(lang, "totalSpending")}
              </div>
              <!-- The old 30px line box stays, and the bigger type overflows it into the
                   orange space below, so the hero's height is unchanged. -->
              <div class="h-[30px]">
                <span
                  bind:this={totalAmountEl}
                  data-home-total
                  class="inline-block whitespace-nowrap font-extrabold leading-none text-white"
                  style="font-size: {totalFontPx}px;"
                >
                  {totalText}
                </span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="flex size-9 items-center justify-center rounded-full bg-white text-[#18181b] shadow-sm"
                aria-label={t(lang, "search")}
                onclick={() => {
                  showSearch = true;
                  searchQuery = "";
                  searchResults = [];
                }}
              >
                <Icon name="search" class="size-4" />
              </button>
              <button
                type="button"
                class="relative flex size-9 items-center justify-center rounded-full bg-white text-[#18181b] shadow-sm"
                aria-label={t(lang, "filterRecords")}
                onclick={() => (showFilterSheet = true)}
              >
                <Icon name="wallet" class="size-4" />
                {#if filterAccountIds.length > 0}
                  <span class="absolute right-0.5 top-0.5 size-2 rounded-full bg-[var(--brand)]"></span>
                {/if}
              </button>
              {#if homeHasNonBudget}
                <!-- ADR 0019: hide what counts nothing in the budget. In the hero's corner so
                     a right hand reaches it, and it follows the hand setting with the group. -->
                <button
                  type="button"
                  data-home-hide-nonbudget
                  class="relative flex size-9 items-center justify-center rounded-full bg-white text-[#18181b] shadow-sm"
                  aria-pressed={homeHideNonBudget ? "true" : "false"}
                  aria-label={t(lang, "hideNotInBudget")}
                  onclick={toggleHomeHideNonBudget}
                >
                  <Icon name={homeHideNonBudget ? "eye-off" : "eye"} class="size-4" />
                  {#if homeHideNonBudget}
                    <span class="absolute right-0.5 top-0.5 size-2 rounded-full bg-[var(--brand)]"></span>
                  {/if}
                </button>
              {/if}
            </div>
          </div>

          <!-- Spending per day this period, drawn in the orange stretch between the total
               and the waves. Its bottom edge sits above the peek robot and the month
               controls, so neither hand covers it. Tapping it opens Summary, like the
               Summary quick button. -->
          {#if home && spendingDays.length > 0}
            <button
              type="button"
              data-spend-strip
              class="absolute inset-x-4 z-10 flex h-9 items-end gap-2 text-left"
              style="bottom: 110px;"
              aria-label={spendStripAria}
              onclick={() => openSummaryQuick("overview")}
            >
              <span class="flex h-9 min-w-0 flex-1 items-end gap-[2px]" aria-hidden="true">
                {#each spendingDays as day}
                  <span
                    data-spend-day={day.date}
                    class="flex h-9 min-w-0 flex-1 items-end justify-center"
                  >
                    {#if day.isFuture}
                      <span class="size-[2px] rounded-full bg-white/30"></span>
                    {:else}
                      <span
                        class="w-full rounded-t-[2px] {day.isToday ? 'bg-white' : 'bg-white/45'}"
                        style="height: {barHeight(day)}px;"
                      ></span>
                    {/if}
                  </span>
                {/each}
              </span>
              {#if todaySpend !== null}
                <span
                  class="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs font-bold leading-none text-white"
                  aria-hidden="true"
                >
                  {t(lang, "spendStripToday").replace("{amount}", formatBaht(todaySpend, true))}
                </span>
              {/if}
            </button>
          {/if}

          {#if scanBanner || mascotSpeech}
            <!-- Above the peek robot's head, on the robot's side: the robot shows about
                 95px above the edge, so the bubble's tail sits just above that. -->
            <div
              class="pointer-events-none absolute bottom-[104px] z-20 {hand === 'right' ? 'left-4 right-[38%]' : 'left-[38%] right-4'}"
            >
              <div class="relative mx-auto w-fit max-w-[168px] rounded-2xl bg-white px-3 py-1.5 text-left text-[11px] font-bold leading-snug text-[#18181b] shadow-lg">
                {scanBanner || mascotSpeech}
                <span
                  class="absolute -bottom-1 size-2.5 rotate-45 bg-white {hand === 'right' ? 'left-3' : 'right-3'}"
                ></span>
              </div>
            </div>
          {/if}

          <div class="mt-auto flex items-end justify-between gap-2 {hand === 'right' ? 'flex-row-reverse' : ''}">
            <!-- The month controls stay above the peek (z-20 against its z-10), so neither covers the other. -->
            <div class="relative z-20 flex min-w-0 items-center gap-1 pb-2">
              <button
                type="button"
                class="flex size-8 items-center justify-center rounded-full bg-white text-[#18181b] shadow-sm"
                aria-label="Previous period"
                onclick={() => changePeriod(-1)}
              >
                <Icon name="chevron-left" class="size-4" />
              </button>
              <button
                type="button"
                class="inline-flex h-8 items-center truncate rounded-full px-3 text-xs font-bold {periodOffset === 0
                  ? 'bg-[var(--brand)] text-[var(--brand-contrast)]'
                  : 'bg-white text-[#18181b]'}"
                onclick={openMonthPicker}
              >
                {monthLabel(periodOffset)}
              </button>
              <button
                type="button"
                class="flex size-8 items-center justify-center rounded-full bg-white text-[#18181b] shadow-sm"
                aria-label="Next period"
                onclick={() => changePeriod(1)}
              >
                <Icon name="chevron-right" class="size-4" />
              </button>
            </div>
            <!-- Holds the hero at its pre-picture height, where the full-body robot stood.
                 The peek's visible half rises over this space from the bottom edge. -->
            <div class="relative shrink-0" aria-hidden="true">
              <span class="inline-block size-36"></span>
            </div>
          </div>

          <!-- Decorative: the robot peeks from the hero's bottom edge on the side away
               from the month controls, mirrored for the left hand. It drops out of sight when
               the compact header takes over and pops back at the top. During the launch the
               intro's robot is the only one; this one enters when the intro is done. -->
          {#if heroRobot !== "out" && !launchContentAnimates}
            <PeekRobot
              variant="home"
              side={hand === "left" ? "right" : "left"}
              flip={hand === "left"}
              pose={isScanning ? "scan" : pullArmed ? "think" : "idle"}
              enter={heroRobotEnter}
              leaving={heroRobot === "leaving"}
              wave={launchPeekWave}
            />
          {/if}

          {#if launchGreeting && !(scanBanner || mascotSpeech)}
            <LaunchGreeting
              line={launchGreeting.line}
              sub={launchGreeting.sub}
              side={hand === "left" ? "right" : "left"}
            />
          {/if}
        </div>
      </div>

      <!-- Everything under the hero rises and fades in while the launch's hero shrinks to
           its Home rectangle. The launch writes these two values every frame; when no
           launch runs the style is absent and Home is untouched. -->
      <div
        style={launchContentAnimates
          ? `transform: translateY(${launchContentOffset}px); opacity: ${launchContentOpacity};`
          : undefined}
      >
      <!-- Sync's card for a hold or a restored phone, above the quick actions (docs/sync-screens.md, section 5). -->
      <SyncHomeCard
        {lang}
        controller={syncController}
        onOpen={() => {
          activeTab = "settings";
          settingsSubPage = "sync";
        }}
      />
      <!-- Quick actions: Summary, Budget and Debts, above the records and the announcements. -->
      <div class="mt-4 grid grid-cols-3 gap-2 px-4">
        <button
          type="button"
          data-quick-action="summary"
          onclick={() => openSummaryQuick("overview")}
          class="flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-center shadow-xs active:opacity-75"
        >
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)]">
            <Icon name="chart-pie" class="size-4" />
          </span>
          <span class="w-full truncate text-sm font-bold text-[var(--text-primary)]">{t(lang, "summary")}</span>
        </button>
        <button
          type="button"
          data-quick-action="budget"
          onclick={() => openSummaryQuick("budgets")}
          class="flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-center shadow-xs active:opacity-75"
        >
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)]">
            <Icon name="wallet" class="size-4" />
          </span>
          <span class="w-full truncate text-sm font-bold text-[var(--text-primary)]">{t(lang, "budget")}</span>
        </button>
        <button
          type="button"
          data-quick-action="debts"
          onclick={() => (activeTab = "debts")}
          class="flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-center shadow-xs active:opacity-75"
        >
          <span class="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)]">
            <Icon name="hand-coins" class="size-4" />
            {#if (home?.openDebtCount ?? 0) > 0 || (home?.oweDebtCount ?? 0) > 0}
              <span
                data-debts-quick-dot
                class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-[var(--brand)] ring-2 ring-[var(--bg-card)]"
              ></span>
            {/if}
          </span>
          <span class="w-full min-w-0">
            <span class="block w-full truncate text-sm font-bold text-[var(--text-primary)]">{t(lang, "debts")}</span>
            {#if (home?.openDebtCount ?? 0) > 0 || (home?.oweDebtCount ?? 0) > 0}
              <span
                data-debts-quick-amount
                class="block w-full truncate whitespace-nowrap text-[11px] font-semibold"
              >
                {#if (home?.openDebtCount ?? 0) > 0 && (home?.oweDebtCount ?? 0) > 0}
                  <span class="text-emerald-600">+{formatBaht(home?.openDebtSatang ?? 0)}</span>
                  <span class="text-[var(--brand-text)]">−{formatBaht(home?.oweDebtSatang ?? 0)}</span>
                {:else if (home?.oweDebtCount ?? 0) > 0}
                  <span class="text-[var(--brand-text)]">
                    −{formatBaht(home?.oweDebtSatang ?? 0, true)}
                  </span>
                {:else}
                  <span class="text-emerald-600">{formatBaht(home?.openDebtSatang ?? 0, true)}</span>
                {/if}
              </span>
            {/if}
          </span>
        </button>
      </div>

      <!-- The slip cards are the carousel's first slides. They stay mounted while their slide
           is hidden, so they keep fetching their prompt and report when they should show. -->
      {#snippet announcementLead()}
        <div class="w-full shrink-0 snap-start snap-always" hidden={!slipRereadShown}>
          <SlipRereadCard
            bind:shown={slipRereadShown}
            lang={lang}
            hidden={showOnboarding}
            onApplied={refreshPeriodData}
          />
        </div>
        <div class="w-full shrink-0 snap-start snap-always" hidden={!slipFeedbackShown}>
          <SlipFeedbackCard
            bind:shown={slipFeedbackShown}
            lang={lang}
            hidden={showOnboarding}
            onShare={() => (donationSheetOpen = true)}
          />
        </div>
      {/snippet}

      <HomeAnnouncements
        ids={announcements}
        {lang}
        lead={announcementLead}
        leadCount={announcementLeadCount}
        {appUpdate}
        whatsNewTitle={whatsNewBanner[0]
          ? t(lang, "whatsNewTitle").replace("{version}", whatsNewBanner[0].version)
          : ""}
        whatsNewBody={whatsNewBanner
          .flatMap((release) => release.items)
          .map((item) => item.title[lang])
          .join(" · ")}
        onAction={openAnnouncement}
        onDismiss={dismissAnnouncement}
      />

      <div class="overflow-x-clip">
      <div
        class="max-w-full"
        style="transform: translate3d({monthDrag}px, 0, 0); transition: {monthDragging ? 'none' : 'transform 180ms ease'};"
      >
      <!-- Collapsible Future / Recurring Records Drawer -->
      {#if home && home.futureRecords.length > 0}
        <div class="mx-4 mt-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
          <button
            type="button"
            onclick={() => (futureExpanded = !futureExpanded)}
            class="w-full px-4 py-3 flex items-center justify-between text-left"
          >
            <div class="flex items-center gap-2.5">
              <span class="size-6 rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] text-xs font-bold flex items-center justify-center">
                {home.futureRecords.length}
              </span>
              <div>
                <div class="text-xs font-bold text-[var(--text-primary)]">{t(lang, "futureRecords")}</div>
                <div class="text-[11px] text-[var(--text-muted)]">
                  {formatBaht(home.futureTotalSatang, true)}
                </div>
              </div>
            </div>
            {#if futureExpanded}
              <Icon name="chevron-up" class="size-4 text-[var(--text-muted)]" />
            {:else}
              <Icon name="chevron-down" class="size-4 text-[var(--text-muted)]" />
            {/if}
          </button>

          {#if futureExpanded}
            <div class="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {#each home.futureRecords as f}
                {@const cat = categoryMeta(f.categoryId)}
                <div class="px-4 py-3 flex items-center justify-between bg-[var(--bg-card-sub)]">
                  <div class="flex items-center gap-3">
                    <CategoryIcon
                      icon={cat?.icon ?? "leaf"}
                      color={cat?.color ?? "#71717a"}
                      size="sm"
                    />
                    <div>
                      <div class="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                        <span>
                          {cat ? (lang === "th" ? cat.nameTh : cat.nameEn) : t(lang, "spending")}
                        </span>
                        <Icon name="repeat" class="size-3 text-[var(--brand)]" />
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)]">
                        {f.dueDate}{f.note ? ` · ${f.note}` : ""}
                      </div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-sm font-bold text-[var(--text-primary)]">
                      {formatBaht(f.amountSatang)}
                    </span>
                    <button
                      type="button"
                      onclick={async () => {
                        await api.deleteRecurringRule(f.ruleId);
                        await refreshPeriodData();
                      }}
                      class="text-[var(--text-muted)] hover:text-rose-500 text-xs"
                      aria-label="Remove recurring"
                    >
                      <Icon name="x" class="size-4" />
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <!-- Daily Day-Gutter Timeline -->
      <div class="mt-4 space-y-3">
        {#if skeletonVisible}
          <div class="space-y-3" aria-hidden="true">
            {#each SKELETON_ROWS as row (row)}
              <div
                class="moo-row-drop mx-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xs"
                style="animation-delay: {row * 90}ms;"
              >
                <div class="flex items-center justify-between gap-3 px-4 py-3">
                  <div class="flex min-w-0 items-center gap-3">
                    <div class="moo-shimmer size-8 shrink-0 rounded-full"></div>
                    <div class="min-w-0 space-y-2">
                      <div class="moo-shimmer h-3 w-28 rounded-full"></div>
                      <div class="moo-shimmer h-2.5 w-36 rounded-full"></div>
                    </div>
                  </div>
                  <div class="moo-shimmer h-3 w-16 shrink-0 rounded-full"></div>
                </div>
              </div>
            {/each}
          </div>
        {:else if !home || home.dayGroups.length === 0}
          <div class="mx-4 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-8 text-center space-y-3 flex flex-col items-center shadow-xs">
            <EmptyMonthArt alt={t(lang, "noRecords")} />
            <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "noRecords")}</div>
            <p class="text-xs text-[var(--text-muted)]">{t(lang, "emptyHint")}</p>
          </div>
        {:else if homeDayGroups.length === 0}
          <div class="mx-4 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-8 text-center shadow-xs" data-home-all-hidden>
            <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "notInBudgetAllHidden")}</div>
          </div>
        {:else}
          {#each homeDayGroups as day (day.group.localDate)}
            {@const group = day.group}
            <div class="flex items-stretch" data-day-group tabindex="-1">
              <!-- Left Day Gutter -->
              <div class="w-16 shrink-0 flex flex-col items-center pt-2 relative">
                <span
                  class="absolute left-0 top-2 bottom-2 w-1 rounded-r-full {group.dayOfWeek === 'Today'
                    ? 'bg-[var(--brand)]'
                    : 'bg-[var(--border-strong)]'}"
                ></span>
                <span
                  class="text-[11px] font-semibold {group.dayOfWeek === 'Today'
                    ? 'text-[var(--brand-text)]'
                    : 'text-[var(--text-muted)]'}"
                >
                  {dayLabel(group.dayOfWeek, lang)}
                </span>
                <span class="text-lg font-extrabold text-[var(--text-primary)] leading-tight">
                  {group.dayNumber}
                </span>
              </div>

              <!-- Day Card Stack -->
              <div class="flex-1 mr-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
                <div class="px-4 py-2.5 bg-[var(--bg-card-sub)] flex items-baseline justify-between">
                  <span class="text-[11px] text-[var(--text-muted)] font-medium">
                    {#if group.transferCount > 0}
                      {transferCountLabel(group.transferCount, lang)}
                    {/if}
                  </span>
                  <div class="text-right">
                    <span class="text-[11px] text-[var(--text-muted)] mr-1.5">↑ {t(lang, "spending")}</span>
                    <span
                      data-day-spending={group.localDate}
                      class="text-base font-extrabold text-[var(--text-primary)]"
                    >
                      {formatBaht(day.spendingSatang)}
                    </span>
                  </div>
                </div>

                <div class="divide-y divide-[var(--border-subtle)]">
                  {#each day.records as row (row.record.id)}
                    {@const rec = row.record}
                    {@const cat = categoryMeta(rec.categoryId)}
                    {@const acc = accountMeta(rec.accountId)}
                    {@const suggestion = rec.kind === "spending" && rec.categoryId === null
                      ? categorySuggestions.get(rec.id) ?? null
                      : null}
                    {@const suggestedCat = suggestion ? categoryMeta(suggestion.categoryId) : null}
                    {@const rowIndex = recordIndex.get(rec.id) ?? 0}
                    <div
                      class="relative {rowsEntering && rowIndex < 8 ? 'moo-row-drop' : ''}"
                      style={rowsEntering && rowIndex < 8 ? `animation-delay: ${rowIndex * 60}ms;` : ""}
                      data-record-row={rec.id}
                    >
                      <SwipeRecordRow
                        open={openSwipeId === rec.id}
                        deleteLabel={t(lang, "delete")}
                        onOpen={() => (openSwipeId = rec.id)}
                        onClose={() => {
                          if (openSwipeId === rec.id) openSwipeId = null;
                        }}
                        onDelete={() => queueSwipeDelete(rec)}
                        iconAction={suggestion || rec.kind === "transfer" || (rec.legs?.length ?? 0) > 0
                          ? null
                          : {
                              label: t(lang, "changeCategory"),
                              testId: "category-picker",
                              activate: (button) => openCategoryPicker(rec, button),
                            }}
                        onActivate={() => {
                          editingRecord = rec;
                          recordPreset = null;
                          recordStartOwed = false;
                          recordStartOwe = false;
                          recordLightboxOpen = false;
                          showRecordSheet = true;
                        }}
                      >
                        <!-- A guessed record's outline. An overlay inside the sliding row, not a border, so the
                             row keeps its height and the dashes move with the row while it is dragged. -->
                        {#if suggestion && suggestedCat && openSwipeId !== rec.id}
                          <span
                            aria-hidden="true"
                            class="pointer-events-none absolute inset-1 z-10 rounded-xl border-2 border-dashed border-[var(--brand)]"
                          ></span>
                        {/if}
                        <!-- Brand corner triangle on unreviewed auto-jotted slip -->
                        {#if !rec.isReviewed}
                          <span
                            class="absolute top-0 left-0 size-0 border-t-[12px] border-t-[var(--brand)] border-r-[12px] border-r-transparent"
                          ></span>
                        {/if}

                        <div class="flex items-center gap-3 min-w-0">
                          {#if suggestion && suggestedCat && openSwipeId !== rec.id}
                            <span class="size-8 shrink-0" aria-hidden="true"></span>
                          {:else}
                            <CategoryIcon
                              icon={rec.kind === "transfer" ? "transfer" : cat?.icon ?? "leaf"}
                              color={rec.kind === "transfer" ? (theme === "pink-white" ? "#FF4D94" : "#FF6B1A") : cat?.color ?? "#71717a"}
                              size="sm"
                            />
                          {/if}
                          <div class="min-w-0">
                            <div class="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {#if suggestion && suggestedCat}
                                <!-- The guess is not the record's category yet: a screen reader hears the uncategorized
                                     label, and the dots button names the guess. The "?" never truncates. -->
                                <span class="flex min-w-0 text-[var(--text-muted)]" aria-hidden="true">
                                  <span class="truncate">{lang === "th" ? suggestedCat.nameTh : suggestedCat.nameEn}</span>
                                  <span class="shrink-0">?</span>
                                </span>
                                <span class="sr-only">{t(lang, "spending")}</span>
                              {:else if rec.kind === "transfer"}
                                {t(lang, rec.toHoldingId ? "buy" : "transfer")}
                              {:else if cat}
                                {lang === "th" ? cat.nameTh : cat.nameEn}
                              {:else}
                                {t(lang, rec.kind === "income" ? "income" : "spending")}
                              {/if}
                            </div>
                            {#if rec.kind === "transfer"}
                              <TransferRoute {lang} record={rec} {accounts} {pockets} {holdings} />
                            {:else if (rec.debts?.length ?? 0) > 0}
                              {@const recordDebts = rec.debts ?? []}
                              {@const openDebts = recordDebts.filter((debt) => debt.status === "open")}
                              {@const youOwe = rec.kind === "income"}
                              <div
                                data-owed-note={rec.id}
                                class="flex min-w-0 items-center gap-1 text-xs {rec.parseStatus !== 'ok'
                                  ? 'text-[var(--brand-text)] font-medium'
                                  : 'text-[var(--text-muted)]'}"
                              >
                                {#if openDebts.length === 0}
                                  <Icon name="circle-check" class="size-3.5 shrink-0" />
                                  <span class="truncate">{t(lang, "paidBack")}</span>
                                {:else if openDebts.length === 1}
                                  <span class="truncate">
                                    {t(lang, youOwe ? "youOwe" : "owes")
                                      .replace("{name}", openDebts[0].personName)
                                      .replace("{amount}", formatBaht(openDebts[0].outstandingSatang, true))}
                                  </span>
                                {:else}
                                  <span class="truncate">
                                    {t(lang, youOwe ? "youOwePeople" : "peopleOwe")
                                      .replace("{n}", String(openDebts.length))
                                      .replace(
                                        "{amount}",
                                        formatBaht(
                                          openDebts.reduce((sum, debt) => sum + debt.outstandingSatang, 0),
                                          true,
                                        ),
                                      )}
                                  </span>
                                {/if}
                              </div>
                            {:else if rec.payback}
                              <div
                                data-owed-note={rec.id}
                                class="text-xs truncate {rec.parseStatus !== 'ok'
                                  ? 'text-[var(--brand-text)] font-medium'
                                  : 'text-[var(--text-muted)]'}"
                              >
                                {t(lang, rec.kind === "spending" ? "paidBackTo" : "paidBackBy").replace(
                                  "{name}",
                                  rec.payback.personName,
                                )}
                              </div>
                            {:else}
                              <div
                                class="flex min-w-0 items-center gap-1.5 text-xs {rec.parseStatus !== 'ok'
                                  ? 'text-[var(--brand-text)] font-medium'
                                  : 'text-[var(--text-muted)]'}"
                              >
                                {#if isSalary(rec)}
                                  <span
                                    data-salary-badge
                                    class="shrink-0 rounded-full border border-emerald-500/40 px-1.5 py-px text-[10px] font-bold text-emerald-500"
                                  >
                                    {t(lang, "salary")}
                                  </span>
                                {/if}
                                {#if isSplit(rec)}
                                  <span
                                    data-split-badge
                                    class="shrink-0 rounded-full border border-[var(--brand-border)] bg-[var(--brand-soft)] px-1.5 py-px text-[10px] font-bold text-[var(--brand-text)]"
                                  >
                                    {t(lang, "splitBadge").replace("{n}", String(partCount(rec)))}
                                  </span>
                                {/if}
                                <span class="truncate">
                                  {rec.payeeRaw || rec.note || (acc ? (lang === "th" ? acc.nameTh : acc.nameEn) : "")}
                                </span>
                              </div>
                            {/if}
                          </div>
                        </div>

                        <div class="flex items-center gap-2 shrink-0">
                          {#if row.notInBudget}
                            <span
                              data-not-in-budget-mark={rec.id}
                              class="flex size-4 shrink-0 items-center justify-center text-[var(--text-muted)]"
                            >
                              <Icon name="eye-off" class="size-3.5" label={t(lang, "notInBudget")} />
                            </span>
                          {/if}
                          {#if rec.parseStatus !== "ok"}
                            <Icon name="pen-line" class="size-4 text-[var(--brand)]" />
                          {/if}
                          {#if rec.source === "recurring"}
                            <Icon name="repeat" class="size-3.5 text-[var(--text-muted)]" label={t(lang, "recurring")} />
                          {/if}
                          <span
                            data-row-amount={row.amountSatang}
                            class="text-sm font-bold {rec.kind === 'income'
                              ? 'text-emerald-500'
                              : rec.kind === 'transfer'
                                ? 'text-[var(--brand-text)]'
                                : 'text-[var(--text-primary)]'}"
                          >
                            {rec.kind === "income" ? "+" : ""}{formatBaht(row.amountSatang)}
                          </span>
                          {#if row.partial}
                            <span class="sr-only">
                              {t(lang, "shareOfFull")
                                .replace("{share}", formatBaht(row.amountSatang, true))
                                .replace("{full}", formatBaht(row.fullSatang, true))}
                            </span>
                          {/if}
                        </div>
                      </SwipeRecordRow>
                      {#if suggestion && suggestedCat && openSwipeId !== rec.id}
                        <button
                          type="button"
                          class="absolute left-2.5 top-1/2 z-10 flex size-11 -translate-y-1/2 flex-col items-center justify-center gap-1"
                          aria-label={t(
                            lang,
                            suggestion.basis === "pattern"
                              ? "suggestCategoryMaybe"
                              : "suggestCategoryConfirm",
                          ).replace(
                            "{category}",
                            lang === "th" ? suggestedCat.nameTh : suggestedCat.nameEn,
                          )}
                          onclick={(event) => {
                            event.stopPropagation();
                            openSuggestion(rec, suggestion, event.currentTarget);
                          }}
                        >
                          <span class="relative flex size-8 items-center justify-center">
                            <div class="opacity-45">
                              <CategoryIcon icon={suggestedCat.icon} color={suggestedCat.color} size="sm" />
                            </div>
                            <span
                              class="pointer-events-none absolute -inset-0.5 rounded-full border border-dashed border-[var(--border-strong)]"
                            ></span>
                          </span>
                          <span class="flex items-center gap-0.5" aria-hidden="true">
                            {#each [1, 2, 3] as dot}
                              <span
                                class="size-1.5 rounded-full {dot <= suggestion.dots
                                  ? suggestion.basis === 'pattern'
                                    ? 'border border-[var(--brand)]'
                                    : 'bg-[var(--brand)]'
                                  : 'border border-[var(--border-strong)]'}"
                              ></span>
                            {/each}
                          </span>
                        </button>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
            </div>
          {/each}
        {/if}
      </div>
      </div>
      </div>
      </div>
    </main>

    <!-- Confirm a category guessed from the person's own history, anchored to its row -->
    {#if suggestionPopup}
      {@const popup = suggestionPopup}
      {@const popupCategory = categoryMeta(popup.suggestion.categoryId)}
      {@const popupName = popupCategory ? (lang === "th" ? popupCategory.nameTh : popupCategory.nameEn) : ""}
      <button
        type="button"
        class="fixed inset-0 z-40 bg-black/10"
        aria-label={t(lang, "close")}
        onclick={() => closeSuggestionPopup()}
      ></button>
      <div
        role="dialog"
        aria-label={t(
          lang,
          popup.suggestion.basis === "pattern"
            ? "suggestCategoryMaybe"
            : "suggestCategoryConfirm",
        ).replace("{category}", popupName)}
        class="fixed inset-x-3 z-50 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xl motion-safe:animate-[moo-suggest-in_140ms_ease-out]"
        style={popup.top !== null ? `top: ${popup.top}px;` : `bottom: ${popup.bottom ?? 12}px;`}
      >
        <div class="flex items-center gap-2">
          {#if popupCategory}
            <CategoryIcon icon={popupCategory.icon} color={popupCategory.color} size="sm" />
          {/if}
          <span class="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">
            {popupName}?
          </span>
        </div>
        {#if popup.suggestion.basis === "pattern"}
          <p class="mt-1 text-xs text-[var(--text-secondary)]">{t(lang, "suggestPatternWhy")}</p>
        {/if}
        <div class="mt-3 flex items-center gap-2">
          <button
            type="button"
            class="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] text-sm font-bold text-[var(--text-secondary)] active:bg-[var(--bg-card-sub)]"
            onclick={dismissSuggestionAndPick}
          >
            <Icon name="x" class="size-4" />
            {t(lang, "suggestNotThis")}
          </button>
          <button
            type="button"
            bind:this={suggestionUseButton}
            class="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand)] text-sm font-bold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
            onclick={() => void confirmSuggestion()}
          >
            <Icon name="check" class="size-4" />
            {t(lang, "suggestUseIt")}
          </button>
        </div>
      </div>
    {/if}

    <!-- The quick category picker, anchored to the row whose icon was tapped -->
    {#if categoryPicker}
      {@const picker = categoryPicker}
      <button
        type="button"
        class="fixed inset-0 z-40 bg-black/10"
        aria-label={t(lang, "close")}
        onclick={() => closeCategoryPicker()}
      ></button>
      <div
        role="dialog"
        aria-label={t(lang, "changeCategory")}
        bind:this={categoryPickerDialog}
        class="fixed inset-x-3 z-50 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xl motion-safe:animate-[moo-suggest-in_140ms_ease-out]"
        style={picker.top !== null
          ? `top: ${picker.top}px; max-height: calc(100dvh - ${picker.top + 12}px);`
          : `bottom: ${picker.bottom ?? 12}px; max-height: calc(100dvh - ${(picker.bottom ?? 12) + 12}px);`}
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "changeCategory")}</span>
          <button
            type="button"
            class="flex size-9 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-[var(--bg-card-sub)]"
            aria-label={t(lang, "close")}
            onclick={() => closeCategoryPicker()}
          >
            <Icon name="x" class="size-4" />
          </button>
        </div>
        <div class="grid grid-cols-4 gap-1">
          {#each pickerCategories as cat (cat.id)}
            <button
              type="button"
              data-picker-category={cat.id}
              onclick={() => void chooseCategory(cat.id)}
              class="flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors {picker.record.categoryId ===
              cat.id
                ? 'bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]'
                : 'active:bg-[var(--bg-card-sub)]'}"
            >
              <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />
              <span
                class="line-clamp-2 text-center text-[11px] leading-tight text-[var(--text-primary)]"
              >
                {lang === "th" ? cat.nameTh : cat.nameEn}
              </span>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Speed-Dial Backdrop -->
    {#if showFabMenu}
      <button
        type="button"
        onclick={() => (showFabMenu = false)}
        class="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs"
        aria-label="Close menu"
      ></button>
      <div class="fixed right-4 bottom-36 z-40 flex flex-col items-end gap-3">
        <button
          type="button"
          onclick={triggerSlipScan}
          class="flex items-center gap-3 text-sm font-bold text-white"
        >
          <span>{t(lang, "scanESlips")}</span>
          <span class="size-11 rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] flex items-center justify-center shadow-lg">
            <Icon name="scan-line" class="size-5" />
          </span>
        </button>
        <button
          type="button"
          onclick={triggerPickPhoto}
          class="flex items-center gap-3 text-sm font-bold text-white"
        >
          <span>{lang === "th" ? "นำเข้าจากรูปสลิป" : "Import Slip Photo"}</span>
          <span class="size-11 rounded-full bg-[var(--hero-icon-bg)] text-[var(--hero-icon-fg)] flex items-center justify-center shadow-lg">
            <Icon name="image-plus" class="size-5" />
          </span>
        </button>
      </div>
    {/if}

    <!-- Split Floating Action Button (+ Add record | ^) -->
    <div
      class="fixed right-4 z-40 inline-flex items-center rounded-full bg-[var(--brand)] text-[var(--brand-contrast)] shadow-xl overflow-hidden"
      style="bottom: calc(max(env(safe-area-inset-bottom), 20px) + 64px); box-shadow: 0 10px 24px -6px var(--hero-shadow); {launchContentAnimates
        ? `transform: translateY(${launchContentOffset}px); opacity: ${launchContentOpacity};`
        : ''}"
    >
      <button
        type="button"
        onclick={() => {
          editingRecord = null;
          recordLightboxOpen = false;
          recordPreset = null;
          recordStartOwed = false;
          recordStartOwe = false;
          showFabMenu = false;
          showRecordSheet = true;
        }}
        class="flex items-center gap-1.5 pl-4 pr-3 py-3 text-sm font-bold active:bg-[var(--brand-deep)]"
      >
        <Icon name="plus" class="size-4" />
        <span>{t(lang, "addRecord")}</span>
      </button>
      <span class="w-px h-5 bg-[var(--brand-contrast)]/30"></span>
      <button
        type="button"
        onclick={() => (showFabMenu = !showFabMenu)}
        class="px-3 py-3 active:bg-[var(--brand-deep)]"
        aria-label="More actions"
      >
        <Icon name="chevron-up" class="size-4 transition-transform {showFabMenu ? 'rotate-180' : ''}" />
      </button>
    </div>
  {:else if activeTab === "wallet"}
    <WalletView
      {lang}
      {accounts}
      {categories}
      refreshToken={walletRefresh}
      backHandler={walletBack}
      onAddRecord={openRecordSheet}
      onAccountsChanged={async () => {
        accounts = await api.getAccounts();
      }}
      reopenSession={walletReopen}
      onSessionReopened={() => (walletReopen = false)}
    />
  {:else if activeTab === "debts"}
    <DebtsView
      {lang}
      {accounts}
      {categories}
      {theme}
      {periodRecords}
      refreshToken={debtsRefresh}
      backHandler={debtsBack}
      onBack={() => (activeTab = "home")}
      onOpenRecord={openDebtRecord}
      onEditOwedRecord={openOwedRecord}
      onAddOwedExpense={openNewOwedExpense}
      onEditOweRecord={openOweRecord}
      onAddOweIncome={openNewOweIncome}
      onChanged={async () => {
        try {
          await refreshPeriodData();
        } catch {
          // Home keeps its last totals; the Debts screen already shows the change.
        }
      }}
    />
  {:else if activeTab === "summary"}
    <SummaryView
      {lang}
      {summary}
      {compare}
      {budgets}
      {categories}
      {accounts}
      {pockets}
      {theme}
      records={periodRecords}
      {drilldownBack}
      activeKind={summaryKind}
      periodLabel={monthLabel(periodOffset)}
      {hand}
      initialView={summaryStartView}
      {includeNonBudget}
      onToggleNonBudget={changeIncludeNonBudget}
      onBack={() => (activeTab = "home")}
      onOpenRecord={(record) => {
        editingRecord = record;
        recordPreset = null;
        recordStartOwed = false;
        recordStartOwe = false;
        recordLightboxOpen = false;
        showRecordSheet = true;
      }}
      onSwipeDelete={queueSwipeDelete}
      onOpenMonthPicker={openMonthPicker}
      onChangeKind={async (k) => {
        summaryKind = k;
        await refreshPeriodData();
      }}
      onPrevPeriod={async () => {
        periodOffset -= 1;
        await refreshPeriodData();
      }}
      onNextPeriod={async () => {
        periodOffset += 1;
        await refreshPeriodData();
      }}
      onAddBudget={async (input) => {
        await api.upsertBudget({
          scopeType: input.scopeType,
          scopeId: input.scopeId,
          periodType: "monthly",
          limitSatang: input.limitSatang,
          alertThresholdPct: 80,
        });
        await refreshPeriodData();
      }}
      onDeleteBudget={async (id) => {
        await api.deleteBudget(id);
        await refreshPeriodData();
      }}
      onAddRecord={() => openRecordSheet()}
    />
  {:else}
    <SettingsView
      {settings}
      {accounts}
      {categories}
      {tags}
      {isScanning}
      {theme}
      {mascot}
      {hand}
      {displayName}
      greeting={displayGreeting}
      {platform}
      {platformAvailable}
      {shareStats}
      appLockAvailable={hasAndroidBridge()}
      appLockEnabled={settings.appLockEnabled}
      onChangeAppLock={changeAppLock}
      reminderAvailable={hasAndroidBridge()}
      reminderEnabled={settings.reminderEnabled}
      reminderTime={settings.reminderTime}
      notificationsBlocked={settings.reminderEnabled && window.MooJotAndroid?.hasNotificationPermission?.() === false}
      onChangeReminder={changeReminder}
      bind:subPage={settingsSubPage}
      sync={syncController}
      {syncRunner}
      {syncAvailable}
      {whatsNewUnseen}
      onWhatsNewSeen={markWhatsNewSeen}
      onWhatsNewAction={whatsNewAction}
      onReplayOnboarding={() => openOnboarding(false)}
      onOpenGuide={(id) => openGuide(id, "replay")}
      onShareSlips={() => (donationSheetOpen = true)}
      onChangeTheme={(nextTheme) => {
        if (nextTheme !== theme) track("setting_changed", { setting: "theme", value: nextTheme });
        theme = nextTheme;
      }}
      onChangeMascot={(nextMascot) => {
        if (nextMascot !== mascot) track("setting_changed", { setting: "mascot", value: nextMascot });
        mascot = nextMascot;
        activeMascot.set(nextMascot);
        saveMascot(nextMascot);
      }}
      onChangeHand={(nextHand) => {
        if (nextHand !== hand) track("setting_changed", { setting: "hand", value: nextHand });
        hand = nextHand;
      }}
      onChangeDisplayName={changeDisplayName}
      onPlatformSignIn={startPlatformSignIn}
      onPlatformSignOut={signOutOfPlatform}
      onPlatformOpen={openPlatformPage}
      onChangeShareStats={(on) => changeShareStats(on, "settings")}
      onSaveSettings={async (draft) => {
        const next = withReminder(withAppLock(draft));
        await api.updateSettings(next);
        if (next.language !== settings.language) {
          track("setting_changed", { setting: "language", value: next.language });
        }
        if (next.monthStartDay !== settings.monthStartDay) {
          track("setting_changed", { setting: "month_start_day", value: next.monthStartDay });
        }
        settings = next;
        await refreshPeriodData();
      }}
      onToggleAccount={async (id, enabled) => {
        await api.toggleAccountEnabled(id, enabled);
        accounts = await api.getAccounts();
      }}
      onScanNow={triggerSlipScan}
      onPickPhoto={triggerPickPhoto}
      onPickStatement={(pdfBase64) => importPdfBase64(pdfBase64, null)}
      onReparseSlips={async () => {
        if (hasAndroidBridge() && window.MooJotAndroid?.hasGalleryPermission()) {
          const targets = await api.getBackfillTargets();
          if (targets.length > 0) {
            isScanning = true;
            window.MooJotAndroid.backfillExistingSlips(JSON.stringify(targets));
            return;
          }
        }
        const res = await api.reparseAllSlips();
        scanBanner = slipRereadRemovedToast(
          res.updated,
          res.transfersDetected,
          res.removedNonSlips,
          lang,
        );
        await refreshPeriodData();
        activeTab = "home";
        celebrateMascot("Slips refreshed!", "ประมวลผลสลิปเรียบร้อย!");
        setTimeout(() => (scanBanner = null), 5000);
      }}
      onOpenRules={async () => {
        payeeRules = await api.listPayeeRules();
        showRulesModal = true;
      }}
      onCreateCategory={async (input) => {
        await api.createCategory(input);
        categories = await api.getCategories();
        celebrateMascot("New category added!", "เพิ่มหมวดหมู่ใหม่แล้ว!");
      }}
      onDeleteCategory={async (id) => {
        await api.deleteCategory(id);
        categories = await api.getCategories();
        await refreshPeriodData();
      }}
      onCreateTag={async (name) => {
        await api.createTag(name);
        tags = await api.getTags();
      }}
      onToggleTag={async (id, disabled) => {
        await api.toggleTagDisabled(id, disabled);
        tags = await api.getTags();
      }}
      onExportCsv={async () => {
        const csv = await api.exportRecordsCsv();
        triggerAndroidDownloadOrShare("openjot-records.csv", "text/csv", csv);
        track("data_exported", { format: "csv" });
      }}
      onExportJson={async () => {
        const json = await api.exportBackupJson();
        triggerAndroidDownloadOrShare("openjot-backup.json", "application/json", json);
        track("data_exported", { format: "json" });
      }}
    />
  {/if}

  <!-- Bottom Navigation Bar -->
  {#if undoDelete}
    <div
      class="fixed inset-x-4 z-[60] flex items-center justify-between gap-3 rounded-2xl bg-[var(--text-primary)] px-4 py-3 text-[var(--bg-canvas)] shadow-xl"
      style="bottom: calc(env(safe-area-inset-bottom) + 84px);"
      role="status"
    >
      <span class="text-sm font-semibold">{t(lang, "recordDeleted")}</span>
      <button
        type="button"
        class="text-sm font-extrabold text-[var(--inverse-accent)]"
        onclick={undoSwipeDelete}
      >
        {t(lang, "undo")}
      </button>
    </div>
  {/if}

  {#if showWhatsNew && whatsNewLaunch?.length}
    <ThumbSheet
      title={t(lang, "whatsNewTitle").replace("{version}", appVersion ?? "")}
      labelId="whats-new-title"
      closeLabel={t(lang, "close")}
      close={whatsNewSheet}
      onClose={closeWhatsNew}
    >
      {#snippet hero()}
        <div class="mb-1 flex justify-center">
          <MooMascot mood="happy" size="md" interactive={false} alt="" />
        </div>
      {/snippet}
      <WhatsNewItems
        releases={whatsNewLaunch}
        {lang}
        showVersions={whatsNewLaunch.length > 1}
        onAction={whatsNewAction}
        appLockAvailable={hasAndroidBridge()}
        reminderAvailable={hasAndroidBridge()}
      />
      {#snippet footer()}
        <button
          type="button"
          onclick={() => whatsNewSheet.current?.()}
          class="w-full rounded-xl bg-[var(--brand)] py-2.5 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
        >
          {t(lang, "whatsNewGotIt")}
        </button>
      {/snippet}
    </ThumbSheet>
  {/if}

  {#if monthPicker}
    <ThumbSheet
      title={lang === "th" ? "ไปที่เดือน" : "Go to month"}
      labelId="month-sheet-title"
      closeLabel={t(lang, "close")}
      close={monthSheet}
      onClose={() => (monthPicker = false)}
    >
      <div class="flex flex-col gap-2">
        {#each monthPickerOffsets() as offset (offset)}
          <button
            type="button"
            aria-current={offset === periodOffset ? "date" : undefined}
            class="rounded-xl py-2.5 text-sm font-bold {offset === 0
              ? 'border border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-contrast)]'
              : offset === periodOffset
                ? 'border border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'}"
            onclick={() => goToPeriod(offset)}
          >
            {monthLabel(offset)}
            {#if offset === 0}
              <span class="ml-1 text-xs font-semibold opacity-90">· {t(lang, "thisMonth")}</span>
            {/if}
          </button>
        {/each}
      </div>
    </ThumbSheet>
  {/if}

  {#if scanStartPrompt}
    <ThumbSheet
      title={t(lang, "scanFrom")}
      labelId="scan-sheet-title"
      closeLabel={t(lang, "close")}
      close={scanSheet}
      onClose={() => (scanStartPrompt = false)}
    >
      <p class="text-xs text-[var(--text-muted)]">
        {lang === "th"
          ? "แตะเดือนแรกที่จะรวม สลิปที่สแกนแล้วจะถูกข้าม"
          : "Tap the first month to include. Slips already scanned are skipped."}
      </p>
      <div class="mt-4 flex flex-col gap-2">
        <button
          type="button"
          class="rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-[var(--brand-contrast)]"
          onclick={() => startSlipScan(monthStartSec(periodOffset))}
        >
          {monthLabel(periodOffset)}
        </button>
        <button
          type="button"
          class="rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-primary)]"
          onclick={() => startSlipScan(monthStartSec(periodOffset - 3))}
        >
          {lang === "th"
            ? `3 เดือนจาก ${monthLabel(periodOffset)}`
            : `3 months from ${monthLabel(periodOffset)}`}
        </button>
        <button
          type="button"
          class="rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-primary)]"
          onclick={() => startSlipScan(monthStartSec(periodOffset - 12))}
        >
          {lang === "th"
            ? `1 ปีจาก ${monthLabel(periodOffset)}`
            : `1 year from ${monthLabel(periodOffset)}`}
        </button>
      </div>
      <div class="mt-4">
        <div class="text-xs font-bold text-[var(--text-primary)]">
          {lang === "th" ? "สแกนแล้ว" : "Already scanned"}
        </div>
        {#if scannedMonths.length === 0}
          <p class="mt-1 text-xs text-[var(--text-muted)]">
            {lang === "th" ? "ยังไม่มี" : "None yet"}
          </p>
        {:else}
          <div class="mt-2 flex flex-wrap gap-1.5">
            {#each scannedMonths as key (key)}
              <span class="rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-text)]">
                {formatMonthKey(key)}
              </span>
            {/each}
          </div>
        {/if}
      </div>
    </ThumbSheet>
  {/if}

  {#if pdfPrompt}
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4">
      <form
        class="w-full max-w-md rounded-3xl bg-[var(--bg-card)] p-5 shadow-xl"
        onsubmit={(event) => {
          event.preventDefault();
          if (!pdfPrompt || pdfBusy) return;
          void importPdfBase64(pdfPrompt.pdfBase64, pdfPassword);
        }}
      >
        <h2 class="text-base font-extrabold text-[var(--text-primary)]">{t(lang, "statementPassword")}</h2>
        <p class="mt-1 text-xs text-[var(--text-muted)]">{t(lang, "statementPasswordHint")}</p>
        {#if pdfPrompt.wrong}
          <p class="mt-2 text-xs font-semibold text-rose-500">{t(lang, "wrongPassword")}</p>
        {/if}
        <input
          type="password"
          autocomplete="off"
          bind:value={pdfPassword}
          class="mt-4 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
        />
        <div class="mt-4 flex gap-2">
          <button
            type="button"
            class="flex-1 rounded-xl border border-[var(--border-subtle)] py-2.5 text-sm font-bold text-[var(--text-secondary)]"
            onclick={() => {
              pdfPrompt = null;
              pdfPassword = "";
            }}
          >
            {t(lang, "cancel")}
          </button>
          <button
            type="submit"
            class="flex-1 rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-[var(--brand-contrast)] disabled:opacity-60"
            disabled={pdfBusy || pdfPassword.trim() === ""}
          >
            {t(lang, "confirm")}
          </button>
        </div>
      </form>
    </div>
  {/if}

  <nav
    data-app-nav
    class="fixed bottom-0 left-0 right-0 z-30 backdrop-blur-md border-t border-[var(--border-subtle)] grid grid-cols-3 pt-1.5 {activeTab === 'summary' || activeTab === 'debts'
      ? 'hidden'
      : ''}"
    style="background-color: var(--nav-bg); padding-bottom: max(env(safe-area-inset-bottom), 20px); {launchContentAnimates
      ? `transform: translateY(${launchContentOffset}px); opacity: ${launchContentOpacity};`
      : ''}"
  >
    <button
      type="button"
      aria-current={activeTab === "home" ? "page" : undefined}
      onclick={() => {
        if (activeTab === "home") {
          scrollToTop();
          return;
        }
        // The Wallet tab may have changed a pocket this row draws.
        if (activeTab === "wallet") void refreshPockets();
        activeTab = "home";
      }}
      class="flex flex-col items-center gap-1 text-[11px] font-bold {activeTab === 'home'
        ? 'text-[var(--nav-active)]'
        : 'text-[var(--text-muted)]'}"
    >
      <span
        class="grid h-7 w-14 place-items-center rounded-full motion-safe:transition-colors motion-safe:duration-150 {activeTab ===
        'home'
          ? 'bg-[var(--nav-indicator)]'
          : 'bg-transparent'}"
      >
        <Icon name="house" class="size-5" />
      </span>
      <span>{t(lang, "home")}</span>
    </button>
    <button
      type="button"
      aria-current={activeTab === "wallet" ? "page" : undefined}
      onclick={() => {
        if (activeTab === "wallet") {
          scrollToTop();
          return;
        }
        activeTab = "wallet";
      }}
      class="flex flex-col items-center gap-1 text-[11px] font-bold {activeTab === 'wallet'
        ? 'text-[var(--nav-active)]'
        : 'text-[var(--text-muted)]'}"
    >
      <span
        class="grid h-7 w-14 place-items-center rounded-full motion-safe:transition-colors motion-safe:duration-150 {activeTab ===
        'wallet'
          ? 'bg-[var(--nav-indicator)]'
          : 'bg-transparent'}"
      >
        <Icon name="wallet" class="size-5" />
      </span>
      <span>{t(lang, "wallet")}</span>
    </button>
    <button
      type="button"
      aria-current={activeTab === "settings" ? "page" : undefined}
      aria-label={syncAttention ? `${t(lang, "myMoo")}, ${t(lang, "syncRowAttention")}` : undefined}
      onclick={() => {
        settingsSubPage = null;
        if (activeTab === "settings") {
          scrollToTop();
          return;
        }
        activeTab = "settings";
      }}
      class="relative flex flex-col items-center gap-1 text-[11px] font-bold {activeTab === 'settings'
        ? 'text-[var(--nav-active)]'
        : 'text-[var(--text-muted)]'}"
    >
      <span
        class="grid h-7 w-14 place-items-center rounded-full motion-safe:transition-colors motion-safe:duration-150 {activeTab ===
        'settings'
          ? 'bg-[var(--nav-indicator)]'
          : 'bg-transparent'}"
      >
        <Icon name="user" class="size-5" />
      </span>
      <span>{t(lang, "myMoo")}</span>
      {#if syncAttention}
        <span class="absolute left-[calc(50%+22px)] top-0.5 size-2.5 rounded-full bg-[var(--brand)]" aria-hidden="true"></span>
      {/if}
    </button>
  </nav>

  <!-- Add / Edit Record Modal -->
  {#if showRecordSheet && !splitReadOnly && !(editingRecord !== null && isSalary(editingRecord))}
    <RecordSheet
      {lang}
      {accounts}
      {categories}
      {tags}
      editing={editingRecord}
      initialKind={recordPreset?.kind ?? null}
      initialAccountId={sheetStart.accountId}
      initialPocketId={sheetStart.pocketId}
      initialHoldingId={recordPreset?.holdingId ?? null}
      initialTransfer={startTransfer}
      initialAmountSatang={recordPreset?.payBill?.amountSatang ?? null}
      payFromOf={holdingStartSlot}
      copyOf={recordPreset?.copyOf ?? null}
      startOwed={recordStartOwed}
      startOwe={recordStartOwe}
      bind:showLightbox={recordLightboxOpen}
      onSave={handleSaveRecord}
      onDelete={handleDeleteRecord}
      onDuplicate={duplicateRecord}
      onOpenSalary={openSalarySheet}
      editSplitTransactions={settings.editSplitTransactions}
      onClose={() => {
        showRecordSheet = false;
        recordLightboxOpen = false;
        editingRecord = null;
        recordPreset = null;
        recordStartOwed = false;
        recordStartOwe = false;
      }}
    />
  {/if}

  {#if splitReadOnly && editingRecord !== null}
    <SplitView
      {lang}
      {accounts}
      {categories}
      record={editingRecord}
      onClose={() => {
        showRecordSheet = false;
        editingRecord = null;
      }}
      onOpenSettings={() => {
        showRecordSheet = false;
        editingRecord = null;
        activeTab = "settings";
      }}
    />
  {/if}

  {#if showRecordSheet && editingRecord !== null && isSalary(editingRecord)}
    <SalarySheet
      {lang}
      {accounts}
      initial={editingRecord}
      preset={null}
      onSave={handleSaveRecord}
      onDelete={handleDeleteRecord}
      onClose={closeSalarySheet}
    />
  {:else if showSalarySheet}
    <SalarySheet
      {lang}
      {accounts}
      initial={null}
      preset={salarySheetPreset}
      onSave={handleSaveRecord}
      onDelete={handleDeleteRecord}
      onClose={closeSalarySheet}
    />
  {/if}

  <!-- Auto-Categorize Rules Modal -->
  {#if showRulesModal}
    <RulesModal
      {lang}
      {categories}
      rules={payeeRules}
      onAddRule={async (pattern, categoryId) => {
        await api.upsertPayeeRule(pattern, categoryId);
        payeeRules = await api.listPayeeRules();
      }}
      onDeleteRule={async (id) => {
        await api.deletePayeeRule(id);
        payeeRules = await api.listPayeeRules();
      }}
      onApplyAll={async () => {
        const count = await api.autoCategorizeUncategorized();
        await refreshPeriodData();
        celebrateMascot(
          countLabel(count, "en", "autoCategorizedRecordsOne", "autoCategorizedRecords"),
          countLabel(count, "th", "autoCategorizedRecordsOne", "autoCategorizedRecords"),
        );
        return count;
      }}
      onClose={() => (showRulesModal = false)}
    />
  {/if}

  <!-- Search Full-Screen Overlay -->
  {#if showSearch}
    <SearchOverlay
      {lang}
      query={searchQuery}
      results={searchResults}
      {categories}
      onQuery={runSearch}
      onBack={() => (showSearch = false)}
      onOpen={(rec) => {
        showSearch = false;
        editingRecord = rec;
        recordPreset = null;
        recordStartOwed = false;
        recordStartOwe = false;
        recordLightboxOpen = false;
        showRecordSheet = true;
      }}
    />
  {/if}

  {#if showFilterSheet}
    <ThumbSheet
      title={t(lang, "filterRecords")}
      labelId="filter-sheet-title"
      closeLabel={t(lang, "close")}
      close={filterSheet}
      onClose={() => (showFilterSheet = false)}
    >
      {#snippet actions()}
        <button
          type="button"
          onclick={async () => {
            filterAccountIds = [];
            await refreshPeriodData();
            filterSheet.current?.();
          }}
          class="text-sm font-bold text-[var(--brand)]"
        >
          {t(lang, "reset")}
        </button>
      {/snippet}
      <div class="space-y-1">
        {#each visibleAccounts as acc}
          {@const checked = filterAccountIds.includes(acc.id)}
          <label class="flex items-center justify-between py-2">
            <div class="flex items-center gap-3">
              <span class="size-4 rounded-full" style="background-color: {acc.color};"></span>
              <span class="text-sm font-medium text-[var(--text-primary)]">
                {lang === "th" ? acc.nameTh : acc.nameEn}
              </span>
            </div>
            <input
              type="checkbox"
              {checked}
              onchange={() => {
                if (checked) {
                  filterAccountIds = filterAccountIds.filter((x) => x !== acc.id);
                } else {
                  filterAccountIds = [...filterAccountIds, acc.id];
                }
              }}
              class="size-5 accent-[var(--brand)]"
            />
          </label>
        {/each}
      </div>
      {#snippet footer()}
        <button
          type="button"
          onclick={async () => {
            await refreshPeriodData();
            filterSheet.current?.();
          }}
          class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-bold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
        >
          {t(lang, "apply")}
        </button>
      {/snippet}
    </ThumbSheet>
  {/if}
</div>

{#if feedbackSheetOpen}
  <FeedbackSheet
    lang={lang}
    onClose={() => (feedbackSheetOpen = false)}
    onSent={() => updateFeedbackCard({ used: true })}
  />
{/if}

{#if donationSheetOpen}
  <DonationSheet lang={lang} onClose={() => (donationSheetOpen = false)} />
{/if}

{#if activeGuide}
  {@const guide = guideById(activeGuide.id)}
  {@const widgetManual = guide.id === "widget" && (!widgetPinOffered || guidePinFailed)}
  {@const prompting = activeGuide.mode === "prompt"}
  <GuideSheet
    guideId={guide.id}
    title={prompting ? t(lang, "guideReminderAsk") : t(lang, guide.titleKey)}
    points={guide.points.map((point) => ({ icon: point.icon, text: t(lang, point.textKey) }))}
    picture={guide.picture}
    icon={guide.icon}
    dontShowLabel={activeGuide.mode === "replay" ? undefined : t(lang, "guideDontShow")}
    primaryLabel={prompting
      ? t(lang, "guideReminderOn")
      : guide.id === "widget" && !widgetManual
        ? t(lang, "guideWidgetAdd")
        : t(lang, "guideGotIt")}
    secondaryLabel={prompting ? t(lang, "guideReminderLater") : undefined}
    timeLabel={prompting
      ? t(lang, "guideReminderAt").replace(
          "{time}",
          /^\d{2}:\d{2}$/.test(settings.reminderTime) ? settings.reminderTime : "20:00",
        )
      : undefined}
    manualSteps={widgetManual ? t(lang, "whatsNewWidgetSteps") : undefined}
    notice={guideNotice ?? undefined}
    closeLabel={t(lang, "close")}
    closer={guideCloser}
    onPrimary={guidePrimary}
    onSecondary={finishGuide}
    onClose={finishGuide}
  />
{/if}

{#if showLaunchIntro && lockState === "open"}
  <LaunchIntro
    variant={launchVariant}
    geometry={launchGeometry}
    onFrame={applyLaunchFrame}
    onDone={finishLaunch}
  />
{/if}

{#if homeWalkStart}
  <!-- The first-run finish: Home's walk, opened on its glance at the tour's band. -->
  <LaunchIntro
    variant="walk"
    geometry={launchGeometry}
    startAt={WALK_GLANCE_MS}
    onFrame={applyLaunchFrame}
    onDone={finishHomeWalk}
  />
{/if}

{#if showOnboarding}
  <Onboarding
    {settings}
    {theme}
    {hand}
    initialLanguage={onboardingLanguage}
    replay={onboardingReplay}
    {shareStats}
    {displayName}
    accountName={platform.name ?? ""}
    introPending={showLaunchIntro && launchVariant === "tour"}
    finishWalk={!launchIntroSkipped()}
    onChangeShareStats={(on) => changeShareStats(on, "onboarding")}
    bind:backHandler={onboardingBack}
    onChangeTheme={(next) => (theme = next)}
    onChangeHand={(next) => (hand = next)}
    onChangeDisplayName={changeDisplayName}
    onSaveSettings={async (draft) => {
      const next = withReminder(withAppLock(draft));
      await api.updateSettings(next);
      settings = next;
      await refreshPeriodData();
    }}
    onFinish={closeOnboarding}
  />
{/if}

{#if lockState === "checking"}
  <!-- Reading the lock setting: a plain cover, so nothing shows before a possible prompt. -->
  <div class="fixed inset-0 z-[200] bg-[var(--bg-canvas)]" aria-hidden="true"></div>
{:else if lockState !== "open"}
  <LockScreen {lang} busy={unlocking} message={lockMessage} onUnlock={unlockApp} />
{/if}
