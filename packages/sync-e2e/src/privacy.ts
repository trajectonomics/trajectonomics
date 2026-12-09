import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

/**
 * A value the search looks for: data (a memo or an amount, which the devices themselves hold by
 * design) or a secret (the password, a recovery key or the token, which must be nowhere but a
 * device's own store). A haystack may skip a needle by its kind, where holding it is legitimate.
 */
export type Needle = {
	readonly label: string
	readonly text: string
	readonly kind: "data" | "secret"
}

/** Bytes to search, under the label a report names them by. `skips` names needles this haystack may hold. */
export type Haystack = {
	readonly label: string
	readonly bytes: Uint8Array
	readonly skips?: (needle: Needle) => boolean
}

/** One needle found in one haystack. A report names both by label and never prints the needle's text. */
export type Leak = { readonly needle: string; readonly haystack: string }

/** Every needle that appears in any haystack, found by a byte search. */
export function findLeaks(needles: readonly Needle[], haystacks: readonly Haystack[]): Leak[] {
	const leaks: Leak[] = []
	const buffers = haystacks.map((haystack) => Buffer.from(haystack.bytes))
	for (const needle of needles) {
		if (needle.text.length === 0) throw new RangeError(`the needle "${needle.label}" is empty`)
		const pattern = Buffer.from(needle.text, "utf8")
		for (const [index, haystack] of haystacks.entries()) {
			if (haystack.skips?.(needle) !== true && buffers[index]?.includes(pattern))
				leaks.push({ needle: needle.label, haystack: haystack.label })
		}
	}
	return leaks
}

/** Every file under `dir`, at any depth, as a haystack labelled `prefix` followed by its path under `dir`. */
export function filesUnder(dir: string, prefix = ""): Haystack[] {
	return listFiles(dir).map((path) => ({
		label: `${prefix}${relative(dir, path)}`,
		bytes: readFileSync(path),
	}))
}

function listFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		return entry.isDirectory() ? listFiles(path) : [path]
	})
}

/**
 * The text an amount in minor units can take in a leak: decimal (`1234567.89`), with thousands commas
 * (`1,234,567.89`), as a JSON number without its trailing zero (`1234567.5`), and the minor units
 * themselves when they have nine digits or more, so a base64 run cannot match them by chance.
 */
export function amountNeedles(minorUnits: number, label: string): Needle[] {
	if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
		throw new RangeError(`${label} is not a whole amount of minor units`)
	}
	const whole = Math.trunc(minorUnits / 100)
	const cents = String(minorUnits % 100).padStart(2, "0")
	const decimal = `${whole}.${cents}`
	const grouped = `${String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`
	const needles: Needle[] = [{ label: `${label} as decimal`, text: decimal, kind: "data" }]
	if (grouped !== decimal)
		needles.push({ label: `${label} with commas`, text: grouped, kind: "data" })
	// A JSON number drops a trailing zero (`1234567.5`). A whole amount loses its point entirely, and seven digits alone
	// would match base64 by chance, so that form is covered only by the minor units below.
	if (cents.endsWith("0") && cents !== "00") {
		needles.push({ label: `${label} as a JSON number`, text: `${whole}.${cents[0]}`, kind: "data" })
	}
	const digits = String(minorUnits)
	if (digits.length >= 9)
		needles.push({ label: `${label} in minor units`, text: digits, kind: "data" })
	return needles
}
