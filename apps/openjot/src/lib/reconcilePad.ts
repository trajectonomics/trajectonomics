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
