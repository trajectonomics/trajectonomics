export type Env = Readonly<Record<string, string | undefined>>

/** A setting's text, or `undefined` when it is unset or empty. */
export function textOf(env: Env, name: string): string | undefined {
	const value = env[name]
	return value === undefined || value === "" ? undefined : value
}

/** A whole number in a range, or `undefined` (with an error pushed) when it is set and not one. */
export function wholeOf(
	env: Env,
	name: string,
	min: number,
	max: number,
	errors: string[],
): number | undefined {
	const raw = textOf(env, name)
	if (raw === undefined) return undefined
	const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN
	if (Number.isSafeInteger(value) && value >= min && value <= max) return value
	errors.push(`${name} must be a whole number from ${min} to ${max}, got "${raw}"`)
	return undefined
}
