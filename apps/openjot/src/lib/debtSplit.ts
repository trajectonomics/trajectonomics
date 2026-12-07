// The equal share of a bill for the owed-back rows (#1340). The person who paid is one more
// share, so each owed row gets the bill divided by the rows plus one. The leftover satang stay
// with the payer, so the shares never add up to more than the bill.

/** One owed row's share of the bill, in satang, when the bill is split equally with the payer. */
export function equalShareSatang(totalSatang: number, owedRows: number): number {
  if (!Number.isFinite(totalSatang) || totalSatang <= 0) return 0;
  return Math.floor(totalSatang / (Math.max(0, owedRows) + 1));
}
