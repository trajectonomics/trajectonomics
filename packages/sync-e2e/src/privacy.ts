import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

/** A value that may live only in a phone's own database: a memo, an amount, a password, a key or the token. */
export type Needle = { readonly label: string; readonly text: string }

/** Bytes to search, under the label a report names them by. */
export type Haystack = { readonly label: string; readonly bytes: Uint8Array }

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
			if (buffers[index]?.includes(pattern))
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
	const needles: Needle[] = [{ label: `${label} as decimal`, text: decimal }]
	if (grouped !== decimal) needles.push({ label: `${label} with commas`, text: grouped })
	// A JSON number drops a trailing zero (`1234567.5`). A whole amount loses its point entirely, and seven digits alone
	// would match base64 by chance, so that form is covered only by the minor units below.
	if (cents.endsWith("0") && cents !== "00") {
		needles.push({ label: `${label} as a JSON number`, text: `${whole}.${cents[0]}` })
	}
	const digits = String(minorUnits)
	if (digits.length >= 9) needles.push({ label: `${label} in minor units`, text: digits })
	return needles
}
