/** The display name of a model id we run; other ids keep their own words. */
const NAMES: Readonly<Record<string, string>> = Object.freeze({
	"claude-opus-5-5": "Opus 5.5",
	"claude-sonnet-5-5": "Sonnet 5.5",
	"claude-haiku-5-5": "Haiku 5.5",
	"deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
	"hy4-flash-free": "Hy4 Flash",
	"muse-ember-1.0": "Muse Ember",
	"muse-spark-1.3": "Muse Spark 1.3",
	"muse-wonder-1.0": "Muse Wonder",
	"gemini-4-neon-high": "Gemini 4 Neon (high)",
	"grok-4.7": "Grok 4.7",
})

/** Suffixes a vendor adds for a reasoning variant, shown in parentheses after the model name. */
const REASONING_SUFFIXES = ["reasoning", "thinking"] as const

/**
 * A model id's display name. Known ids use the table; a trailing reasoning suffix moves into
 * parentheses, and every other id reads as it came from the usage data.
 */
export function modelName(id: string): string {
	for (const suffix of REASONING_SUFFIXES) {
		const tail = `-${suffix}`
		if (id.endsWith(tail)) {
			return `${modelName(id.slice(0, -tail.length))} (${suffix})`
		}
	}
	return NAMES[id] ?? id
}
