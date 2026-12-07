// The record sheet's amount typing rules, pure so they are testable without a screen:
// two decimals at most, ten integer digits, and a paste that is cut rather than rounded.
// The calculator's own keys (AC, backspace, =) stay in RecordSheet.tapKey.

const OPERATORS = new Set(["+", "-", "×", "÷", "*", "/", "%"]);

/** The largest amount the record sheet accepts: 9,999,999,999.99 ฿, in satang. */
export const MAX_AMOUNT_SATANG = 999_999_999_999;

/**
 * A keypad result in satang, or `null` when it is not finite or above the amount cap.
 * A negative result keeps its sign; the sheet clamps that to zero and asks for more.
 */
export function amountSatang(baht: number): number | null {
  if (!Number.isFinite(baht)) return null;
  const satang = Math.round(baht * 100);
  return satang > MAX_AMOUNT_SATANG ? null : satang;
}

/** The number being typed: the text after the last operator. */
function lastAmountNumber(expr: string): string {
  let start = 0;
  for (let i = 0; i < expr.length; i += 1) {
    if (OPERATORS.has(expr[i]!)) start = i + 1;
  }
  return expr.slice(start);
}

/**
 * Appends one number-pad key to the amount expression. A third decimal digit, a second
 * dot in the same number and an eleventh integer digit are ignored, so 9,999,999,999.99
 * can never round up to 10,000,000,000 (the amount is capped, not the display).
 */
export function appendAmountKey(expr: string, key: string): string {
  const number = lastAmountNumber(expr);

  if (key === ".") {
    if (number.includes(".")) return expr;
    return number === "" ? `${expr}0.` : `${expr}.`;
  }

  if (key.length === 1 && key >= "0" && key <= "9") {
    // Today's rule: a digit on the lone starting zero replaces it.
    if (expr === "0") return key;
    const dot = number.indexOf(".");
    if (dot !== -1) {
      if (number.length - dot - 1 >= 2) return expr;
    } else if (number.length >= 10) {
      return expr;
    }
  }

  return expr + key;
}

/**
 * One key on the balance check's pad. A prefilled value starts selected (`replacing`): a digit
 * replaces it, `.` gives `0.`, BS gives `0`, and an operator appends to it so 12450 + 500 still
 * works. Any key ends the selection. `=` is returned unchanged for the caller to evaluate; AC
 * gives `0`. Without a selection the keys act as they always have.
 */
export function applyReconcileKey(
  expr: string,
  key: string,
  replacing: boolean
): { expr: string; replacing: boolean } {
  if (key === "AC") return { expr: "0", replacing: false };
  if (key === "=") return { expr, replacing: false };
  if (replacing) {
    if (key === "BS") return { expr: "0", replacing: false };
    if (key === ".") return { expr: "0.", replacing: false };
    if (key.length === 1 && key >= "0" && key <= "9") return { expr: key, replacing: false };
    return { expr: expr + key, replacing: false };
  }
  if (key === "BS") return { expr: expr.length <= 1 ? "0" : expr.slice(0, -1), replacing: false };
  if (expr === "0" && /[0-9]/.test(key)) return { expr: key, replacing: false };
  return { expr: expr + key, replacing: false };
}

/**
 * The first number in pasted text, truncated (never rounded) to two decimals. A leading
 * dot is read as a decimal (`.5` is half a baht), and a negative number is refused.
 * `null` when the text holds no number, a negative one, or one with more than ten
 * integer digits.
 */
export function clampPastedAmount(text: string): string | null {
  const cleaned = text.replace(/[,฿\s]/g, "");
  const match = /-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/.exec(cleaned);
  if (match === null || match[0].startsWith("-")) return null;
  const [integer = "", fraction] = match[0].split(".");
  const whole = integer === "" ? "0" : integer;
  if (whole.length > 10) return null;
  if (fraction === undefined || fraction === "") return whole;
  return `${whole}.${fraction.slice(0, 2)}`;
}
