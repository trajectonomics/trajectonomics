import { MODEL_PRICES } from "@trajectonomics/data-collector/price-catalog"

/** The trailing effort suffixes one usage id may carry; a tiered variant pools as `-tiered`. */
const EFFORT_SUFFIXES = ["-xhigh", "-high", "-medium", "-low", "-minimal"] as const
const TIERED_SUFFIXES = ["-tiered-high", "-tiered-medium", "-tiered-low"] as const

const priced = (id: string): boolean => Object.hasOwn(MODEL_PRICES, id)

/**
 * The id a usage row pools under in the limits measures: without its provider prefix, with one
 * trailing effort suffix removed, and with a tiered variant reduced to `-tiered`. A suffix is
 * stripped only when the model left is one the price catalogue lists, so a name that merely ends
 * in an effort word (`mistral-medium`) stays whole. Effort variants of one model therefore measure
 * one window together; pricing still uses the row's original id.
 */
export function limitModelKey(model: string): string {
	const slash = model.lastIndexOf("/")
	const id = slash === -1 ? model : model.slice(slash + 1)
	for (const suffix of TIERED_SUFFIXES) {
		const base = id.slice(0, -suffix.length)
		if (id.endsWith(suffix) && priced(base)) return `${base}-tiered`
	}
	if (priced(id)) return id
	for (const suffix of EFFORT_SUFFIXES) {
		const base = id.slice(0, -suffix.length)
		if (id.endsWith(suffix) && priced(base)) return base
	}
	return id
}
