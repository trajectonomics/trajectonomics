// The balance check's pad, pure so its rules are testable without a screen. An untouched pad
// follows the live computed balance, so a slip imported while the sheet is open is what an
// untouched check confirms; once the person types, the typed value stays.

const TOUCHING_KEYS = new Set(["AC", "BS", ".", "+", "-", "×", "÷", "%"]);

/**
 * Whether a key the pad hands to `onKey` is the person typing on it. The check key never
 * reaches `onKey` (it saves), and `=` evaluates the expression without changing its value,
 * so neither touches the pad.
 */
export function padKeyTouches(key: string): boolean {
  if (key.length === 1 && key >= "0" && key <= "9") return true;
  return TOUCHING_KEYS.has(key);
}

/**
 * The expression the pad shows. Untouched, it is the live computed balance in baht; a slot
 * with no computed balance keeps what is shown.
 */
export function reconcilePadValue(expr: string, touched: boolean, computed: number | null): string {
  if (touched || computed === null) return expr;
  return String(computed / 100);
}

/**
 * The check field's computed value. A card's field is the amount owed, the balance with its
 * sign flipped (ADR 0020 section 5); a wallet's field is the balance itself.
 */
export function fieldComputed(computed: number | null, isCard: boolean): number | null {
  if (computed === null) return null;
  return isCard ? 0 - computed : computed;
}

/** The balance a check sends for what the field shows: −owed on a card, else never below 0. */
export function actualFromField(fieldSatang: number, isCard: boolean): number {
  return isCard ? 0 - fieldSatang : Math.max(0, fieldSatang);
}

/** A card takes any amount owed, a credit included; a wallet refuses a negative balance. */
export function canSaveAmount(fieldSatang: number, isCard: boolean): boolean {
  return isCard || fieldSatang >= 0;
}

/**
 * The resolution a difference starts on. Owing more (a balance that fell) is spending; a
 * balance that rose is income, except on a card, where it is a transfer from a bank, because a
 * card's rise is a payment that someone else made, not income.
 */
export function defaultOption(
  diffSatang: number | null,
  isCard: boolean,
): "spending" | "income" | "transfer" | null {
  if (diffSatang === null || diffSatang === 0) return null;
  if (diffSatang < 0) return "spending";
  return isCard ? "transfer" : "income";
}
