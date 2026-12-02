// The arithmetic behind RecordSheet's below-zero notice. It is pure so the rule is
// testable without a screen: a known slot balance, the amount being saved, and the
// amount this same record already took from that slot when it is being edited.

/**
 * The balance the slot will hold after this record, when that is below zero; `null`
 * when the balance is unknown or the slot stays at or above zero.
 */
export function belowZeroAfter(
  balanceSatang: number | null,
  amountSatang: number,
  previousAmountSatang = 0
): number | null {
  if (balanceSatang === null) return null;
  const after = balanceSatang + previousAmountSatang - amountSatang;
  return after < 0 ? after : null;
}
