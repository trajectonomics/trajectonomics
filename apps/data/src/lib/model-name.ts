/** The display name of a model id we run, without its effort level; other ids keep their own words. */
const NAMES: Readonly<Record<string, string>> = Object.freeze({
	"claude-opus-5-5": "Opus 5.5",
	"claude-sonnet-5-5": "Sonnet 5.5",
	"claude-haiku-5-5": "Haiku 5.5",
	"deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
	"hy4-flash-free": "Hy4 Flash",
	"muse-ember-1.0": "Muse Ember",
	"muse-spark-1.3": "Muse Spark 1.3",
	"muse-wonder-1.0": "Muse Wonder",
	"gemini-4-neon": "Gemini 4 Neon",
	"gemini-4-hydrogen": "Gemini 4 Hydrogen",
	"gemini-4-hydrogen-tiered": "Gemini 4 Hydrogen Tiered",
	"unknown-gemini": "Gemini (unnamed)",
	"grok-4.7": "Grok 4.7",
})

/** Suffixes a vendor adds for a reasoning or effort variant, shown in parentheses after the name. */
const VARIANT_SUFFIXES = [
	"reasoning",
	"thinking",
	"xhigh",
	"high",
	"medium",
	"low",
	"minimal",
	"max",
] as const

/**
 * A model id's display name. Known ids use the table; a trailing reasoning or effort suffix moves
 * into parentheses, and every other id reads as it came from the usage data.
 */
export function modelName(id: string): string {
	const known = NAMES[id]
	if (known !== undefined) return known
	for (const suffix of VARIANT_SUFFIXES) {
		const tail = `-${suffix}`
		if (id.endsWith(tail) && id.length > tail.length) {
			return `${modelName(id.slice(0, -tail.length))} (${suffix})`
		}
	}
	return id
}
