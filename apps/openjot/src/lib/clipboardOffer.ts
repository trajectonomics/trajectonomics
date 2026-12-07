// The copied-amount chip's decision, pure so it is testable without a screen: an amount on the
// clipboard is offered only when the whole copy is an amount (not a sentence that holds one, a
// phone number or an account number), it is positive, it differs from the pad's value, and it is
// not the copy already offered this session. The Paste button stays looser: the person asked.

import { writable } from "svelte/store";
import { amountSatang, clampPastedAmount } from "./amountInput.ts";

/**
 * False while the app lock covers the screen. The page sets it from its lock state; a return
 * that lands on the lock reads the clipboard once after unlock instead, so nothing is read
 * behind the lock and the biometric prompt's focus does not swallow the offer.
 */
export const appUnlocked = writable(true);

let lastOffered: string | null = null;

/** The clipboard text the chip last offered (used or ignored), or `null` before any offer. */
export function lastOfferedClipboard(): string | null {
  return lastOffered;
}

export function rememberOfferedClipboard(text: string): void {
  lastOffered = text;
}

/**
 * The amount to offer for the clipboard `text`, as the pad's paste parser reads it, or `null`.
 * `current` is the pad's value in satang; `lastSeen` is the clipboard text last offered.
 */
// "฿13,800", "13,800.50 บาท", "THB 250": a symbol or unit, digits with optional thousands
// commas, and at most two decimals.
const WHOLE_AMOUNT = /^(?:฿|THB)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*(?:บาท|THB|฿)?$/i;
// A billion baht or more, or a bare number with a leading zero, is far more likely an account
// or phone number than a balance.
const MAX_WHOLE_DIGITS = 9;

function wholeAmount(text: string): boolean {
  const match = WHOLE_AMOUNT.exec(text.trim());
  if (match === null) return false;
  const integer = (match[1] ?? "").replace(/,/g, "");
  if (integer.length > MAX_WHOLE_DIGITS) return false;
  return !(integer.length > 1 && integer.startsWith("0"));
}

export function offerFromClipboard(
  text: string,
  { current, lastSeen }: { current: number; lastSeen: string | null },
): string | null {
  if (text === lastSeen || !wholeAmount(text)) return null;
  const cleaned = clampPastedAmount(text);
  if (cleaned === null) return null;
  const satang = amountSatang(Number(cleaned));
  if (satang === null || satang <= 0 || satang === current) return null;
  return cleaned;
}
