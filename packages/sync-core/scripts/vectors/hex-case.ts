/**
 * The uppercase spelling of a lowercase hex text, for a negative that a relay's uppercase hex must
 * fail (ADR 0010, decision 4). A text of digits alone is its own uppercase, so the negative would
 * pass for the wrong reason, and that is refused here.
 */
export function uppercaseHex(value: unknown): string {
	if (typeof value !== "string") throw new Error("expected hex text to uppercase")
	const upper = value.toUpperCase()
	if (upper === value)
		throw new Error("the hex has no letter to uppercase, so the negative would test nothing")
	return upper
}
