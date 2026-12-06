// One guide per screen the person can get lost in. A later guide is one new entry.
// The sheet reads the strings from i18n; this module only decides what exists and when it opens.

import type { IconName } from "@trajectonomics/brand/current/icons.mjs";
import { t, type I18nKey } from "./i18n.ts";

export const GUIDE_STORAGE_KEY = "openjot_guides";
export const REMINDER_PROMPTED_KEY = "openjot_reminder_prompted";

export type GuideId =
  | "wallet"
  | "invest"
  | "debts"
  | "summary"
  | "budget"
  | "not-in-budget"
  | "slips"
  | "widget"
  | "reminder";

export interface GuidePoint {
  icon: IconName;
  textKey: I18nKey;
}

export interface Guide {
  id: GuideId;
  /** The How-to row and the sheet's picture, except the widget, which uses its own art. */
  icon: IconName;
  picture: "icon" | "widget";
  /** The short name on the How-to row. */
  rowKey: I18nKey;
  titleKey: I18nKey;
  points: readonly GuidePoint[];
}

export const GUIDES: readonly Guide[] = [
  {
    id: "wallet",
    icon: "wallet",
    picture: "icon",
    rowKey: "wallet",
    titleKey: "guideWalletTitle",
    points: [
      { icon: "landmark", textKey: "guideWalletCash" },
      { icon: "wallet", textKey: "guideWalletTap" },
      { icon: "pen-line", textKey: "guideWalletBalance" },
    ],
  },
  {
    id: "invest",
    icon: "trending-up",
    picture: "icon",
    rowKey: "guideInvestRow",
    titleKey: "guideInvestTitle",
    points: [
      { icon: "plus", textKey: "guideInvestAdd" },
      { icon: "search", textKey: "guideInvestPick" },
      { icon: "pen-line", textKey: "guideInvestValue" },
    ],
  },
  {
    id: "debts",
    icon: "hand-coins",
    picture: "icon",
    rowKey: "debts",
    titleKey: "guideDebtsTitle",
    points: [
      { icon: "users", textKey: "guideDebtsWho" },
      { icon: "pen-line", textKey: "guideDebtsMark" },
      { icon: "check", textKey: "guideDebtsPayback" },
    ],
  },
  {
    id: "summary",
    icon: "chart-pie",
    picture: "icon",
    rowKey: "summary",
    titleKey: "guideSummaryTitle",
    points: [
      { icon: "chart-pie", textKey: "guideSummaryWhere" },
      { icon: "chart-column", textKey: "guideSummaryTiles" },
      { icon: "calendar", textKey: "guideSummaryCompare" },
    ],
  },
  {
    id: "budget",
    icon: "target",
    picture: "icon",
    rowKey: "budget",
    titleKey: "guideBudgetTitle",
    points: [
      { icon: "target", textKey: "guideBudgetCap" },
      { icon: "gauge", textKey: "guideBudgetLeft" },
      { icon: "tag", textKey: "guideBudgetScope" },
    ],
  },
  {
    id: "not-in-budget",
    icon: "eye-off",
    picture: "icon",
    rowKey: "notInBudget",
    titleKey: "guideNotInBudgetTitle",
    points: [
      { icon: "eye-off", textKey: "guideNotInBudgetSkip" },
      { icon: "hand-coins", textKey: "guideNotInBudgetOwed" },
      { icon: "eye", textKey: "guideNotInBudgetHide" },
    ],
  },
  {
    id: "slips",
    icon: "scan-line",
    picture: "icon",
    rowKey: "guideSlipsRow",
    titleKey: "guideSlipsTitle",
    points: [
      { icon: "scan-line", textKey: "guideSlipsPull" },
      { icon: "wand-sparkles", textKey: "guideSlipsGuess" },
      { icon: "shield-check", textKey: "guideSlipsPrivate" },
    ],
  },
  {
    id: "widget",
    icon: "smartphone",
    picture: "widget",
    rowKey: "guideWidgetRow",
    titleKey: "guideWidgetTitle",
    points: [
      { icon: "smartphone", textKey: "guideWidgetStreak" },
      { icon: "house", textKey: "guideWidgetTap" },
    ],
  },
  {
    id: "reminder",
    icon: "bell-ring",
    picture: "icon",
    rowKey: "dailyReminder",
    titleKey: "dailyReminder",
    points: [
      { icon: "bell-ring", textKey: "guideReminderNudge" },
      { icon: "check", textKey: "guideReminderQuiet" },
      { icon: "clock", textKey: "guideReminderChange" },
    ],
  },
];

const GUIDE_IDS: readonly GuideId[] = GUIDES.map((guide) => guide.id);

export function guideById(id: GuideId): Guide {
  const found = GUIDES.find((guide) => guide.id === id);
  if (!found) throw new Error(`unknown guide ${id}`);
  return found;
}

/** Info's How to use row: the welcome tour plus one row per guide in GUIDES. */
export function howToHint(lang: "en" | "th"): string {
  return t(lang, "howToUseHint").replace("{n}", String(GUIDES.length));
}

/** The guide for a screen the page just opened, or null for Home and Info. */
export function guideForScreen(
  tab: string,
  summaryView: "overview" | "budgets",
): GuideId | null {
  if (tab === "wallet") return "wallet";
  if (tab === "debts") return "debts";
  if (tab === "summary") return summaryView === "budgets" ? "budget" : "summary";
  return null;
}

