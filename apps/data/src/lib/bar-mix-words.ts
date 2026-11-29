import { modelName } from "./model-name"
import type { PlanBar } from "./plan-bars"

/** Each model's name and whole-percent share, largest share first. */
function mixEntries(bar: PlanBar): { name: string; percent: string }[] {
	return [...bar.mix]
		.sort((left, right) => right.share - left.share || left.model.localeCompare(right.model))
		.map((entry) => ({
			name: modelName(entry.model),
			percent: `${Math.round(entry.share * 100)}%`,
		}))
}

/** One model's share in readable words, largest share first. */
function mixParts(bar: PlanBar): string[] {
	return mixEntries(bar).map((entry) => `${entry.name} ${entry.percent}`)
}

/** The full account of the models behind a bar, for its tooltip and the chart's spoken label. */
export function barMixWords(bar: PlanBar): string | null {
	if (bar.model !== null) {
		if (bar.projected === true) {
			return `Projected for ${modelName(bar.model)} alone from the plan's measured API $ capacity`
		}
		return `Measured on windows where ${modelName(bar.model)} was at least 90% of the use`
	}
	if (bar.mix.length === 0) return null
	return `My real mix: ${mixParts(bar).join(", ")}`
}

/**
 * The short lines under a mixed bar: its largest model, then its second or a count of the rest, one
 * per line so each fits a narrow bar's label. An empty mix has no lines, so a body cached before
 * shape 6 reads exactly as it did before.
 */
export function barMixLines(bar: PlanBar): string[] {
	if (bar.model !== null || bar.mix.length === 0) return []
	// The share leads, so a narrow label that cuts the line keeps the number and loses the name's end.
	const parts = mixEntries(bar).map((entry) => `${entry.percent} ${entry.name}`)
	if (parts.length <= 2) return parts
	return [parts[0] ?? "", `+${parts.length - 1} more`]
}
