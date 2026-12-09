<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { asset } from "$lib/assets";
  import { getVersion } from "@tauri-apps/api/app";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { FEEDBACK_EMAIL, androidVersionFromUserAgent } from "$lib/feedback";
  import { openFeedbackMail } from "$lib/feedbackClient";
  import { api } from "$lib/api";
  import { formatShortDate } from "$lib/format";
  import CategoryIcon from "./CategoryIcon.svelte";
  import LegalText from "./LegalText.svelte";
  import PeekRobot from "./PeekRobot.svelte";
  import FeedbackSheet from "./FeedbackSheet.svelte";
  import { peekVisibleHeight } from "$lib/peek";
  import { pickQuote } from "$lib/quotes";
  import { INTAKE_LIVE } from "$lib/intake";
  import { CAT_COLORS, CAT_ICONS } from "$lib/styleChoices";
  import termsMarkdown from "../../../docs/terms-of-service.md?raw";
  import privacyMarkdown from "../../../docs/privacy-policy.md?raw";
  import termsMarkdownTh from "../../../docs/terms-of-service.th.md?raw";
  import privacyMarkdownTh from "../../../docs/privacy-policy.th.md?raw";
  import WhatsNewItems from "./WhatsNewItems.svelte";
  import AccountView from "./AccountView.svelte";
  import SyncView from "./SyncView.svelte";
  import { get } from "svelte/store";
  import { claimBack } from "$lib/backClaims";
  import { syncIsOnHere, syncNeedsAttention, syncRowKey } from "$lib/sync.ts";
  import type { SyncController, SyncRunnerHandle, SyncState } from "$lib/syncController.ts";
  import { CHANGELOG, type WhatsNewAction } from "$lib/whatsNew";
  import { GUIDES, howToHint, type GuideId } from "$lib/guides";
  import { t, type I18nKey } from "$lib/i18n";
  import { accountRowSubtitle, type PlatformState } from "$lib/platformAccount";
  import type { AppTheme, HandMode } from "$lib/theme";
  import type { Mascot } from "$lib/mascot";
  import type { Account, AppSettings, Category, LocalReceipt, ReceiptState, Tag } from "$lib/types";

  export type SettingsSubPage =
    | null
    | "account"
    | "sync"
    | "appearance"
    | "howto"
    | "slips"
    | "categories"
    | "calendar"
    | "data"
    | "whatsnew"
    | "about"
    | "terms"
    | "privacy"
    | "licenses";

  const GITHUB_URL =
    "https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot";

  let {
    settings,
    accounts,
    categories,
    tags,
    isScanning,
    theme = "orange-black",
    mascot = "robot",
    hand = "right",
    displayName = "",
    greeting = "",
    platform = { status: "signed-out" },
    platformAvailable = false,
    shareStats = false,
    appLockAvailable = false,
    appLockEnabled = false,
    onChangeAppLock,
    reminderAvailable = false,
    reminderEnabled = false,
    reminderTime = "20:00",
    notificationsBlocked = false,
    onChangeReminder,
    whatsNewUnseen = false,
    onWhatsNewSeen,
    onWhatsNewAction,
    subPage = $bindable<SettingsSubPage>(null),
    onChangeTheme,
    onChangeMascot,
    onChangeHand,
    onChangeDisplayName,
    onPlatformSignIn,
    onPlatformSignOut,
    onPlatformOpen,
    onChangeShareStats,
    onSaveSettings,
    onToggleAccount,
    onScanNow,
    onPickPhoto,
    onPickStatement,
    onReparseSlips,
    onOpenRules,
    onCreateCategory,
    onDeleteCategory,
    onCreateTag,
    onToggleTag,
    onExportCsv,
    onExportJson,
    onReplayOnboarding,
    onOpenGuide,
    onShareSlips,
    sync,
    syncRunner,
    syncAvailable = false,
  }: {
    settings: AppSettings;
    accounts: Account[];
    categories: Category[];
    tags: Tag[];
    isScanning: boolean;
    theme?: AppTheme;
    mascot?: Mascot;
    hand?: HandMode;
    /** The person's name, used to greet them. "" until they set one. */
    displayName?: string;
    /** The name to show wherever the app greets: the typed name, else the account's. */
    greeting?: string;
    /** The optional Trajectonomics account, owned by native code. */
    platform?: PlatformState;
    /** True in the Android app and the Demo; false in the browser preview. */
    platformAvailable?: boolean;
    /** Anonymous usage stats switch (opt-in, off by default). See $lib/analytics. */
    shareStats?: boolean;
    /** The app lock needs Android's unlock prompt, so the switch only shows in the app. */
    appLockAvailable?: boolean;
    /** Opt-in fingerprint / phone-PIN lock (#79). */
    appLockEnabled?: boolean;
    /** Returns why the switch couldn't change, or null when it did (or the person cancelled). */
    onChangeAppLock?: (on: boolean) => Promise<string | null>;
    /** The reminder needs Android's alarm and notifications, so it only shows in the app. */
    reminderAvailable?: boolean;
    /** Opt-in daily reminder (#80). */
    reminderEnabled?: boolean;
    /** "HH:MM" */
    reminderTime?: string;
    /** The reminder is on but Android notifications are off for OpenJot. */
    notificationsBlocked?: boolean;
    /** Returns why the reminder couldn't change, or null when it did. */
    onChangeReminder?: (enabled: boolean, time: string) => Promise<string | null>;
    /** The installed version has release notes the person hasn't opened yet (#104): shows a dot. */
    whatsNewUnseen?: boolean;
    /** Called when the "What's new" page opens, so the app records the version as seen. */
    onWhatsNewSeen?: () => void;
    /** "Turn on" and "Send" on the "What's new" page; without it the page is read-only. */
    onWhatsNewAction?: (action: Exclude<WhatsNewAction, "widget-help">) => void;
    subPage?: SettingsSubPage;
    onChangeTheme: (next: AppTheme) => void;
    onChangeMascot: (next: Mascot) => void;
    onChangeHand: (next: HandMode) => void;
    /** Saves the name and updates the greeting above it. */
    onChangeDisplayName: (next: string) => void;
    onPlatformSignIn: () => void;
    onPlatformSignOut: () => void;
    onPlatformOpen: (path: string) => void;
    onChangeShareStats: (on: boolean) => void;
    onSaveSettings: (next: AppSettings) => Promise<void>;
    onToggleAccount: (id: string, enabled: boolean) => Promise<void>;
    onScanNow: () => Promise<void>;
    onPickPhoto: () => void;
    onPickStatement: (pdfBase64: string) => void;
    onReparseSlips: () => Promise<void>;
    onOpenRules: () => void;
    onCreateCategory: (input: {
      nameEn: string;
      nameTh: string;
      kind: "spending" | "income";
      icon: string;
      color: string;
    }) => Promise<void>;
    onDeleteCategory: (id: string) => Promise<void>;
    onCreateTag: (name: string) => Promise<void>;
    onToggleTag: (id: string, disabled: boolean) => Promise<void>;
    onExportCsv: () => Promise<void>;
    onExportJson: () => Promise<void>;
    onReplayOnboarding?: () => void;
    /** Opens one guide sheet from How to, whether or not it was dismissed. */
    onOpenGuide?: (id: GuideId) => void;
    /** Sync's store and actions: the Sync row, the Account banner and the Sync sub-page read them. */
    sync: SyncController;
    /** Runs Sync now, from the sub-page's button. */
    syncRunner: SyncRunnerHandle;
    /** True where the Android bridge has Sync's keys: the phone, not the browser preview. */
    syncAvailable?: boolean;
    /** Opens the donation sheet from "Review slips to share" (#1195). */
    onShareSlips?: () => void;
  } = $props();

  const initialSettings = untrack(() => settings);
  let draft = $state<AppSettings>({
    ...initialSettings,
    ownerNames: [...initialSettings.ownerNames],
  });
  let ownerNamesCsv = $state(initialSettings.ownerNames.join(", "));
  let editingOwners = $state(false);
  let ownerSavedToast = $state(false);
  let savedToast = $state(false);
  let appLockBusy = $state(false);
  let appLockError = $state<string | null>(null);

  async function toggleAppLock(input: HTMLInputElement) {
    if (!onChangeAppLock || appLockBusy) return;
    const on = input.checked;
    appLockBusy = true;
    appLockError = null;
    try {
      appLockError = await onChangeAppLock(on);
    } finally {
      appLockBusy = false;
      // The switch follows the saved value, whatever the prompt said.
      input.checked = appLockEnabled;
    }
  }

  let reminderBusy = $state(false);
  let reminderError = $state<string | null>(null);

  async function saveReminder(enabled: boolean, time: string, input?: HTMLInputElement) {
    if (!onChangeReminder || reminderBusy) return;
    reminderBusy = true;
    reminderError = null;
    try {
      reminderError = await onChangeReminder(enabled, time);
    } finally {
      reminderBusy = false;
      // The switch follows the saved value, whatever happened.
      if (input) input.checked = reminderEnabled;
    }
  }

  let newTagName = $state("");
  let newCatEn = $state("");
  let newCatTh = $state("");
  let newCatKind = $state<"spending" | "income">("spending");
  let newCatIcon = $state<string>("coffee");
  let newCatColor = $state<string>("#FF4D94");
  let catSavedToast = $state(false);
  let catError = $state("");
  let deletingCatId = $state<string | null>(null);
  let showAllBanks = $state(false);
  let statementInput = $state<HTMLInputElement | null>(null);

  $effect(() => {
    const incoming = settings;
    if (!editingOwners) {
      ownerNamesCsv = incoming.ownerNames.join(", ");
    }
    draft = {
      ...incoming,
      ownerNames: [...incoming.ownerNames],
    };
  });

  // Scroll to top cleanly when navigating into/out of a settings sub-page
  $effect(() => {
    void subPage;
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  });

  // The hub's robot waits at the navigation until the page is scrolled to its end, where the
  // last row's padding leaves it clear, so it never covers a row or a chevron. The brand strip
  // appears with any scroll, so rows slide under it instead of under the status bar's clock.
  let atBottom = $state(false);
  let scrolled = $state(false);
  onMount(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      atBottom = window.innerHeight + window.scrollY >= doc.scrollHeight - 24;
      scrolled = window.scrollY > 8;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  });

  // The installed version, shown under the legal links. Asked for only when About opens.
  let appVersion = $state("");
  $effect(() => {
    if (subPage !== "about" || appVersion) return;
    getVersion()
      .then((v) => (appVersion = v))
      .catch(() => {});
  });

  const lang = $derived(settings.language);

  // The Info header's greeting and the Account row share the name rule: the typed name wins,
  // the signed-in account's name is the fallback (see $lib/platformAccount).
  const accountSubtitle = $derived(
    accountRowSubtitle(displayName, platform, {
      nameNotSet: t(lang, "nameNotSet"),
      signedIn: t(lang, "accountSignedIn"),
    }),
  );
  // A photo that failed to load keeps the user icon until a different picture arrives.
  let accountPhotoFailed = $state(false);
  $effect(() => {
    void platform.picture;
    accountPhotoFailed = false;
  });

  // The hero's draw is fixed once each time the Info tab opens (SettingsView is made when
  // the tab is shown), and the quote follows the app's Language, so changing it while Info
  // is open picks a quote in the new Language from the same draw.
  const quoteDraw = Math.random();
  const quote = $derived(pickQuote(quoteDraw, lang));

  /** A dictionary string with its {name} filled in. */
  const withName = (key: I18nKey, name: string) => t(lang, key).replace("{name}", () => name);
  // The Info tab's bank list is about banks and e-wallets (shared album, owner names), not
  // the investment apps, which are Wallets of their own (ADR 0014).
  const bankAccounts = $derived(
    accounts.filter((a) => a.kind !== "cash" && a.kind !== "invest" && a.kind !== "card"),
  );
  const enabledBankCount = $derived(bankAccounts.filter((b) => b.enabled).length);
  const sortedCategories = $derived([
    ...categories.filter((c) => !c.isSystem),
    ...categories.filter((c) => c.isSystem),
  ]);

  function parseOwnerCsv(raw: string): string[] {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function saveOwnerNames() {
    editingOwners = false;
    const names = parseOwnerCsv(ownerNamesCsv);
    ownerNamesCsv = names.join(", ");
    await onSaveSettings({ ...draft, ownerNames: names });
    ownerSavedToast = true;
    setTimeout(() => (ownerSavedToast = false), 2200);
  }

  async function saveAllSettings() {
    const names = parseOwnerCsv(ownerNamesCsv);
    ownerNamesCsv = names.join(", ");
    await onSaveSettings({ ...draft, ownerNames: names });
    savedToast = true;
    setTimeout(() => (savedToast = false), 1800);
  }

  async function addTag() {
    if (!newTagName.trim()) return;
    await onCreateTag(newTagName.trim());
    newTagName = "";
  }

  async function addCategory() {
    const en = newCatEn.trim() || newCatTh.trim();
    const th = newCatTh.trim() || newCatEn.trim();
    if (!en) {
      catError = lang === "th" ? "กรุณากรอกชื่อหมวดหมู่" : "Enter a category name";
      return;
    }
    catError = "";
    try {
      await onCreateCategory({
        nameEn: en,
        nameTh: th,
        kind: newCatKind,
        icon: newCatIcon,
        color: newCatColor,
      });
      newCatEn = "";
      newCatTh = "";
      catSavedToast = true;
      setTimeout(() => (catSavedToast = false), 2000);
    } catch (e) {
      catError = String(e);
    }
  }

  // Why the last delete was refused: a split still uses the category (ADR 0022).
  let deleteCatError = $state("");

  async function removeCategory(id: string) {
    if (deletingCatId) return;
    deletingCatId = id;
    deleteCatError = "";
    try {
      await onDeleteCategory(id);
    } catch (e) {
      deleteCatError = String(e).includes("used by a split") ? t(lang, "categoryInSplit") : String(e);
    } finally {
      deletingCatId = null;
    }
  }

  // The third-party notices are generated into static/third-party-notices.txt (tools/third-party-notices.mjs).
  // They are a few MB, so they load only when the page opens, and render in chunks the browser can skip
  // while they are off screen.
  const NOTICES_URL = asset("/third-party-notices.txt");
  const NOTICES_FIRST_LINE = "OPENJOT THIRD-PARTY NOTICES";
  const NOTICE_CHUNK_LINES = 300;
  let noticesState = $state<"idle" | "loading" | "ready" | "error">("idle");
  let noticeChunks = $state<string[]>([]);

  async function loadNotices() {
    if (noticesState === "loading" || noticesState === "ready") return;
    noticesState = "loading";
    try {
      const res = await fetch(NOTICES_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      // A missing file can come back as the app shell (single-page fallback) with a 200.
      if (!text.startsWith(NOTICES_FIRST_LINE)) throw new Error("not the notices file");
      const lines = text.split("\n");
      const chunks: string[] = [];
      for (let i = 0; i < lines.length; i += NOTICE_CHUNK_LINES) {
        chunks.push(lines.slice(i, i + NOTICE_CHUNK_LINES).join("\n"));
      }
      noticeChunks = chunks;
      noticesState = "ready";
    } catch {
      noticesState = "error";
    }
  }

  $effect(() => {
    if (subPage === "licenses") void untrack(loadNotices);
  });

  $effect(() => {
    if (subPage === "data" && INTAKE_LIVE) untrack(() => void loadIntake());
  });

  $effect(() => {
    if (subPage === "whatsnew") untrack(() => onWhatsNewSeen?.());
  });

  const subPageTitle = $derived.by(() => {
    switch (subPage) {
      case "whatsnew":
        return t(lang, "whatsNew");
      case "account":
        return t(lang, "account");
      case "sync":
        return t(lang, "syncTitle");
      case "appearance":
        return lang === "th" ? "ธีมและภาษา" : "Appearance & Theme";
      case "howto":
        return t(lang, "howToUse");
      case "slips":
        return lang === "th" ? "สแกนสลิปและธนาคาร" : "Bank Slips & Auto-Scan";
      case "categories":
        return lang === "th" ? "หมวดหมู่และป้ายกำกับ" : "Categories & Tags";
      case "calendar":
        return t(lang, "calendarSettings");
      case "data":
        return t(lang, "backupAndExport");
      case "about":
        return lang === "th" ? "เกี่ยวกับ" : "About";
      case "terms":
        return lang === "th" ? "ข้อกำหนดการใช้" : "Terms";
      case "privacy":
        return lang === "th" ? "ความเป็นส่วนตัว" : "Privacy";
      case "licenses":
        return lang === "th" ? "สัญญาอนุญาตโอเพนซอร์ส" : "Open-source licenses";
      default:
        return "";
    }
  });

  // Sync's store, read for the Info row and the Account banner. The sub-page reads it for itself.
  let syncState = $state<SyncState>(untrack(() => get(sync)));
  $effect(() => sync.subscribe((next) => (syncState = next)));
  /** The Sync row's dot: the same rule as the Info button's (docs/sync-screens.md, section 1). */
  const syncAttention = $derived(syncNeedsAttention(syncState.status, syncState.recoveryKey !== null));

  function closeSubPage() {
    // A Sync step with a Back of its own takes the press first (`$lib/backClaims`).
    if (subPage === "sync" && claimBack()) return;
    if (subPage === "terms" || subPage === "privacy" || subPage === "licenses") subPage = "about";
    else subPage = null;
  }

  // Send feedback (#90): the row used to open the email app, with a phone without one getting
  // the address copied instead (feedbackClient), so a tap was never dead. The intake Worker is
  // live (#1195, 2026-12-05), so the same row opens the in-app form.
  let feedbackNote = $state<string | null>(null);
  let feedbackNoteTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackSheetOpen = $state(false);

  function showFeedbackNote(text: string) {
    feedbackNote = text;
    clearTimeout(feedbackNoteTimer);
    feedbackNoteTimer = setTimeout(() => (feedbackNote = null), 3500);
  }

  async function sendFeedback() {
    if (INTAKE_LIVE) {
      feedbackSheetOpen = true;
      return;
    }
    const result = await openFeedbackMail(lang);
    if (result === "copied") showFeedbackNote(t(lang, "feedbackNoEmailApp"));
  }

  async function openGitHub() {
    try {
      await openUrl(GITHUB_URL);
    } catch {
      window.open(GITHUB_URL, "_blank", "noopener");
    }
  }

  // What was shared with Trajectonomics (#1195): the receipts this phone saved, and
  // the Worker's held/gone answer. Shown only when the intake Worker is live.
  let intakeReceipts = $state<LocalReceipt[]>([]);
  let intakeStates = $state<Record<string, ReceiptState>>({});
  let intakeOffline = $state(false);
  let intakeLoading = $state(false);
  let intakeChecked = $state(false);
  let intakeConfirmId = $state<string | null>(null);
  let intakeDeletingId = $state<string | null>(null);
  let intakeNote = $state<string | null>(null);
  let donationCount = $state(0);

  async function loadIntake() {
    intakeLoading = true;
    intakeNote = null;
    intakeConfirmId = null;
    try {
      intakeReceipts = await api.intakeReceipts();
      const status = await api.intakeReceiptsStatus();
      intakeStates = status.states;
      intakeOffline = status.offline;
      intakeChecked = true;
    } catch (error) {
      console.error("intake receipts", error);
      intakeOffline = true;
    } finally {
      intakeLoading = false;
    }
    // The count of slips left to share is read from this phone only, so its failure
    // never claims the service was unreachable; the button simply stays hidden.
    try {
      const android = androidVersionFromUserAgent(navigator.userAgent);
      const platform = android === null ? null : `Android ${android}`;
      const candidates = await api.donationCandidates(lang, platform);
      donationCount = candidates.items.length;
    } catch (error) {
      console.error("donation candidates", error);
      donationCount = 0;
    }
  }

  function receiptState(receipt: LocalReceipt): ReceiptState {
    const known = intakeStates[receipt.id];
    if (known !== undefined) return known;
    const today = new Date().toISOString().slice(0, 10);
    return receipt.expiresOn < today ? "gone" : "unknown";
  }

  function receiptStateLabel(state: ReceiptState): string {
    if (state === "held") return t(lang, "intakeStateHeld");
    if (state === "gone") return t(lang, "intakeStateGone");
    return t(lang, "intakeStateUnknown");
  }

  async function deleteReceipt(id: string) {
    if (intakeDeletingId !== null) return;
    intakeDeletingId = id;
    intakeNote = null;
    try {
      await api.deleteIntakeReceipt(id);
      intakeReceipts = intakeReceipts.filter((receipt) => receipt.id !== id);
      intakeConfirmId = null;
    } catch (error) {
      console.error("delete intake receipt", error);
      intakeNote = t(lang, "intakeDeleteFailed");
    } finally {
      intakeDeletingId = null;
    }
  }
</script>

<div
  class="bg-[var(--bg-canvas)] {subPage === null
    ? 'min-h-screen'
    : 'fixed inset-0 z-10 flex flex-col overflow-hidden'}"
  style={subPage === null
    ? `padding-bottom: calc(7rem + ${peekVisibleHeight("info")}px);`
    : undefined}
>
  {#if scrolled && subPage === null}
    <div
      aria-hidden="true"
      class="pointer-events-none fixed inset-x-0 top-0 z-20"
      style="height: max(env(safe-area-inset-top), 36px); background: var(--hero-from);"
    ></div>
  {/if}
  {#if subPage === null}
    <!-- The Info hub: a greeting, the two quick actions, then labelled groups. -->
    <header
      class="relative overflow-hidden text-white px-5 pb-6 shadow-xl"
      style="background: linear-gradient(180deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; border-radius: 0 0 28px 28px; padding-top: max(env(safe-area-inset-top), 40px);"
    >
      <!-- Decorative, in the Home hero's translucent-white language: soft rolling hills
           along the bottom and a scatter of four-point sparkles at the upper right, behind
           the greeting and the bell. -->
      <svg
        class="ds-hero-waves pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 360 140"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <path
          d="M0 96 C46 74 96 110 152 96 C208 82 250 116 302 98 C328 90 348 100 360 94 L360 140 L0 140 Z"
          fill="#ffffff"
          opacity="0.16"
        />
        <path
          d="M0 118 C54 104 106 130 166 116 C226 104 278 128 336 114 C346 112 354 114 360 116 L360 140 L0 140 Z"
          fill="#ffffff"
          opacity="0.24"
        />
        <path transform="translate(304 24)" d="M0 -9 Q1.2 -1.2 9 0 Q1.2 1.2 0 9 Q-1.2 1.2 -9 0 Q-1.2 -1.2 0 -9 Z" fill="#ffffff" opacity="0.25" />
        <path transform="translate(332 30)" d="M0 -4.5 Q0.6 -0.6 4.5 0 Q0.6 0.6 0 4.5 Q-0.6 0.6 -4.5 0 Q-0.6 -0.6 0 -4.5 Z" fill="#ffffff" opacity="0.2" />
        <path transform="translate(270 34)" d="M0 -5.5 Q0.8 -0.8 5.5 0 Q0.8 0.8 0 5.5 Q-0.8 0.8 -5.5 0 Q-0.8 -0.8 0 -5.5 Z" fill="#ffffff" opacity="0.27" />
        <path transform="translate(290 66)" d="M0 -4 Q0.6 -0.6 4 0 Q0.6 0.6 0 4 Q-0.6 0.6 -4 0 Q-0.6 -0.6 0 -4 Z" fill="#ffffff" opacity="0.22" />
        <path transform="translate(316 100)" d="M0 -7 Q1 -1 7 0 Q1 1 0 7 Q-1 1 -7 0 Q-1 -1 0 -7 Z" fill="#ffffff" opacity="0.3" />
        <path transform="translate(286 108)" d="M0 -4 Q0.6 -0.6 4 0 Q0.6 0.6 0 4 Q-0.6 0.6 -4 0 Q-0.6 -0.6 0 -4 Z" fill="#ffffff" opacity="0.2" />
      </svg>
      <div class="relative flex items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere]">
            {greeting ? withName("infoHelloNamed", greeting) : t(lang, "infoHello")}
          </h1>
          <!-- Thai script has no true italic, so only Latin quotes slant. -->
          <p class="mt-1 text-xs text-white/85" class:italic={!/[\u0E00-\u0E7F]/.test(quote.text)}>{quote.text}</p>
          <p class="text-[11px] text-white/70">— {quote.author}</p>
        </div>
        <!-- What's new (#104): the bell keeps every release's news one tap away -->
        <button
          type="button"
          id="settings-whats-new"
          onclick={() => (subPage = "whatsnew")}
          aria-label={whatsNewUnseen ? `${t(lang, "whatsNew")} (${t(lang, "whatsNewNewDot")})` : t(lang, "whatsNew")}
          class="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-white/20 text-white active:bg-white/30"
        >
          <Icon name="bell" class="size-5" />
          {#if whatsNewUnseen}
            <span class="absolute right-2 top-2 size-2.5 rounded-full bg-white ring-2 ring-[var(--brand)]"></span>
          {/if}
        </button>
      </div>
    </header>

    <div class="px-4 mt-4 space-y-4">
      <!-- Quick Slip Actions -->
      <div class="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onclick={onScanNow}
          disabled={isScanning}
          class="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-xs font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
        >
          <Icon name="scan-line" class="size-4" />
          <span>{isScanning ? t(lang, "loading") : t(lang, "scanESlips")}</span>
        </button>
        <button
          type="button"
          onclick={onPickPhoto}
          class="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl text-xs font-bold shadow-sm active:opacity-85"
          style="background-color: var(--btn-contrast-bg); color: var(--btn-contrast-text);"
        >
          <Icon name="image-plus" class="size-4" />
          <span>{lang === "th" ? "นำเข้าจากรูปสลิป" : "Import Slip Photo"}</span>
        </button>
      </div>

      <!-- How to use: the welcome tour and every guide, on one page. Sits under the What's new bell. -->
      <section data-howto>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
          <button
            type="button"
            data-howto-open
            onclick={() => (subPage = "howto")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="book-open" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "howToUse")}</div>
                <div class="text-xs text-[var(--text-muted)] truncate">{howToHint(lang)}</div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>
      </section>

      <!-- You: the name the greeting uses, the look, and the calendar -->
      <section class="space-y-1.5">
        <h2 class="px-2 text-[11px] font-bold tracking-wide text-[var(--text-muted)] {lang === 'en' ? 'uppercase' : ''}">
          {t(lang, "groupYou")}
        </h2>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          <!-- Account: the name the greeting uses, and the optional Trajectonomics sign-in. -->
          <button
            type="button"
            onclick={() => (subPage = "account")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 overflow-hidden">
                {#if platform.status === "signed-in" && platform.picture && !accountPhotoFailed}
                  <img
                    src={platform.picture}
                    alt=""
                    class="size-9 object-cover"
                    onerror={() => (accountPhotoFailed = true)}
                  />
                {:else}
                  <Icon name="user" class="size-4" />
                {/if}
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "account")}</div>
                <div class="text-xs text-[var(--text-muted)] truncate">{accountSubtitle}</div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <!-- Sync: under Account, and only where the Android bridge has Sync's keys (docs/sync-screens.md, section 1). -->
          {#if syncAvailable}
            <button
              type="button"
              onclick={() => (subPage = "sync")}
              class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                  <Icon name="repeat" class="size-4" />
                </span>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "syncTitle")}</div>
                  <div class="text-xs text-[var(--text-muted)] truncate">
                    {t(lang, syncRowKey(syncState.status, syncState.busy, syncState.recoveryKey !== null))}
                  </div>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                {#if syncAttention}
                  <span class="size-2.5 rounded-full bg-[var(--brand)]" aria-hidden="true"></span>
                {/if}
                <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
              </div>
            </button>
          {/if}

          <!-- Appearance & Theme -->
          <button
            type="button"
            onclick={() => (subPage = "appearance")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="palette" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "ธีมสีและหน้าตา" : "Appearance & Theme"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {theme === "pink-white"
                    ? lang === "th" ? "ชมพู & ขาว" : "Pink & White"
                    : lang === "th" ? "ดำ & ส้ม (โหมดมืด)" : "Black & Orange (Dark)"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <!-- Calendar & Payday Cycle -->
          <button
            type="button"
            onclick={() => (subPage = "calendar")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="calendar" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {t(lang, "calendarSettings")}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th"
                    ? `รอบเดือนเริ่มวันที่ ${settings.monthStartDay}`
                    : `Month cycle starts day ${settings.monthStartDay}`}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>
      </section>

      <!-- Records: how slips are read and organised, and how they leave the phone -->
      <section class="space-y-1.5">
        <h2 class="px-2 text-[11px] font-bold tracking-wide text-[var(--text-muted)] {lang === 'en' ? 'uppercase' : ''}">
          {t(lang, "groupRecords")}
        </h2>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          <!-- Bank Slips & Auto-Scan -->
          <button
            type="button"
            onclick={() => (subPage = "slips")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="building" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "สแกนสลิปและธนาคาร" : "Bank Slips & Auto-Scan"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th"
                    ? `${enabledBankCount}/${bankAccounts.length} ธนาคาร · อัลบั้มแชร์ · ชื่อเจ้าของ`
                    : `${enabledBankCount}/${bankAccounts.length} banks · Shared album · Owner names`}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <!-- Auto-Categorize Rules -->
          <button
            type="button"
            onclick={onOpenRules}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="wand-sparkles" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "กฎจัดหมวดหมู่อัตโนมัติ" : "Auto-Categorize Rules"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th"
                    ? "ฟรี 247 ร้านค้าไทย + กฎที่คุณกำหนดเอง"
                    : "Free 247 built-in rules + learned & custom"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <!-- Categories & Tags -->
          <button
            type="button"
            onclick={() => (subPage = "categories")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="sparkles" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "หมวดหมู่และป้ายกำกับ" : "Categories & Tags"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th"
                    ? `${categories.length} หมวดหมู่ · ${tags.length} ป้ายกำกับ`
                    : `${categories.length} categories · ${tags.length} tags`}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <!-- Backup & export -->
          <button
            type="button"
            onclick={() => (subPage = "data")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <Icon name="database" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {t(lang, "backupAndExport")}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th" ? "ส่งออก CSV / JSON" : "Export CSV / JSON"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>
      </section>

      <!-- Privacy & reminders: the opt-in switches, which only show where they work -->
      <section class="space-y-1.5">
        <h2 class="px-2 text-[11px] font-bold tracking-wide text-[var(--text-muted)] {lang === 'en' ? 'uppercase' : ''}">
          {t(lang, "groupPrivacy")}
        </h2>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          {#if appLockAvailable}
            <!-- App lock (opt-in, #79) -->
            <label
              id="settings-row-app-lock"
              class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                  <Icon name="lock" class="size-4" />
                </span>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "appLock")}</div>
                  <div class="text-xs text-[var(--text-muted)]">{t(lang, "appLockHint")}</div>
                  {#if appLockError}
                    <div class="mt-1 text-xs font-semibold text-[var(--brand)]" role="status">{appLockError}</div>
                  {/if}
                </div>
              </div>
              <input
                type="checkbox"
                checked={appLockEnabled}
                disabled={appLockBusy}
                onchange={(e) => toggleAppLock(e.currentTarget)}
                class="size-5 shrink-0 accent-[var(--brand)]"
              />
            </label>
          {/if}

          {#if reminderAvailable}
            <!-- Daily reminder (opt-in, #80) -->
            <div id="settings-row-reminder" class="w-full px-4 py-3.5 space-y-3">
              <label class="flex items-center justify-between gap-3 text-left">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                    <Icon name="bell-ring" class="size-4" />
                  </span>
                  <div class="min-w-0">
                    <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "dailyReminder")}</div>
                    <div class="text-xs text-[var(--text-muted)]">{t(lang, "dailyReminderHint")}</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  disabled={reminderBusy}
                  onchange={(e) => saveReminder(e.currentTarget.checked, reminderTime, e.currentTarget)}
                  class="size-5 shrink-0 accent-[var(--brand)]"
                />
              </label>
              {#if reminderEnabled}
                <label class="ml-12 flex items-center justify-between gap-3">
                  <span class="text-xs font-semibold text-[var(--text-secondary)]">{t(lang, "reminderTime")}</span>
                  <input
                    type="time"
                    value={reminderTime}
                    disabled={reminderBusy}
                    onchange={(e) => {
                      const next = e.currentTarget.value;
                      if (/^\d{2}:\d{2}$/.test(next)) void saveReminder(true, next);
                    }}
                    class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] px-3 py-1.5 text-sm font-bold text-[var(--text-primary)]"
                  />
                </label>
              {/if}
              {#if reminderError || (reminderEnabled && notificationsBlocked)}
                <div class="ml-12 text-xs font-semibold text-[var(--brand)]" role="status">
                  {reminderError ?? t(lang, "reminderNoPermission")}
                </div>
              {/if}
            </div>
          {/if}

          <!-- Anonymous usage stats (opt-in) -->
          <label class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left">
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="chart-column" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "shareStats")}</div>
                <div class="text-xs text-[var(--text-muted)]">{t(lang, "shareStatsHint")}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={shareStats}
              onchange={(e) => onChangeShareStats(e.currentTarget.checked)}
              class="size-5 shrink-0 accent-[var(--brand)]"
            />
          </label>

          <!-- Investment prices (ADR 0014): the platform's public price files -->
          <label
            id="settings-row-price-feed"
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="chart-line" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "priceFeed")}</div>
                <div class="text-xs text-[var(--text-muted)]">{t(lang, "priceFeedHint")}</div>
              </div>
            </div>
            <input
              type="checkbox"
              bind:checked={draft.priceFeedEnabled}
              class="size-5 shrink-0 accent-[var(--brand)]"
            />
          </label>
        </div>
      </section>

      <!-- Advanced (ADR 0022): editing a split record's parts -->
      <section class="space-y-1.5">
        <h2 class="px-2 text-[11px] font-bold tracking-wide text-[var(--text-muted)] {lang === 'en' ? 'uppercase' : ''}">
          {t(lang, "advanced")}
        </h2>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
          <label
            id="settings-row-edit-split"
            data-setting="edit-split"
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="sliders-horizontal" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "editSplitTransactions")}</div>
                <div class="text-xs text-[var(--text-muted)]">{t(lang, "editSplitHint")}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.editSplitTransactions}
              onchange={(e) => {
                draft.editSplitTransactions = e.currentTarget.checked;
                saveAllSettings();
              }}
              class="size-5 shrink-0 accent-[var(--brand)]"
            />
          </label>
        </div>
      </section>

      <!-- Help -->
      <section class="space-y-1.5">
        <h2 class="px-2 text-[11px] font-bold tracking-wide text-[var(--text-muted)] {lang === 'en' ? 'uppercase' : ''}">
          {t(lang, "groupHelp")}
        </h2>
        <div class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          <!-- Send feedback (#90): one tap opens the email app -->
          <button
            type="button"
            data-feedback-row
            onclick={sendFeedback}
            class="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75"
          >
            <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Icon name="mail" class="size-4" />
            </span>
            <div class="min-w-0">
              <div class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "sendFeedback")}</div>
              <div class="text-xs text-[var(--text-muted)] truncate">{FEEDBACK_EMAIL}</div>
              {#if feedbackNote}
                <div class="mt-0.5 text-xs font-semibold text-[var(--brand-text)]" role="status">{feedbackNote}</div>
              {/if}
            </div>
          </button>

          <!-- About -->
          <button
            type="button"
            onclick={() => (subPage = "about")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="info" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "เกี่ยวกับ" : "About"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th"
                    ? "ข้อกำหนด · ความเป็นส่วนตัว · GitHub"
                    : "Terms · Privacy · GitHub"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>
      </section>

    </div>
  {:else}
    <!-- Focused Sub-Page Header seamlessly extending behind status bar -->
    <header
      class="flex shrink-0 items-center gap-2 px-3 pb-3 text-white shadow-sm"
      style="background: linear-gradient(135deg, var(--hero-from), var(--hero-to)); outline: 1px solid var(--hero-border); outline-offset: -1px; padding-top: max(env(safe-area-inset-top), 38px);"
    >
      <button
        type="button"
        onclick={closeSubPage}
        class="size-10 flex items-center justify-center rounded-full active:bg-black/15"
        aria-label={t(lang, "back")}
      >
        <Icon name="arrow-left" class="size-6" />
      </button>
      <h2 class="flex-1 text-base font-extrabold tracking-tight">{subPageTitle}</h2>
    </header>

    <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-4 pb-28">
      {#if subPage === "howto"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          <button
            type="button"
            data-howto-guide="welcome"
            onclick={() => onReplayOnboarding?.()}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="sparkles" class="size-4" />
              </span>
              <div class="min-w-0 text-sm font-bold text-[var(--text-primary)]">{t(lang, "guideWelcome")}</div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
          {#each GUIDES as guide (guide.id)}
            <button
              type="button"
              data-howto-guide={guide.id}
              onclick={() => onOpenGuide?.(guide.id)}
              class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                  <Icon name={guide.icon} class="size-4" />
                </span>
                <div class="min-w-0 text-sm font-bold text-[var(--text-primary)]">{t(lang, guide.rowKey)}</div>
              </div>
              <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
            </button>
          {/each}
        </section>
      {:else if subPage === "whatsnew"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
          <WhatsNewItems
            releases={CHANGELOG}
            {lang}
            showVersions
            onAction={onWhatsNewAction}
            {appLockAvailable}
            {reminderAvailable}
          />
        </section>
      {:else if subPage === "account"}
        <AccountView
          {lang}
          {displayName}
          {platform}
          available={platformAvailable}
          onChangeDisplayName={onChangeDisplayName}
          onSignIn={onPlatformSignIn}
          onSignOut={onPlatformSignOut}
          onOpenPage={onPlatformOpen}
          syncOn={syncIsOnHere(syncState.status)}
          onOpenSync={syncAvailable ? () => (subPage = "sync") : undefined}
        />
      {:else if subPage === "sync"}
        <SyncView {lang} controller={sync} runner={syncRunner} />
      {:else if subPage === "appearance"}
        <!-- Theme Picker -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="palette" class="size-4 text-[var(--brand)]" />
            <span>{lang === "th" ? "ธีมสีของแอป" : "App Color Theme"}</span>
          </h3>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onclick={() => onChangeTheme("pink-white")}
              class="flex items-center gap-2.5 rounded-2xl p-3.5 border text-left transition-all {theme === 'pink-white'
                ? 'border-[#D81B6A] bg-[#D81B6A]/10 ring-1 ring-[#D81B6A]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-input)]'}"
            >
              <span class="flex -space-x-1.5 shrink-0">
                <span class="size-5 rounded-full bg-[#D81B6A] ring-2 ring-white"></span>
                <span class="size-5 rounded-full bg-white ring-2 ring-pink-200"></span>
              </span>
              <div class="min-w-0">
                <div class="text-xs font-bold text-[var(--text-primary)] truncate">
                  {lang === "th" ? "ชมพู & ขาว" : "Pink & White"}
                </div>
                <div class="text-[10px] text-[var(--text-muted)]">
                  {lang === "th" ? "โหมดสว่าง" : "Light mode"}
                </div>
              </div>
            </button>

            <button
              type="button"
              onclick={() => onChangeTheme("orange-black")}
              class="flex items-center gap-2.5 rounded-2xl p-3.5 border text-left transition-all {theme === 'orange-black'
                ? 'border-[#FF6B1A] bg-[#FF6B1A]/15 ring-1 ring-[#FF6B1A]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-input)]'}"
            >
              <span class="flex -space-x-1.5 shrink-0">
                <span class="size-5 rounded-full bg-[#FF6B1A] ring-2 ring-[#0a0a0c]"></span>
                <span class="size-5 rounded-full bg-[#0a0a0c] ring-2 ring-zinc-600"></span>
              </span>
              <div class="min-w-0">
                <div class="text-xs font-bold text-[var(--text-primary)] truncate">
                  {lang === "th" ? "ดำ & ส้ม" : "Black & Orange"}
                </div>
                <div class="text-[10px] text-[var(--text-muted)]">
                  {lang === "th" ? "โหมดมืด" : "Dark mode"}
                </div>
              </div>
            </button>
          </div>
        </section>

        <!-- The Mascot picker is hidden for now (owner, 2026-12-01): every install draws the
             robot, and the Moo code, assets and launcher alias stay so it can come back. -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)]">
            {lang === "th" ? "มือที่ใช้" : "Hand"}
          </h3>
          <p class="text-[11px] text-[var(--text-muted)]">
            {lang === "th"
              ? "ปุ่มอยู่ฝั่งมือที่คุณใช้"
              : "Buttons sit on the hand you use."}
          </p>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onclick={() => onChangeHand("left")}
              class="py-2.5 rounded-xl text-xs font-bold border {hand === 'left'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)] border-[var(--brand)]'
                : 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-subtle)]'}"
            >
              {lang === "th" ? "มือซ้าย" : "Left hand"}
            </button>
            <button
              type="button"
              onclick={() => onChangeHand("right")}
              class="py-2.5 rounded-xl text-xs font-bold border {hand === 'right'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)] border-[var(--brand)]'
                : 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-subtle)]'}"
            >
              {lang === "th" ? "มือขวา" : "Right hand"}
            </button>
          </div>
        </section>

        <!-- Language Picker -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="globe" class="size-4 text-[var(--brand)]" />
            <span>{lang === "th" ? "ภาษา" : "Language"}</span>
          </h3>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onclick={async () => {
                draft.language = "th";
                await saveAllSettings();
              }}
              class="py-2.5 rounded-xl text-xs font-bold border {draft.language === 'th'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)] border-[var(--brand)]'
                : 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-subtle)]'}"
            >
              ภาษาไทย
            </button>
            <button
              type="button"
              onclick={async () => {
                draft.language = "en";
                await saveAllSettings();
              }}
              class="py-2.5 rounded-xl text-xs font-bold border {draft.language === 'en'
                ? 'bg-[var(--brand)] text-[var(--brand-contrast)] border-[var(--brand)]'
                : 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-subtle)]'}"
            >
              English
            </button>
          </div>
        </section>

      {:else if subPage === "slips"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-4 shadow-xs">
          <button
            type="button"
            onclick={onReparseSlips}
            class="w-full py-2.5 px-3 rounded-xl bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)] text-xs font-bold"
          >
            {lang === "th" ? "ประมวลผล + แนบสลิปเดิมใหม่ทั้งหมด" : "Re-parse & Attach Existing Slips"}
          </button>

          <button
            type="button"
            onclick={() => {
              if (window.MooJotAndroid?.pickStatementPdf) {
                window.MooJotAndroid.pickStatementPdf();
                return;
              }
              statementInput?.click();
            }}
            class="w-full py-2.5 px-3 rounded-xl border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <Icon name="file-text" class="size-4 text-[var(--brand)]" />
            {t(lang, "importStatement")}
          </button>
          <input
            bind:this={statementInput}
            type="file"
            accept="application/pdf"
            class="hidden"
            onchange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                const raw = String(reader.result ?? "");
                const comma = raw.indexOf(",");
                onPickStatement(comma >= 0 ? raw.slice(comma + 1) : raw);
              };
              reader.readAsDataURL(file);
            }}
          />

          <!-- Shared album opt-in -->
          <label class="flex items-center justify-between gap-3 pt-1">
            <div>
              <div class="text-xs font-bold text-[var(--text-primary)]">{t(lang, "allowSharedAlbum")}</div>
              <div class="text-[11px] text-[var(--text-muted)]">
                {lang === "th"
                  ? "ปิดไว้ = ไม่อ่าน Pictures/DCIM · เปิด = ตรวจขนาด + บังคับต้องมี BOT Slip QR ก่อนอ่านเสมอ"
                  : "OFF = never reads Pictures/DCIM · ON = strict slip aspect + mandatory BOT Slip QR gate"}
              </div>
            </div>
            <input
              type="checkbox"
              bind:checked={draft.allowSharedAlbum}
              onchange={saveAllSettings}
              class="size-5 accent-[var(--brand)]"
            />
          </label>

          <!-- Self-transfer Owner Name Matcher -->
          <div class="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-bold text-[var(--text-primary)] block" for="owner-names">
                {t(lang, "ownerNames")} ({lang === "th" ? "ตรวจจับโอนเข้าบัญชีตัวเอง" : "self-transfer matcher"})
              </label>
              {#if ownerSavedToast}
                <span class="text-[11px] font-bold text-emerald-500">
                  {lang === "th" ? "บันทึกแล้ว ✓" : "Saved ✓"}
                </span>
              {/if}
            </div>
            <div class="flex gap-2">
              <input
                id="owner-names"
                type="text"
                bind:value={ownerNamesCsv}
                onfocus={() => (editingOwners = true)}
                onblur={saveOwnerNames}
                onkeydown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="MR. SOMCHAI, สมชาย"
                class="flex-1 min-w-0 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
              />
              <button
                type="button"
                onclick={saveOwnerNames}
                class="px-3.5 py-2 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] text-xs font-bold shrink-0 active:bg-[var(--brand-deep)]"
              >
                {t(lang, "save")}
              </button>
            </div>
            {#if settings.ownerNames.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each settings.ownerNames as owner}
                  <span class="rounded-full bg-[var(--brand-soft)] border border-[var(--brand-border)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-text)]">
                    {owner}
                  </span>
                {/each}
              </div>
            {/if}
          </div>

          <!-- 20 Thai Banks -->
          <div class="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <button
              type="button"
              onclick={() => (showAllBanks = !showAllBanks)}
              class="text-xs font-bold text-[var(--brand-text)]"
            >
              {showAllBanks
                ? lang === "th" ? "ซ่อนรายชื่อธนาคาร ▲" : "Hide 20 supported banks ▲"
                : lang === "th" ? `เลือกธนาคารที่ต้องการสแกน (${enabledBankCount}/20) ▼` : `Configure all 20 Thai banks (${enabledBankCount}/20) ▼`}
            </button>
            {#if showAllBanks}
              <div class="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {#each bankAccounts as acc}
                  <label class="flex items-center justify-between rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] px-3 py-2">
                    <div class="flex items-center gap-2.5">
                      <span
                        class="size-3 rounded-full shrink-0"
                        style="background-color: {acc.color};"
                      ></span>
                      <span class="text-xs text-[var(--text-primary)]">
                        {lang === "th" ? acc.nameTh : acc.nameEn}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={acc.enabled}
                      onchange={(e) => onToggleAccount(acc.id, e.currentTarget.checked)}
                      class="size-4 accent-[var(--brand)]"
                    />
                  </label>
                {/each}
              </div>
            {/if}
          </div>
        </section>

      {:else if subPage === "categories"}
        <!-- Create Custom Category with Icon + Color Picker -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3.5 shadow-xs">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Icon name="plus" class="size-4 text-[var(--brand)]" />
              <span>{lang === "th" ? "เพิ่มหมวดหมู่ใหม่" : "Add New Category"}</span>
            </h3>
            {#if catSavedToast}
              <span class="text-[11px] font-bold text-emerald-500">
                {lang === "th" ? "เพิ่มแล้ว ✓" : "Added ✓"}
              </span>
            {/if}
          </div>

          <!-- Live Preview -->
          <div class="flex items-center gap-3 rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] px-3.5 py-2.5">
            <CategoryIcon icon={newCatIcon} color={newCatColor} size="md" />
            <div class="min-w-0">
              <div class="text-sm font-bold text-[var(--text-primary)] truncate">
                {lang === "th"
                  ? newCatTh.trim() || newCatEn.trim() || "ชื่อหมวดหมู่ใหม่"
                  : newCatEn.trim() || newCatTh.trim() || "New Category Name"}
              </div>
              <div class="text-[11px] text-[var(--text-muted)]">
                {newCatKind === "income" ? t(lang, "income") : t(lang, "spending")}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <input
              type="text"
              bind:value={newCatEn}
              placeholder={lang === "th" ? "ชื่ออังกฤษ (ไม่บังคับ)" : "Category (EN)"}
              class="rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
            />
            <input
              type="text"
              bind:value={newCatTh}
              placeholder={lang === "th" ? "ชื่อหมวด (ไทย)" : "Thai name (optional)"}
              class="rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
            />
          </div>

          <!-- Color Picker -->
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-[var(--text-muted)]">
              {lang === "th" ? "เลือกสี" : "Pick color"}
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              {#each CAT_COLORS as hex}
                <button
                  type="button"
                  onclick={() => (newCatColor = hex)}
                  aria-label="Color {hex}"
                  class="size-7 rounded-full transition-transform {newCatColor === hex
                    ? 'ring-2 ring-[var(--text-primary)] scale-110'
                    : 'opacity-75'}"
                  style="background-color: {hex};"
                ></button>
              {/each}
            </div>
          </div>

          <!-- Icon Picker Grid -->
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-[var(--text-muted)]">
              {lang === "th" ? "เลือกไอคอน" : "Pick icon"}
            </div>
            <div class="grid grid-cols-6 gap-2">
              {#each CAT_ICONS as ic}
                <button
                  type="button"
                  onclick={() => (newCatIcon = ic)}
                  aria-label="Icon {ic}"
                  class="p-1.5 rounded-xl flex items-center justify-center transition-all {newCatIcon === ic
                    ? 'bg-[var(--brand-soft)] ring-2 ring-[var(--brand)] scale-105'
                    : 'bg-[var(--bg-input)] border border-[var(--border-subtle)]'}"
                >
                  <CategoryIcon icon={ic} color={newCatColor} size="sm" />
                </button>
              {/each}
            </div>
          </div>

          <div class="flex gap-2 pt-1">
            <select
              bind:value={newCatKind}
              class="rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="spending">{t(lang, "spending")}</option>
              <option value="income">{t(lang, "income")}</option>
            </select>
            <button
              type="button"
              onclick={addCategory}
              disabled={!newCatEn.trim() && !newCatTh.trim()}
              class="flex-1 py-2.5 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40 active:bg-[var(--brand-deep)]"
            >
              <Icon name="plus" class="size-4" />
              <span>{t(lang, "add")}</span>
            </button>
          </div>
          {#if catError}
            <p class="text-xs text-rose-500">{catError}</p>
          {/if}
        </section>

        <!-- Existing Categories List with Delete Button -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-2.5 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)]">
            {t(lang, "categories")} ({categories.length})
          </h3>
          {#if deleteCatError}
            <p class="text-xs text-rose-500" role="alert" data-category-delete-error>{deleteCatError}</p>
          {/if}
          <div class="space-y-2">
            {#each sortedCategories as c (c.id)}
              <div class="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] px-3 py-1.5">
                <div class="flex items-center gap-2.5 min-w-0">
                  <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-[var(--text-primary)] truncate">
                      {lang === "th" ? c.nameTh : c.nameEn}
                    </div>
                    <div class="text-[10px] text-[var(--text-muted)]">
                      {c.kind === "income" ? t(lang, "income") : t(lang, "spending")}
                      {!c.isSystem ? (lang === "th" ? " · กำหนดเอง" : " · Custom") : ""}
                    </div>
                  </div>
                </div>
                <!-- Salary holds every payslip (ADR 0022), so it has no delete. -->
                {#if c.id === "cat_salary"}
                  <span class="size-11 shrink-0" aria-hidden="true"></span>
                {:else}
                  <button
                    type="button"
                    onclick={() => removeCategory(c.id)}
                    disabled={deletingCatId === c.id}
                    aria-label="Delete {c.nameEn}"
                    class="size-11 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 active:bg-rose-500/15 disabled:opacity-40 shrink-0"
                  >
                    <Icon name="trash" class="size-5" />
                  </button>
                {/if}
              </div>
            {/each}
          </div>
        </section>

        <!-- #Tags Section -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)]"># {t(lang, "tags")} ({tags.length})</h3>
          <div class="flex gap-2">
            <input
              type="text"
              bind:value={newTagName}
              placeholder="#bigspending"
              class="flex-1 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
            />
            <button
              type="button"
              onclick={addTag}
              class="px-4 py-2 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] text-xs font-bold active:bg-[var(--brand-deep)]"
            >
              {t(lang, "add")}
            </button>
          </div>
          {#if tags.length > 0}
            <div class="flex flex-wrap gap-2">
              {#each tags as tg}
                <button
                  type="button"
                  onclick={() => onToggleTag(tg.id, !tg.disabled)}
                  class="px-3 py-1 rounded-full text-xs font-semibold {tg.disabled
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] line-through'
                    : 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'}"
                >
                  #{tg.name}
                </button>
              {/each}
            </div>
          {/if}
        </section>

      {:else if subPage === "calendar"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-[var(--text-secondary)]">
              {t(lang, "monthStartDay")} (1–28)
            </span>
            <input
              type="number"
              min="1"
              max="28"
              bind:value={draft.monthStartDay}
              class="w-20 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-1.5 text-center text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            />
          </div>
          <button
            type="button"
            onclick={saveAllSettings}
            class="w-full py-2.5 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] font-bold text-xs flex items-center justify-center gap-1.5 active:bg-[var(--brand-deep)]"
          >
            <Icon name="check" class="size-4" />
            <span>{savedToast ? (lang === "th" ? "บันทึกแล้ว ✓" : "Saved ✓") : t(lang, "save")}</span>
          </button>
        </section>

      {:else if subPage === "data"}
        <!-- Free Export CSV & JSON -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="download" class="size-4 text-[var(--brand)]" />
            <span>{t(lang, "export")} & {t(lang, "backup")}</span>
          </h3>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onclick={onExportCsv}
              class="py-2.5 rounded-xl bg-[var(--brand)] text-[var(--brand-contrast)] text-xs font-bold active:bg-[var(--brand-deep)]"
            >
              {t(lang, "exportCsv")}
            </button>
            <button
              type="button"
              onclick={onExportJson}
              class="py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-bold"
            >
              {t(lang, "exportJson")}
            </button>
          </div>
          {#if INTAKE_LIVE}
            <p class="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
              {t(lang, "intakeBackupHint")}
            </p>
          {/if}
        </section>

        {#if INTAKE_LIVE}
          <section
            class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-2 shadow-xs"
            data-intake-shared
          >
            <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Icon name="receipt" class="size-4 text-[var(--brand)]" />
              <span>{t(lang, "intakeSharedTitle")}</span>
            </h3>
            <p class="text-[11px] leading-snug text-[var(--text-muted)]">
              {t(lang, "intakeSharedBody")}
            </p>

            {#if intakeOffline}
              <p class="text-[11px] font-semibold text-[var(--text-secondary)]" role="status">
                {t(lang, "intakeOffline")}
              </p>
            {/if}

            {#if donationCount > 0 && onShareSlips}
              <button
                type="button"
                data-intake-review-slips
                onclick={() => onShareSlips?.()}
                class="w-full rounded-full bg-[var(--brand)] py-2.5 text-xs font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)]"
              >
                {t(lang, "intakeReviewSlips").replace("{n}", String(donationCount))}
              </button>
            {/if}

            {#if intakeLoading && !intakeChecked}
              <p class="py-2 text-xs text-[var(--text-muted)]">{t(lang, "loading")}</p>
            {:else if intakeReceipts.length > 0}
              <ul class="divide-y divide-[var(--border-subtle)]">
                {#each intakeReceipts as receipt (receipt.id)}
                  <li class="space-y-1 py-2.5" data-intake-receipt={receipt.id}>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold text-[var(--text-primary)]">
                        {receipt.kind === "feedback"
                          ? t(lang, "intakeKindFeedback")
                          : t(lang, "intakeKindDonation")}
                      </span>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-bold {receiptState(receipt) ===
                        'held'
                          ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                          : 'bg-[var(--bg-card-sub)] text-[var(--text-muted)]'}"
                      >
                        {receiptStateLabel(receiptState(receipt))}
                      </span>
                    </div>
                    <p class="text-[11px] text-[var(--text-muted)]">
                      {t(lang, "intakeSentOn").replace("{date}", formatShortDate(receipt.sentOn, lang))}
                      ·
                      {t(lang, "intakeKeptUntil").replace(
                        "{date}",
                        formatShortDate(receipt.expiresOn, lang),
                      )}
                      {#if receipt.withImage}· {t(lang, "intakeWithPicture")}{/if}
                    </p>
                    {#if intakeConfirmId === receipt.id}
                      <div class="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          data-intake-confirm
                          onclick={() => deleteReceipt(receipt.id)}
                          disabled={intakeDeletingId === receipt.id}
                          class="rounded-full bg-rose-500 px-3.5 py-1.5 text-xs font-extrabold text-white active:opacity-80 disabled:opacity-60"
                        >
                          {intakeDeletingId === receipt.id
                            ? t(lang, "intakeDeleting")
                            : t(lang, "intakeDelete")}
                        </button>
                        <button
                          type="button"
                          onclick={() => (intakeConfirmId = null)}
                          disabled={intakeDeletingId === receipt.id}
                          class="text-xs font-bold text-[var(--text-muted)] active:opacity-75 disabled:opacity-60"
                        >
                          {t(lang, "cancel")}
                        </button>
                      </div>
                    {:else}
                      <button
                        type="button"
                        data-intake-delete
                        onclick={() => (intakeConfirmId = receipt.id)}
                        class="text-xs font-bold text-[var(--text-muted)] active:opacity-75"
                      >
                        {t(lang, "intakeDelete")}
                      </button>
                    {/if}
                  </li>
                {/each}
              </ul>
            {/if}

            {#if intakeNote !== null}
              <p class="text-xs font-semibold text-rose-500" role="alert">{intakeNote}</p>
            {/if}
          </section>
        {/if}

      {:else if subPage === "about"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
          <button
            type="button"
            onclick={() => (subPage = "terms")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="scale" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "ข้อกำหนดการใช้" : "Terms and conditions"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th" ? "ฉบับภาษาอังกฤษมีผลบังคับ" : "English text controls"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
          <button
            type="button"
            onclick={() => (subPage = "privacy")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="shield-check" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "นโยบายความเป็นส่วนตัว" : "Privacy policy"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th" ? "บัญชีอยู่ในเครื่องคุณ" : "The ledger stays on your phone"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
          <button
            type="button"
            onclick={() => (subPage = "licenses")}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="file-text" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">
                  {lang === "th" ? "สัญญาอนุญาตโอเพนซอร์ส" : "Open-source licenses"}
                </div>
                <div class="text-xs text-[var(--text-muted)] truncate">
                  {lang === "th" ? "ส่วนประกอบจากโครงการอื่นที่แอปใช้" : "Third-party components in this app"}
                </div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
          <button
            type="button"
            onclick={openGitHub}
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Icon name="git-fork" class="size-4" />
              </span>
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--text-primary)]">GitHub</div>
                <div class="text-xs text-[var(--text-muted)] truncate">trajectonomics/trajectonomics</div>
              </div>
            </div>
            <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </section>
        <p class="px-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
          {lang === "th"
            ? `OpenJot${appVersion ? ` ${appVersion}` : ""} เผยแพร่โดย Trajectonomics ภายใต้สัญญาอนุญาต AGPL-3.0-only ข้อความกฎหมายฉบับภาษาอังกฤษเป็นฉบับที่มีผล`
            : `OpenJot${appVersion ? ` ${appVersion}` : ""} is published by Trajectonomics under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). The English legal text is the official version.`}
        </p>

        <!-- Local OCR Status -->
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-2.5 shadow-xs">
          <h3 class="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="shield-check" class="size-4 text-emerald-500" />
            <span>{lang === "th" ? "OCR ในเครื่อง" : "On-device OCR"}</span>
          </h3>
          <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
            {lang === "th"
              ? "อ่านสลิปภาษาไทยด้วย AksonOCR-Lite (ONNX 4.3 MB, Apache-2.0) และภาษาอังกฤษด้วย ML Kit Latin บนเครื่อง ขั้นตอนนี้ไม่อัปโหลดรูป ถ้าในฐานข้อมูลมีคีย์ AksonOCR อยู่แล้ว สลิปที่ยังต้องอ่านภาษาไทยอาจถูกส่งไปที่ AksonOCR"
              : "Reads Thai with AksonOCR-Lite (4.3 MB ONNX, Apache-2.0) and English with ML Kit Latin on the phone. Those steps do not upload the photo. If an AksonOCR API key is already stored in the local database, a slip that still needs Thai text can be sent to AksonOCR."}
          </p>
          <div class="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span class="rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 px-2.5 py-0.5">Thai: AksonOCR-Lite ONNX</span>
            <span class="rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] px-2.5 py-0.5">EN: ML Kit Latin</span>
            <span class="rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] px-2.5 py-0.5">QR: ZXing BOT TLV</span>
          </div>
        </section>

      {:else if subPage === "terms"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
          <LegalText markdown={lang === "th" ? termsMarkdownTh : termsMarkdown} />
        </section>

      {:else if subPage === "privacy"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
          <LegalText markdown={lang === "th" ? privacyMarkdownTh : privacyMarkdown} />
        </section>

      {:else if subPage === "licenses"}
        <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
          {#if noticesState === "ready"}
            {#each noticeChunks as chunk, i (i)}
              <pre
                class="m-0 whitespace-pre-wrap break-words font-mono text-[11px] leading-snug text-[var(--text-secondary)]"
                style="content-visibility: auto; contain-intrinsic-size: auto 4800px;">{chunk}</pre>
            {/each}
          {:else if noticesState === "error"}
            <div class="space-y-3 text-center">
              <p class="text-sm text-[var(--text-secondary)]">
                {lang === "th"
                  ? "เปิดรายการสัญญาอนุญาตไม่ได้ ลองอีกครั้ง"
                  : "Could not load the license list. Please try again."}
              </p>
              <button
                type="button"
                onclick={loadNotices}
                class="rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-contrast)] active:opacity-80"
              >
                {lang === "th" ? "ลองอีกครั้ง" : "Try again"}
              </button>
            </div>
          {:else}
            <p class="text-sm text-[var(--text-muted)]">
              {lang === "th" ? "กำลังโหลด…" : "Loading…"}
            </p>
          {/if}
        </section>
      {/if}
    </div>
  {/if}
  {#if subPage === null}
    <!-- The robot peeks over the navigation's top edge once the hub is scrolled to its end,
         where the padding below the last row keeps it clear of the content. It sits below
         the nav (z-20 against the nav's z-30), so the nav hides its lower body. -->
    {#if atBottom}
      <PeekRobot variant="info" placement="nav" />
    {/if}
  {/if}
</div>

{#if feedbackSheetOpen}
  <FeedbackSheet lang={lang} onClose={() => (feedbackSheetOpen = false)} />
{/if}
