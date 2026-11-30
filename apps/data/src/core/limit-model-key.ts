/** The trailing effort suffixes one usage id may carry; a tiered variant pools as `-tiered`. */
const EFFORT_SUFFIXES = ["-xhigh", "-high", "-medium", "-low", "-minimal"] as const
const TIERED_SUFFIXES = ["-tiered-high", "-tiered-medium", "-tiered-low"] as const

/**
 * The id a usage row pools under in the limits measures: without its provider prefix, with one
 * trailing effort suffix removed, and with a tiered variant reduced to `-tiered`. Effort variants
 * of one model therefore measure one window together; pricing still uses the row's original id.
 */
export function limitModelKey(model: string): string {
	const slash = model.lastIndexOf("/")
	const id = slash === -1 ? model : model.slice(slash + 1)
	for (const suffix of TIERED_SUFFIXES) {
		if (id.endsWith(suffix)) return `${id.slice(0, -suffix.length)}-tiered`
	}
	for (const suffix of EFFORT_SUFFIXES) {
		if (id.endsWith(suffix)) return id.slice(0, -suffix.length)
	}
	return id
}
