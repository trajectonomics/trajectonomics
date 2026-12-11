// The one budget switch Home and Summary share (#1490): "Budget view" leaves out
// records outside the budget, "All spending" counts them. Before this, Home had
// "Hide records not in budget" and Summary the opposite-signed "Include
// non-budget items", each saved under its own key, so the two screens could
// disagree without either saying so.
//
// Pure except the storage helpers, which take a `Storage` in the tests so
// tests/unit/budget-view.test.mjs drives the migration in plain Node.

/** The one budget switch state Home and Summary share: budget-only, or all spending. */
export type BudgetView = "budget" | "all";

// A new identifier, so it uses `openjot` rather than the `moojot` localStorage
// keys that predate the rename (rule 6 in AGENTS.md).
export const BUDGET_VIEW_KEY = "openjot_budget_view";
/** Home's old "Hide records not in budget" switch; read only to migrate it. */
export const LEGACY_HOME_HIDE_NONBUDGET_KEY = "openjot_home_hide_nonbudget";
/** Summary's old "Include non-budget items" tick; read only to migrate it. */
export const LEGACY_SUMMARY_NON_BUDGET_KEY = "openjot_summary_non_budget";

/**
 * The view a phone that never touched either old switch starts in: All
 * spending, which is what Home showed (its hide switch defaulted off) before
 * the two switches became one.
 */
export const DEFAULT_BUDGET_VIEW: BudgetView = "all";

/** Whether a stored string is a saved BudgetView. */
export function isBudgetView(value: string | null | undefined): value is BudgetView {
  return value === "budget" || value === "all";
}

/**
 * The storage to read or write. `undefined` means the browser's own
 * localStorage; an explicit `null` means "nowhere", which the tests use and
 * an SSR render gets anyway.
 */
function store(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * What the two old switches say, in the new words. A stored "1" on Home's
 * hide switch or a stored "0" on Summary's include tick each say budget-only,
 * so either one wins: a person who turned either screen to budget-only had
 * asked for the budget view somewhere. An absent key says nothing (neither
 * old screen wrote its key until it was flipped), so with no budget-only
 * statement the answer is the default, All spending.
 */
export function budgetViewFromLegacy(
  homeHideRaw: string | null,
  summaryIncludeRaw: string | null,
): BudgetView {
  if (homeHideRaw === "1" || summaryIncludeRaw === "0") return "budget";
  return DEFAULT_BUDGET_VIEW;
}

/**
 * The saved view. The new key, when it holds a view, is the whole answer and
 * the old keys are not read again. When it is absent (or holds neither view),
 * the view is derived from the old keys once and written under the new key;
 * the old keys themselves are left as they are.
 */
export function loadBudgetView(storage?: Storage | null): BudgetView {
  try {
    const saved = store(storage);
    if (saved === null) return DEFAULT_BUDGET_VIEW;
    const raw = saved.getItem(BUDGET_VIEW_KEY);
    if (isBudgetView(raw)) return raw;
    const view = budgetViewFromLegacy(
      saved.getItem(LEGACY_HOME_HIDE_NONBUDGET_KEY),
      saved.getItem(LEGACY_SUMMARY_NON_BUDGET_KEY),
    );
    try {
      saved.setItem(BUDGET_VIEW_KEY, view);
    } catch {
      // A restricted store keeps this session's view only.
    }
    return view;
  } catch {
    return DEFAULT_BUDGET_VIEW;
  }
}

/** Saves the shared budget view under the new key. */
export function saveBudgetView(view: BudgetView, storage?: Storage | null): void {
  try {
    store(storage)?.setItem(BUDGET_VIEW_KEY, view);
  } catch {
    // A restricted store keeps this session's view only.
  }
}

/** The other view: the switch both screens offer is this flip. */
export function toggledBudgetView(view: BudgetView): BudgetView {
  return view === "budget" ? "all" : "budget";
}

/** Whether Summary's totals and lists count records outside the budget. */
export function includesNonBudget(view: BudgetView): boolean {
  return view === "all";
}

/** Whether Home hides records outside the budget. */
export function hidesNonBudget(view: BudgetView): boolean {
  return view === "budget";
}