export interface FeatureGuideInput {
  tab: string;
  /** Home imported at least one slip in this app session. */
  slipsImported: boolean;
  /** A scan is still running, so the slips guide waits for it to finish. */
  scanning: boolean;
  /** Home has a record outside the budget, so its eye button is showing. */
  homeHasNonBudget: boolean;
  /** The screen's own guide (guideForScreen) opens on this visit. */
  screenGuideWillOpen: boolean;
}

/**
 * The guides for what a screen just showed, in the order the page tries them. Home offers
 * the slips just imported, then money outside the budget; Wallet offers investments when its
 * own guide will not open. The page opens the first one mayOpenGuide allows, so a dismissed
 * guide falls through to the next. Home's widget guide comes after these.
 */
export function featureGuidesFor(input: FeatureGuideInput): GuideId[] {
  if (input.tab === "home") {
    const ids: GuideId[] = [];
    if (input.slipsImported && !input.scanning) ids.push("slips");
    if (input.homeHasNonBudget) ids.push("not-in-budget");
    return ids;
  }
  if (input.tab === "wallet" && !input.screenGuideWillOpen) return ["invest"];
  return [];
}

/** The first feature guide the screen offers, or null. */
export function featureGuideFor(input: FeatureGuideInput): GuideId | null {
  return featureGuidesFor(input)[0] ?? null;
}

export interface GuideStore {
  dismissed: Partial<Record<GuideId, true>>;
}

export function emptyGuideStore(): GuideStore {
  return { dismissed: {} };
}

type GuideStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** Reads `openjot_guides`. A missing, broken or blocked store is "nothing dismissed". */
export function readGuideStore(storage: GuideStorage | null | undefined): GuideStore {
  try {
    const raw = storage?.getItem(GUIDE_STORAGE_KEY);
    if (!raw) return emptyGuideStore();
    const parsed = JSON.parse(raw) as { dismissed?: unknown };
    const source = parsed?.dismissed;
    if (!source || typeof source !== "object") return emptyGuideStore();
    const dismissed: GuideStore["dismissed"] = {};
    for (const id of GUIDE_IDS) {
      if ((source as Record<string, unknown>)[id] === true) dismissed[id] = true;
    }
    return { dismissed };
  } catch {
    return emptyGuideStore();
  }
}

export function writeGuideStore(storage: GuideStorage | null | undefined, store: GuideStore): void {
  try {
    storage?.setItem(GUIDE_STORAGE_KEY, JSON.stringify({ dismissed: store.dismissed }));
  } catch {
    // Storage can be blocked. The sheet still closes; the next launch may show the guide again.
  }
}

export function dismissGuide(store: GuideStore, id: GuideId): GuideStore {
  return { dismissed: { ...store.dismissed, [id]: true } };
}

/**
 * An automatic guide opens once per app session, until "Don't show this again" is ticked.
 * A replay from How to ignores both. Nothing opens over the tour, the launch shot or another sheet.
 */
export function mayOpenGuide(input: {
  replay: boolean;
  dismissed: boolean;
  shownThisSession: boolean;
  blocked: boolean;
}): boolean {
  if (input.blocked) return false;
  if (input.replay) return true;
  return !input.dismissed && !input.shownThisSession;
}

/** The widget guide, on a launch with a streak of at least 2 and no widget on the home screen. */
export function shouldShowWidgetGuide(input: {
  streakDays: number;
  widgetCount: number;
  dismissed: boolean;
  shownThisSession: boolean;
  blocked: boolean;
}): boolean {
  if (input.streakDays < 2 || input.widgetCount !== 0) return false;
  return mayOpenGuide({ ...input, replay: false });
}

export interface JotDetails {
  kind: string;
  categoryId: string | null;
  payeeRaw: string | null;
  note: string | null;
}

function blank(value: string | null | undefined): string {
  return value ?? "";
}

/** True when a save changed the jot's type, category or the words on it. */
export function jotDetailsChanged(before: JotDetails, after: JotDetails): boolean {
  return (
    before.kind !== after.kind ||
    blank(before.categoryId) !== blank(after.categoryId) ||
    blank(before.payeeRaw) !== blank(after.payeeRaw) ||
    blank(before.note) !== blank(after.note)
  );
}

/**
 * The daily-reminder prompt: after the welcome tour, the first qualifying save, while the
 * reminder is off and the prompt has never been answered.
 */
export function shouldPromptDailyReminder(input: {
  onboardingDone: boolean;
  reminderEnabled: boolean;
  alreadyPrompted: boolean;
  isNew: boolean;
  detailsChanged: boolean;
}): boolean {
  if (!input.onboardingDone || input.reminderEnabled || input.alreadyPrompted) return false;
  return input.isNew || input.detailsChanged;
}

/** Storage we cannot read counts as already prompted, so a blocked store does not ask on every save. */
export function reminderWasPrompted(storage: Pick<GuideStorage, "getItem"> | null | undefined): boolean {
  try {
    return storage?.getItem(REMINDER_PROMPTED_KEY) === "1";
  } catch {
    return true;
  }
}

export function markReminderPrompted(storage: Pick<GuideStorage, "setItem"> | null | undefined): void {
  try {
    storage?.setItem(REMINDER_PROMPTED_KEY, "1");
  } catch {
    // The prompt may return next launch. That is better than throwing on the save.
  }
}
