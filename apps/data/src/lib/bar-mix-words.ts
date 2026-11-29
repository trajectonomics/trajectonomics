import { modelName } from "./model-name"
import type { PlanBar } from "./plan-bars"

/** One model's share in readable words, largest share first. */
function mixParts(bar: PlanBar): string[] {
	return [...bar.mix]
		.sort((left, right) => right.share - left.share || left.model.localeCompare(right.model))
		.map((entry) => `${modelName(entry.model)} ${Math.round(entry.share * 100)}%`)
}

/** The full account of the models behind a bar, for its tooltip and the chart's spoken label. */
export function barMixWords(bar: PlanBar): string | null {
	if (bar.model !== null) {
		return `Measured on windows where ${modelName(bar.model)} was at least 90% of the use`
	}
	if (bar.mix.length === 0) return null
	return `Mixed: ${mixParts(bar).join(", ")}`
}

/**
 * The short line under a mixed bar: its two largest models and a count of the rest. An empty mix
 * has no line, so a body cached before shape 6 reads exactly as it did before.
 */
export function barMixLine(bar: PlanBar): string | null {
	if (bar.model !== null || bar.mix.length === 0) return null
	const parts = mixParts(bar)
	return parts.length > 2
		? `${parts.slice(0, 2).join(" · ")} +${parts.length - 2}`
		: parts.join(" · ")
}
