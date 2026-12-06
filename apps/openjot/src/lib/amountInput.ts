// The record sheet's amount typing rules, pure so they are testable without a screen:
// two decimals at most, ten integer digits, and a paste that is cut rather than rounded.
// The calculator's own keys (AC, backspace, =) stay in RecordSheet.tapKey.

const OPERATORS = new Set(["+", "-", "×", "÷", "*", "/", "%"]);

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
 * The first number in pasted text, truncated (never rounded) to two decimals. `null` when
 * the text holds no number, or one with more than ten integer digits.
 */
export function clampPastedAmount(text: string): string | null {
  const cleaned = text.replace(/[,฿\s]/g, "");
  const match = /[0-9]+(?:\.[0-9]+)?/.exec(cleaned);
  if (match === null) return null;
  const [integer = "", fraction] = match[0].split(".");
  if (integer.length > 10) return null;
  return fraction === undefined ? integer : `${integer}.${fraction.slice(0, 2)}`;
}
