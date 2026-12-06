// What a numbers-only field keeps from a keypress or a paste. A person types or pastes
// into the units and baht fields, where a phone keyboard can still send a letter; Thai
// digits are what a Thai keyboard sends. Pure: text in, text out.

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";

/**
 * The text a decimal field may hold: Thai digits become 0-9, every other character
 * except a digit or a point is dropped, and a second point ends the text, so the number
 * on screen is never a different one than the person typed. An empty answer is the
 * empty field, so "BTC" reads as nothing typed yet.
 */
export function sanitizeDecimalInput(text: string): string {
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
  return kept;
}
