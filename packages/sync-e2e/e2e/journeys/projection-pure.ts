/** One leg of a projected transaction: the account id and the amount in minor units. */
export type Leg = { readonly account: string; readonly amountMinor: number }

/** One record as both apps hold it: its date, its memo, and its legs sorted by account. */
export type ProjectionEntry = {
	readonly date: string
	readonly memo: string | null
	readonly legs: readonly Leg[]
}

/** A projection: record id to the entry both apps must agree on. */
export type Projection = Readonly<Record<string, ProjectionEntry>>

/** The legs sorted by account, without changing the caller's list. */
export function sortLegs(legs: readonly Leg[]): Leg[] {
	return [...legs].sort((left, right) =>
		left.account < right.account ? -1 : left.account > right.account ? 1 : 0,
	)
}

/**
 * A spending record's legs (`apps/openjot/docs/sync-mapper.md`, "Legs"): the wallet at minus the
 * amount, the main category at the amount minus the sum of the parts, and each part.
 */
export function spendingLegs(
	amountMinor: number,
	wallet: string,
	category: string,
	parts: readonly Leg[],
): Leg[] {
	const partsSum = parts.reduce((sum, part) => sum + part.amountMinor, 0)
	return sortLegs([
		{ account: wallet, amountMinor: -amountMinor },
		{ account: category, amountMinor: amountMinor - partsSum },
		...parts,
	])
}

/**
 * A signed decimal string at THB's scale back to minor units, exactly: `"-120.00"` is `-12000`.
 * A fraction past the scale's two digits is accepted only when what is cut away is all zero.
 */
export function minorUnits(text: string): number {
	const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text.trim())
	if (match === null) throw new Error(`"${text}" is not a decimal amount`)
	const frac = match[3] ?? ""
	if (frac.length > 2 && /[1-9]/.test(frac.slice(2)))
		throw new Error(`"${text}" has finer than minor-unit precision`)
	const cents = Number(frac.slice(0, 2).padEnd(2, "0"))
	const value = Number(match[2]) * 100 + cents
	return match[1] === "-" && value !== 0 ? -value : value
}
