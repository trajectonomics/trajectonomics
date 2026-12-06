import type { I18nKey } from "./i18n";
import { t } from "./i18n";

/** The backend errors a debt or person write can send, and the line the app shows. */
const MESSAGES: Record<string, I18nKey> = {
  person_has_open_debts: "settleFirst",
  debts_exceed_amount: "debtsExceedAmount",
  debt_has_paybacks: "debtHasPaybacks",
  debts_need_spending: "debtsNeedSpending",
  invalid_name: "invalidName",
  nothing_owed: "nothingOwed",
  unknown_person: "personGone",
  unknown_debt: "debtGone",
  invalid_debt: "amountNeeded",
  invalid_amount: "amountNeeded",
  invalid_payback: "paybackFailed",
  payback_needs_income: "paybackNeedsIncome",
  debt_kind_mismatch: "debtKindMismatch",
  payback_with_debts: "paybackWithDebts",
  // A Person's phone, note and photo arrive in the next change; the engine already
  // refuses a bad one, so the app can already say what went wrong.
  invalid_phone: "invalidPhone",
  invalid_note: "invalidNote",
  invalid_photo: "invalidPhoto",
};

/**
 * One place that turns a backend debt/person error into the app's words. A known
 * error becomes its key's line with `{name}` filled; anything else is shown as it
 * came, so an unexpected failure still says something.
 */
export function messageFor(error: unknown, lang: "en" | "th", name = ""): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : String(error ?? "");
  const trimmed = raw.trim();
  const key = MESSAGES[trimmed];
  const message = key !== undefined ? t(lang, key) : trimmed === "" ? t(lang, "error") : trimmed;
  return name === "" ? message : message.replace("{name}", name);
}
