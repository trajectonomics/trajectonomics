// What a numbers-only field keeps from a keypress or a paste, grouped as the person types.
// A person types or pastes into the units and baht fields, where a phone keyboard can still
// send a letter; Thai digits are what a Thai keyboard sends. Pure: text in, text out, except
// `applyGroupedDecimalInput`, the one place a field hands its input element to.

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";

/**
 * The text a decimal field may hold, with the integer part grouped in thousands:
 * Thai digits become 0-9, every other character except a digit, a comma or a point is
 * dropped, and a second point ends the text, so the number on screen is never a different
 * one than the person typed. An empty answer is the empty field, so "BTC" reads as nothing
 * typed yet. A trailing point stays while typing ("1200." reads "1,200."), and the fraction
 * is cut to `maxFractionDigits` when the caller gives one (the baht fields pass 2, the units
 * fields leave it open). Commas are display only: every parser strips them, so a grouped
 * value parses exactly as the ungrouped one did.
 */
export function sanitizeDecimalInput(text: string, maxFractionDigits?: number): string {
  let kept = "";
  let point = false;
  for (const char of text) {
    const thai = THAI_DIGITS.indexOf(char);
    const ascii = thai === -1 ? char : String(thai);
    if (ascii >= "0" && ascii <= "9") {
      kept += ascii;
    } else if (ascii === ".") {
      if (point) break;
      point = true;
      kept += ascii;
    }
  }
  const dot = kept.indexOf(".");
  const rawInteger = dot === -1 ? kept : kept.slice(0, dot);
  const fractionPart = dot === -1 ? undefined : kept.slice(dot + 1);
  // Leading zeros group into garbage ("0005" -> "0,005"); keep one digit, drop the rest.
  const integerPart = rawInteger.replace(/^0+(?=\d)/, "");
  const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (fractionPart === undefined) return grouped;
  const fraction =
    maxFractionDigits === undefined ? fractionPart : fractionPart.slice(0, maxFractionDigits);
  return `${grouped}.${fraction}`;
}

/** How many characters a field kept (a digit or the point) a piece of raw text holds. */
function keptCharacterCount(text: string): number {
  let count = 0;
  for (const char of text) {
    if ((char >= "0" && char <= "9") || THAI_DIGITS.includes(char) || char === ".") count += 1;
  }
  return count;
}

/**
 * The caret position in grouped `text` after `keptCount` kept characters, commas skipped:
 * the caret stays after the same digit it followed before grouping put a comma in front of
 * it, instead of jumping to the end of the field on every keystroke.
 */
export function caretAfterKeptCharacters(text: string, keptCount: number): number {
  if (keptCount <= 0) return 0;
  let kept = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ",") continue;
    kept += 1;
    if (kept >= keptCount) return i + 1;
  }
  return text.length;
}

/**
 * Reads a field's raw typing, groups it in place and puts the caret back after the digit it
 * followed. Returns the grouped text to store in the field's state.
 */
export function applyGroupedDecimalInput(
  input: HTMLInputElement,
  maxFractionDigits?: number,
): string {
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  const keptBefore = keptCharacterCount(raw.slice(0, caret));
  const next = sanitizeDecimalInput(raw, maxFractionDigits);
  input.value = next;
  const position = caretAfterKeptCharacters(next, keptBefore);
  try {
    input.setSelectionRange(position, position);
  } catch {
    // A field whose selection cannot be set keeps the caret where the browser puts it.
  }
  return next;
}
