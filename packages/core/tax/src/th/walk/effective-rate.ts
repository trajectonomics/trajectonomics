import { validateIntegerMinorUnits } from "../../core/money"

/** Basis points in one whole. */
const BPS = 10_000n

/**
 * The effective rate of a tax year: what it owed per ten thousand of assessable income.
 *
 * Purpose: States the rate on the figure on a salary slip, so a caller does no division of its own.
 * Math: `floor(dueSatang * 10000 / assessableSatang)`, in BigInt so no product leaves the safe
 * integers; a negative `dueSatang` (a refund) floors toward minus infinity.
 * Units: **Integer satang in** (basis points out, 1250 is 12.5%): `dueSatang` and
 * `assessableSatang` are satang, not the THB major-unit figures a Tax Result returns; convert
 * first (`toMinorUnits(amount, "THB")`). The ratio itself is unchanged by the conversion.
 * Throws: TaxValidationError if either amount is not a safe integer, or assessableSatang is negative.
 *
 * @param dueSatang The tax due before Prepayment, in satang.
 * @param assessableSatang The assessable income, in satang.
 * @returns The rate, or undefined when the assessable income is 0 and no rate exists.
 * @statute Thailand Revenue Code Section 40 (assessable income), Section 48 (tax).
 */
export function thEffectiveRateBps(
	dueSatang: number,
	assessableSatang: number,
): number | undefined {
	validateIntegerMinorUnits(dueSatang, "due", { allowNegative: true })
	validateIntegerMinorUnits(assessableSatang, "assessable")
	if (assessableSatang === 0) return undefined
	const product = BigInt(dueSatang) * BPS
	const divisor = BigInt(assessableSatang)
	const quotient = product / divisor
	return Number(product < 0n && product % divisor !== 0n ? quotient - 1n : quotient)
}
