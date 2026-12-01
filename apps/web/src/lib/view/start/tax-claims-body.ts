/** The claims one Return's card sends (design H §2): every amount as `typedAmount` reads it, so a grouped or padded
 * value never reaches the schema's raw pattern; a value `typedAmount` refuses is left out, because the card's own
 * problem already stopped the save. Pure: the card's claims in, the body's claims out. */
import { AMOUNT_KEYS } from "../../edit/tax-flags"
import { typedAmount } from "../plan-items/form"

/** The claims one Return sends: every amount as `typedAmount` reads it, and a value it refuses left out. */
export function claimsBody(claims: Readonly<Record<string, string>>): Record<string, string> {
	const out: Record<string, string> = {}
	for (const [key, value] of Object.entries(claims)) {
		if (!(AMOUNT_KEYS as readonly string[]).includes(key)) {
			out[key] = value
			continue
		}
		const plain = typedAmount(value)
		if (plain !== null) out[key] = plain
	}
	return out
}
